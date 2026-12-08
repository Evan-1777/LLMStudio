package store

import (
	"context"
	"path/filepath"
	"testing"

	"llmstudio/backend/internal/domain"
)

func TestAgentStoreCommandTimeoutPersistenceAndValidation(t *testing.T) {
	ctx := context.Background()
	dbPath := filepath.Join(t.TempDir(), "agent-timeout.db")

	db, err := OpenSQLite(ctx, dbPath)
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	as := NewAgentStore(db)
	got, err := as.AgentSettings(ctx)
	if err != nil {
		t.Fatalf("get agent settings: %v", err)
	}
	if got.CommandTimeoutSeconds != DefaultCommandTimeoutSeconds {
		t.Fatalf("expected default CommandTimeoutSeconds=%d, got %d", DefaultCommandTimeoutSeconds, got.CommandTimeoutSeconds)
	}

	for _, invalid := range []int{-1, MaxCommandTimeoutSeconds + 1} {
		v := invalid
		err := as.UpdateAgentSettings(ctx, AgentPolicyPatch{CommandTimeoutSeconds: &v})
		if appErr, ok := domain.AsAppError(err); !ok || appErr.Code != domain.ErrCodeInvalidArgument {
			t.Fatalf("timeout=%d: got err=%v, want invalid argument", invalid, err)
		}
	}

	for _, want := range []int{0, 300} {
		v := want
		if err := as.UpdateAgentSettings(ctx, AgentPolicyPatch{CommandTimeoutSeconds: &v}); err != nil {
			t.Fatalf("update timeout=%d: %v", want, err)
		}
		reloaded, err := as.AgentSettings(ctx)
		if err != nil || reloaded.CommandTimeoutSeconds != want {
			t.Fatalf("after update timeout=%d: got %+v err=%v", want, reloaded, err)
		}
	}

	_ = db.Close()
	db, err = OpenSQLite(ctx, dbPath)
	if err != nil {
		t.Fatalf("reopen sqlite: %v", err)
	}
	as = NewAgentStore(db)
	persisted, err := as.AgentSettings(ctx)
	if err != nil || persisted.CommandTimeoutSeconds != 300 {
		t.Fatalf("after reopen: got %+v err=%v", persisted, err)
	}
}
