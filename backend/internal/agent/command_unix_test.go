//go:build linux || darwin

package agent

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestCommandWorkingDirectoryAndCancellation(t *testing.T) {
	if commandPath() == "" {
		t.Skip("bash unavailable")
	}
	dir := t.TempDir()
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	t.Setenv("LLMSTUDIO_ACCESS_TOKEN", "must-not-inherit")
	run := func(ctx context.Context, cmd string) (string, error) {
		raw, _ := json.Marshal(map[string]string{"command": cmd})
		return runCommand(ctx, root, raw)
	}
	out, err := run(t.Context(), `printf 'ok' > marker; printf '%s' "${LLMSTUDIO_ACCESS_TOKEN:-empty}"`)
	if err != nil || strings.TrimSpace(out) != "empty" {
		t.Fatalf("command: %q %v", out, err)
	}
	if b, err := root.ReadFile("marker"); err != nil || string(b) != "ok" {
		t.Fatalf("marker: %q %v", b, err)
	}
	for _, timeout := range []bool{false, true} {
		name := "canceled"
		if timeout {
			name = "deadline"
		}
		t.Run(name, func(t *testing.T) {
			var ctx context.Context
			var cancel context.CancelFunc
			if timeout {
				ctx, cancel = context.WithTimeout(t.Context(), 350*time.Millisecond)
			} else {
				ctx, cancel = context.WithCancel(t.Context())
			}
			defer cancel()
			done := make(chan error, 1)
			go func() {
				_, err := run(ctx, "(sleep 0.7; printf bad > "+name+") & printf started > "+name+".started; wait")
				done <- err
			}()
			until := time.Now().Add(300 * time.Millisecond)
			for {
				if _, err := root.Stat(name + ".started"); err == nil {
					break
				}
				if time.Now().After(until) {
					t.Fatal("child did not start")
				}
				time.Sleep(5 * time.Millisecond)
			}
			want := context.DeadlineExceeded
			if !timeout {
				cancel()
				want = context.Canceled
			}
			if err := <-done; !errors.Is(err, want) {
				t.Fatalf("got %v; want %v", err, want)
			}
			time.Sleep(750 * time.Millisecond)
			if _, err := os.Stat(filepath.Join(dir, name)); !os.IsNotExist(err) {
				t.Fatalf("descendant escaped cancellation: %v", err)
			}
		})
	}
}

func TestCommandTimeoutBudgetPipeDrainAndIsolation(t *testing.T) {
	if commandPath() == "" {
		t.Skip("bash unavailable")
	}
	tool := commandTool(commandPath())
	if tool.Alias != "bash" || !strings.Contains(tool.Description, "Bash syntax") {
		t.Fatalf("unexpected shell tool: %+v", tool)
	}
	var parsedSchema struct {
		Required   []string                     `json:"required"`
		Properties map[string]map[string]string `json:"properties"`
	}
	if err := json.Unmarshal(tool.InputSchema, &parsedSchema); err != nil {
		t.Fatalf("unmarshal command schema: %v", err)
	}
	if len(parsedSchema.Required) != 1 || parsedSchema.Required[0] != "command" {
		t.Fatalf("unexpected required schema: %+v", parsedSchema.Required)
	}
	if parsedSchema.Properties["timeout"]["type"] != "integer" {
		t.Fatalf("missing integer timeout property: %+v", parsedSchema.Properties)
	}

	dir := t.TempDir()
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()

	// Separate JSON/arg decoding errors from empty command errors.
	if _, err := runCommandWithTimeout(t.Context(), root, json.RawMessage(`{"command":"echo ok","timeout":"fast"}`), 120); err == nil || !strings.Contains(err.Error(), "invalid command arguments") {
		t.Fatalf("expected invalid command arguments error, got %v", err)
	}
	if _, err := runCommandWithTimeout(t.Context(), root, json.RawMessage(`{"command":"echo ok","unknown":1}`), 120); err == nil || !strings.Contains(err.Error(), "invalid command arguments") {
		t.Fatalf("expected unknown field decode error, got %v", err)
	}
	if _, err := runCommandWithTimeout(t.Context(), root, json.RawMessage(`{"command":"echo ok","timeout":-1}`), 120); err == nil || !strings.Contains(err.Error(), "invalid timeout argument") {
		t.Fatalf("expected invalid timeout error, got %v", err)
	}
	if _, err := runCommandWithTimeout(t.Context(), root, json.RawMessage(`{"command":"   "}`), 120); err == nil || !strings.Contains(err.Error(), "valid command is required") {
		t.Fatalf("expected empty command error, got %v", err)
	}

	// Verify budget resolution across endpoint limit and unlimited (0) modes.
	intPtr := func(v int) *int { return &v }
	if d, capped, err := resolveCommandTimeout(120, intPtr(300)); err != nil || d != 120*time.Second || !capped {
		t.Fatalf("cap check: d=%v capped=%v err=%v", d, capped, err)
	}
	if d, capped, err := resolveCommandTimeout(120, intPtr(45)); err != nil || d != 45*time.Second || capped {
		t.Fatalf("tool budget check: d=%v capped=%v err=%v", d, capped, err)
	}
	if d, capped, err := resolveCommandTimeout(0, nil); err != nil || d != 0 || capped {
		t.Fatalf("unlimited endpoint check: d=%v capped=%v err=%v", d, capped, err)
	}
	if d, capped, err := resolveCommandTimeout(0, intPtr(150)); err != nil || d != 150*time.Second || capped {
		t.Fatalf("unlimited endpoint with model timeout check: d=%v capped=%v err=%v", d, capped, err)
	}

	// Unlimited mode executes without deadline wrapper.
	outUnlimited, err := executeCommandWithDuration(t.Context(), root, `printf 'unlimited-ok'`, 0, 0, false)
	if err != nil || strings.TrimSpace(outUnlimited) != "unlimited-ok" {
		t.Fatalf("unlimited exec: out=%q err=%v", outUnlimited, err)
	}

	// Sub-second timeout with alive parent context: drains buffered output, kills descendants, wraps DeadlineExceeded, preserves parentCtx.
	captured, timeoutErr := executeCommandWithDuration(
		t.Context(),
		root,
		`(sleep 0.5; printf escaped > escaped.txt) & printf 'partial-before-timeout\n'; wait`,
		150*time.Millisecond,
		120,
		true,
	)
	if timeoutErr == nil || !errors.Is(timeoutErr, context.DeadlineExceeded) {
		t.Fatalf("expected DeadlineExceeded wrapping error, got %v", timeoutErr)
	}
	if !strings.Contains(captured, "partial-before-timeout") {
		t.Fatalf("expected buffered stdout drained before pipe close, got %q", captured)
	}
	msg := timeoutErr.Error()
	if !strings.Contains(msg, "120 秒") || !strings.Contains(msg, "设置 → Agent") || !strings.Contains(msg, "0") {
		t.Fatalf("unexpected readable timeout error message: %q", msg)
	}
	time.Sleep(550 * time.Millisecond)
	if _, statErr := os.Stat(filepath.Join(dir, "escaped.txt")); !os.IsNotExist(statErr) {
		t.Fatalf("descendant survived command timeout: %v", statErr)
	}

	// User cancel on parentCtx must return raw context.Canceled rather than recoverable timeout error.
	parentCtx, parentCancel := context.WithCancel(t.Context())
	defer parentCancel()
	cancelDone := make(chan error, 1)
	go func() {
		_, err := executeCommandWithDuration(
			parentCtx,
			root,
			fmt.Sprintf(`printf ready > %s && sleep 2`, "cancel.ready"),
			2*time.Second,
			120,
			false,
		)
		cancelDone <- err
	}()
	deadline := time.Now().Add(time.Second)
	for {
		if _, err := root.Stat("cancel.ready"); err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("cancel command did not start")
		}
		time.Sleep(5 * time.Millisecond)
	}
	parentCancel()
	if cancelErr := <-cancelDone; !errors.Is(cancelErr, context.Canceled) || strings.Contains(cancelErr.Error(), "设置 → Agent") {
		t.Fatalf("expected raw context.Canceled on parent cancel, got %v", cancelErr)
	}
}
