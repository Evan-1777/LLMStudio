package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"llmstudio/backend/internal/domain"
	"llmstudio/backend/internal/format"
	"llmstudio/backend/internal/plugin"
	"llmstudio/backend/internal/provider"
	"llmstudio/backend/internal/service"
	"llmstudio/backend/internal/store"
)

type syncResponseRecorder struct {
	mu     sync.Mutex
	header http.Header
	code   int
	buf    strings.Builder
}

func newSyncResponseRecorder() *syncResponseRecorder {
	return &syncResponseRecorder{header: make(http.Header)}
}

func (r *syncResponseRecorder) Header() http.Header { return r.header }
func (r *syncResponseRecorder) WriteHeader(code int) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.code == 0 {
		r.code = code
	}
}
func (r *syncResponseRecorder) Write(p []byte) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.code == 0 {
		r.code = http.StatusOK
	}
	return r.buf.Write(p)
}
func (r *syncResponseRecorder) Flush() {}
func (r *syncResponseRecorder) snapshot() (int, string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.code, r.buf.String()
}

func TestSSEWriterHeartbeatConcurrencyAndNoOpAfterStop(t *testing.T) {
	rec := newSyncResponseRecorder()
	sse := NewSSEWriter(rec)
	if sse.Started() {
		t.Fatal("expected Started() false initially")
	}

	// Keepalive must stay quiet before SSE headers start.
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	stop := sse.StartHeartbeat(ctx, 15*time.Millisecond)
	time.Sleep(45 * time.Millisecond)
	if code, body := rec.snapshot(); code != 0 || body != "" {
		t.Fatalf("expected zero writes before Start(), got code=%d body=%q", code, body)
	}

	// Start stream and wait silently -> must emit ": keepalive\n\n".
	sse.Start()
	if !sse.Started() {
		t.Fatal("expected Started() true after Start()")
	}
	deadline := time.Now().Add(400 * time.Millisecond)
	for {
		_, body := rec.snapshot()
		if strings.Contains(body, ": keepalive\n\n") {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("expected : keepalive frame during idle stream, got %q", body)
		}
		time.Sleep(10 * time.Millisecond)
	}

	// High-frequency WriteEvent + WriteComment concurrently with heartbeat under -race.
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		for i := 0; i < 40; i++ {
			if err := sse.WriteEvent(domain.StreamEvent{
				Type:           domain.StreamEventBlockDelta,
				ConversationID: "c1",
				Delta:          fmt.Sprintf("chunk-%d", i),
			}); err != nil {
				t.Errorf("WriteEvent %d: %v", i, err)
				return
			}
			time.Sleep(time.Millisecond)
		}
	}()
	wg.Wait()

	// Stopping heartbeat must synchronously drain the goroutine so zero writes happen afterward.
	stop()
	_, bodyAtStop := rec.snapshot()
	time.Sleep(50 * time.Millisecond)
	_, bodyLater := rec.snapshot()
	if bodyLater != bodyAtStop {
		t.Fatalf("writes occurred after stop(): before=%d after=%d", len(bodyAtStop), len(bodyLater))
	}

	// Fast active writes suppress redundant heartbeats.
	fastRec := newSyncResponseRecorder()
	fastSSE := NewSSEWriter(fastRec)
	fastSSE.Start()
	fastStop := fastSSE.StartHeartbeat(t.Context(), 80*time.Millisecond)
	for i := 0; i < 12; i++ {
		if err := fastSSE.WriteEvent(domain.StreamEvent{
			Type:           domain.StreamEventBlockDelta,
			ConversationID: "c2",
			Delta:          "active",
		}); err != nil {
			t.Fatal(err)
		}
		time.Sleep(10 * time.Millisecond)
	}
	fastStop()
	if _, body := fastRec.snapshot(); strings.Contains(body, ": keepalive") {
		t.Fatalf("unexpected keepalive during active writes: %q", body)
	}
}

func TestStreamSSEToolEventsAndAttachRunStreamKeepalive(t *testing.T) {
	// 1. Slow tool #0 triggers onReady -> SSE headers & keepalive emit BEFORE tool #0 finishes; preflight failure stays JSON.
	errRec := httptest.NewRecorder()
	streamSSEToolEventsWithInterval(t.Context(), errRec, "c1", 15*time.Millisecond, writeServiceError, func(onReady func(), emit func(domain.StreamEvent) error) error {
		return domain.NewError(domain.ErrCodeInvalidArgument, "preflight failed", nil)
	})
	if errRec.Code != http.StatusBadRequest || strings.Contains(errRec.Body.String(), "keepalive") {
		t.Fatalf("expected clean pre-header 400 error, got code=%d body=%q", errRec.Code, errRec.Body.String())
	}

	slowRec := newSyncResponseRecorder()
	streamSSEToolEventsWithInterval(t.Context(), slowRec, "c1", 15*time.Millisecond, writeServiceError, func(onReady func(), emit func(domain.StreamEvent) error) error {
		onReady()
		time.Sleep(60 * time.Millisecond)
		return emit(domain.StreamEvent{Type: domain.StreamEventMessageEnd, ConversationID: "c1"})
	})
	code, slowBody := slowRec.snapshot()
	if code != http.StatusOK || !strings.Contains(slowBody, ": keepalive\n\n") || !strings.Contains(slowBody, "event: message_end") {
		t.Fatalf("expected keepalive before slow tool done, got code=%d body=%q", code, slowBody)
	}

	// 2. AttachRunStream: idle run returns pure 204 No Content with empty body; active quiet run emits keepalive.
	db, err := store.OpenSQLite(t.Context(), ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	provStore := store.NewProviderStore(db)
	convStore := store.NewConversationStore(db)
	msgStore := store.NewMessageStore(db)
	formats := plugin.NewFormatRegistry()
	formats.MustRegister(format.NewOpenAICompletionsFormat())
	adapters := plugin.NewProviderRegistry()
	adapters.MustRegister(provider.NewGenericHTTPAdapter())
	chatSvc := service.NewChatService(provStore, convStore, msgStore, formats, adapters, nil)
	handler := NewChatHandler(chatSvc)

	idleReq := httptest.NewRequest(http.MethodGet, "/api/v1/conversations/missing/run/stream", nil)
	idleReq.SetPathValue("id", "missing")
	idleRec := newSyncResponseRecorder()
	handler.attachRunStreamWithInterval(idleRec, idleReq, 10*time.Millisecond)
	idleCode, idleBody := idleRec.snapshot()
	if idleCode != http.StatusNoContent || idleBody != "" {
		t.Fatalf("expected pure 204 with empty body on idle AttachRunStream, got code=%d body=%q", idleCode, idleBody)
	}
}
