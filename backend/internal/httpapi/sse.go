package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"llmstudio/backend/internal/domain"
)

// DefaultSSEHeartbeatInterval bounds idle time between flushed SSE frames on long-running streams.
const DefaultSSEHeartbeatInterval = 15 * time.Second

// SSEWriter manages thread-safe Server-Sent Events headers, JSON frame flushing, and keepalive comments.
type SSEWriter struct {
	mu        sync.Mutex
	w         http.ResponseWriter
	rc        *http.ResponseController
	started   bool
	lastWrite time.Time
}

// NewSSEWriter constructs an SSEWriter bound to w.
func NewSSEWriter(w http.ResponseWriter) *SSEWriter {
	return &SSEWriter{
		w:  w,
		rc: http.NewResponseController(w),
	}
}

// Started reports whether SSE response headers have already been written.
func (s *SSEWriter) Started() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.started
}

func (s *SSEWriter) startLocked() {
	if s.started {
		return
	}
	s.started = true
	s.w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	s.w.Header().Set("Cache-Control", "no-cache")
	s.w.Header().Set("Connection", "keep-alive")
	s.w.Header().Set("X-Accel-Buffering", "no")
	s.w.WriteHeader(http.StatusOK)
	_ = s.rc.Flush()
	s.lastWrite = time.Now()
}

// Start writes standard SSE response headers and flushes once. Subsequent calls are no-ops.
func (s *SSEWriter) Start() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.startLocked()
}

// WriteEvent ensures SSE headers are sent, writes one JSON event frame, and flushes.
func (s *SSEWriter) WriteEvent(ev domain.StreamEvent) error {
	payload, err := json.Marshal(ev)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.startLocked()
	if _, err := fmt.Fprintf(s.w, "event: %s\ndata: %s\n\n", ev.Type, payload); err != nil {
		return err
	}
	err = s.rc.Flush()
	s.lastWrite = time.Now()
	return err
}

// WriteComment starts the stream if needed, writes a single SSE comment frame, and flushes.
func (s *SSEWriter) WriteComment(comment string) error {
	clean := strings.TrimSpace(strings.NewReplacer("\r", " ", "\n", " ").Replace(comment))
	if clean == "" {
		clean = "keepalive"
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.startLocked()
	if _, err := fmt.Fprintf(s.w, ": %s\n\n", clean); err != nil {
		return err
	}
	err := s.rc.Flush()
	s.lastWrite = time.Now()
	return err
}

func (s *SSEWriter) maybeWriteKeepalive(interval time.Duration) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.started || time.Since(s.lastWrite) < interval {
		return
	}
	if _, err := fmt.Fprint(s.w, ": keepalive\n\n"); err != nil {
		return
	}
	_ = s.rc.Flush()
	s.lastWrite = time.Now()
}

// StartHeartbeat starts a background keepalive emitter once SSE headers have been written.
// Calling the returned stop function cancels the loop and waits until no further writes can occur.
func (s *SSEWriter) StartHeartbeat(ctx context.Context, interval time.Duration) func() {
	if interval <= 0 {
		interval = DefaultSSEHeartbeatInterval
	}
	step := interval / 2
	if step < time.Millisecond {
		step = time.Millisecond
	}
	hbCtx, cancel := context.WithCancel(ctx)
	done := make(chan struct{})
	go func() {
		defer close(done)
		ticker := time.NewTicker(step)
		defer ticker.Stop()
		for {
			select {
			case <-hbCtx.Done():
				return
			case <-ticker.C:
				s.maybeWriteKeepalive(interval)
			}
		}
	}()
	var once sync.Once
	return func() {
		once.Do(func() {
			cancel()
			<-done
		})
	}
}

// StreamSSEToolEvents executes run and streams emitted events over SSE with periodic keepalive.
// Errors returned before any event or onReady signal are delegated to onPreHeaderError;
// errors returned mid-stream are emitted as a terminal SSE error event.
func StreamSSEToolEvents(
	ctx context.Context,
	w http.ResponseWriter,
	conversationID string,
	onPreHeaderError func(http.ResponseWriter, error),
	run func(onReady func(), emit func(domain.StreamEvent) error) error,
) {
	streamSSEToolEventsWithInterval(ctx, w, conversationID, DefaultSSEHeartbeatInterval, onPreHeaderError, run)
}

func streamSSEToolEventsWithInterval(
	ctx context.Context,
	w http.ResponseWriter,
	conversationID string,
	interval time.Duration,
	onPreHeaderError func(http.ResponseWriter, error),
	run func(onReady func(), emit func(domain.StreamEvent) error) error,
) {
	sse := NewSSEWriter(w)
	var stop func()
	defer func() {
		if stop != nil {
			stop()
		}
	}()
	onReady := func() {
		sse.Start()
		if stop == nil {
			stop = sse.StartHeartbeat(ctx, interval)
		}
	}
	if err := run(onReady, sse.WriteEvent); err != nil {
		if !sse.Started() {
			onPreHeaderError(w, err)
			return
		}
		_ = sse.WriteEvent(domain.StreamEvent{
			Type:           domain.StreamEventError,
			ConversationID: conversationID,
			Error: &domain.StreamError{
				Code:    domain.ErrCodeInternalError,
				Message: err.Error(),
			},
		})
		return
	}
	if !sse.Started() {
		sse.Start()
	}
}
