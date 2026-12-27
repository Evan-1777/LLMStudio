package agent

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	"llmstudio/backend/internal/plugin"
	"llmstudio/backend/internal/store"
)

const (
	DefaultCommandTimeoutSeconds = store.DefaultCommandTimeoutSeconds
	MaxCommandTimeoutSeconds     = store.MaxCommandTimeoutSeconds
)

func commandTool(shell string) plugin.ChatTool {
	return plugin.ChatTool{
		Alias: "bash",
		Description: "Run a command using " + shellSyntax(shell) + " from the workspace. " +
			"Optional timeout sets a per-command budget in seconds (positive integer <= 86400; " +
			"capped by the endpoint command timeout setting when positive, or unrestricted when set to 0). " +
			"The working directory is not a sandbox.",
		InputSchema: schema([]string{"command"}, map[string]string{"command": "string", "timeout": "integer"}),
	}
}

type commandTimeoutError struct {
	timeout         time.Duration
	endpointTimeout int
	capped          bool
}

func (e *commandTimeoutError) Error() string {
	var durText string
	if e.timeout >= time.Second && e.timeout%time.Second == 0 {
		durText = fmt.Sprintf("%d 秒", int(e.timeout/time.Second))
	} else {
		durText = fmt.Sprintf("%.2f 秒", e.timeout.Seconds())
	}
	if e.capped {
		return fmt.Sprintf("命令执行超时（已达设置上限 %s；单次 timeout 参数受「设置 → Agent」当前上限 %d 秒限制）。可在「设置 → Agent」中调高命令超时时间或设为 0 表示不限时。", durText, e.endpointTimeout)
	}
	return fmt.Sprintf("命令执行超时（超过 %s）。可为 bash 工具指定更大的 timeout 参数（单位：秒），或在「设置 → Agent」中调整命令超时时间（设为 0 表示不限时）。", durText)
}

func (e *commandTimeoutError) Is(target error) bool {
	return target == context.DeadlineExceeded
}

func (e *commandTimeoutError) Unwrap() error {
	return context.DeadlineExceeded
}

func resolveCommandTimeout(endpointTimeoutSec int, requestedTimeout *int) (time.Duration, bool, error) {
	if endpointTimeoutSec < 0 || endpointTimeoutSec > MaxCommandTimeoutSeconds {
		return 0, false, fmt.Errorf("invalid endpoint command timeout %d: must be between 0 and %d", endpointTimeoutSec, MaxCommandTimeoutSeconds)
	}
	if requestedTimeout != nil && (*requestedTimeout < 0 || *requestedTimeout > MaxCommandTimeoutSeconds) {
		return 0, false, fmt.Errorf("invalid timeout argument %d: must be between 0 and %d seconds", *requestedTimeout, MaxCommandTimeoutSeconds)
	}
	if endpointTimeoutSec > 0 {
		if requestedTimeout == nil || *requestedTimeout == 0 {
			return time.Duration(endpointTimeoutSec) * time.Second, false, nil
		}
		if *requestedTimeout > endpointTimeoutSec {
			return time.Duration(endpointTimeoutSec) * time.Second, true, nil
		}
		return time.Duration(*requestedTimeout) * time.Second, false, nil
	}
	if requestedTimeout != nil && *requestedTimeout > 0 {
		return time.Duration(*requestedTimeout) * time.Second, false, nil
	}
	return 0, false, nil
}

func runCommand(ctx context.Context, root *os.Root, raw json.RawMessage) (string, error) {
	return runCommandWithTimeout(ctx, root, raw, DefaultCommandTimeoutSeconds)
}

func runCommandWithTimeout(ctx context.Context, root *os.Root, raw json.RawMessage, endpointTimeoutSec int) (string, error) {
	var args struct {
		Command string `json:"command"`
		Timeout *int   `json:"timeout"`
	}
	dec := json.NewDecoder(strings.NewReader(string(raw)))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&args); err != nil {
		return "", fmt.Errorf("invalid command arguments: %w", err)
	}
	if strings.TrimSpace(args.Command) == "" || len(args.Command) > 16000 || strings.ContainsRune(args.Command, 0) {
		return "", errors.New("a valid command is required (maximum 16000 bytes)")
	}
	timeout, capped, err := resolveCommandTimeout(endpointTimeoutSec, args.Timeout)
	if err != nil {
		return "", err
	}
	return executeCommandWithDuration(ctx, root, args.Command, timeout, endpointTimeoutSec, capped)
}

func executeCommandWithDuration(
	parentCtx context.Context,
	root *os.Root,
	command string,
	timeout time.Duration,
	endpointTimeoutSec int,
	capped bool,
) (string, error) {
	shell := commandPath()
	if shell == "" {
		return "", errors.New("shell unavailable")
	}
	r, w, err := os.Pipe()
	if err != nil {
		return "", err
	}
	defer r.Close()

	cmdCtx := parentCtx
	var cancel context.CancelFunc
	if timeout > 0 {
		cmdCtx, cancel = context.WithTimeout(parentCtx, timeout)
		defer cancel()
	}

	var out commandOutput
	done := make(chan struct{})
	go func() { defer close(done); _, _ = io.Copy(&out, r) }()
	err = launchCommand(cmdCtx, shell, root.Name(), command, w)
	w.Close()
	select {
	case <-done:
	case <-time.After(200 * time.Millisecond):
		_ = r.Close()
		<-done
	}
	captured := strings.ToValidUTF8(out.String(), "?")
	if parentErr := parentCtx.Err(); parentErr != nil {
		return captured, parentErr
	}
	if timeout > 0 && errors.Is(cmdCtx.Err(), context.DeadlineExceeded) {
		return captured, &commandTimeoutError{
			timeout:         timeout,
			endpointTimeout: endpointTimeoutSec,
			capped:          capped,
		}
	}
	return captured, err
}

type commandOutput struct{ strings.Builder }

func (o *commandOutput) Write(p []byte) (int, error) {
	const marker = "\n[output truncated]"
	budget := maxOutput - len(marker) - o.Len()
	if budget >= 0 {
		o.Builder.Write(p[:min(len(p), budget)])
		if len(p) > budget {
			o.WriteString(marker)
		}
	}
	return len(p), nil
}

// Only shell/user environment is inherited, not gateway connection variables.
func commandEnvironment() []string {
	var env []string
	for _, name := range []string{"PATH", "HOME", "USER", "LANG", "LC_ALL", "TERM", "TMPDIR", "TEMP", "TMP", "SystemRoot", "ComSpec", "PATHEXT", "USERPROFILE", "LOCALAPPDATA", "APPDATA"} {
		if value, ok := os.LookupEnv(name); ok {
			env = append(env, name+"="+value)
		}
	}
	return env
}
