package agent

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/windows"
)

func TestCommandWindowsPowerShell(t *testing.T) {
	system, err := windows.GetSystemDirectory()
	if err != nil {
		t.Fatal(err)
	}
	for _, version := range []string{"7", "5.1"} {
		t.Run(version, func(t *testing.T) {
			if version == "5.1" {
				// Exercise discovery on a machine without pwsh on PATH.
				t.Setenv("PATH", system)
			} else if _, err := exec.LookPath("pwsh.exe"); err != nil {
				t.Skip("PowerShell 7 unavailable")
			}
			shell := commandPath()
			tool := commandTool(shell)
			if !filepath.IsAbs(shell) || tool.Alias != "bash" || !strings.Contains(tool.Description, "PowerShell "+version) {
				t.Fatalf("shell %q, tool %+v", shell, tool)
			}
			t.Logf("testing %s", shellSyntax(shell))
			dir := filepath.Join(t.TempDir(), "中文 [文件] O'Brien")
			if err := os.Mkdir(dir, 0700); err != nil {
				t.Fatal(err)
			}
			root, err := os.OpenRoot(dir)
			if err != nil {
				t.Fatal(err)
			}
			defer root.Close()
			t.Setenv("LLMSTUDIO_ACCESS_TOKEN", "must-not-inherit")
			run := func(command string) (string, error) {
				raw, _ := json.Marshal(map[string]string{"command": command})
				return runCommand(t.Context(), root, raw)
			}
			// A valid command near the tool limit can exceed the Windows command
			// line limit when passed as Base64-encoded UTF-16.
			longComment := "# " + strings.Repeat("x", 15000) + "\n"
			out, err := run(longComment + `if ($env:LLMSTUDIO_ACCESS_TOKEN -or $env:LLMSTUDIO_COMMAND) { throw 'unexpected environment' }
$PSVersionTable.PSVersion.ToString()
Set-Content -LiteralPath '标记.txt' -Value '你好 "世界" 🌍' -Encoding UTF8
Get-Content '标记.txt' -Encoding UTF8
[Console]::Error.WriteLine('中文错误')`)
			if err != nil || !strings.HasPrefix(out, version+".") || !strings.Contains(out, `你好 "世界" 🌍`) || !strings.Contains(out, "中文错误") {
				t.Fatalf("version, output or environment: %q, %v", out, err)
			}
			if _, err := root.Stat("标记.txt"); err != nil {
				t.Fatal(err)
			}
			for _, tc := range []struct{ command, want, status string }{
				{"Write-Output '失败'; exit 23", "失败", "exit status 23"},
				{"Write-Error '出错了'; Write-Output 'unexpected'", "出错了", "exit status 1"},
				{"throw '终止错误'", "终止错误", "exit status 1"},
				{"Write-Output '未闭合引号", "未闭合引号", "exit status 1"},
				{"cmd.exe /d /c exit 17", "", "exit status 17"},
				{"cmd.exe /d /c exit 17; Write-Output '已恢复'", "已恢复", ""},
			} {
				out, err := run(tc.command)
				got := ""
				if err != nil {
					got = err.Error()
				}
				if got != tc.status || !strings.Contains(out, tc.want) || strings.Contains(out, "#< CLIXML") || strings.Contains(out, "\x1b[") {
					t.Errorf("command %q: %q, %v", tc.command, out, err)
				}
			}
			t.Run("timeout", func(t *testing.T) {
				limit := 5 * time.Second
				limitSeconds := 5
				if version == "5.1" {
					// Windows PowerShell 5.1 cold-starts can exceed 20s on CI runners; match cancel deadline.
					limit = 45 * time.Second
					limitSeconds = 45
				}
				out, err := executeCommandWithDuration(t.Context(), root, "[Console]::Out.WriteLine('就绪'); [Console]::Out.Flush(); Start-Sleep -Seconds 60", limit, limitSeconds, false)
				if !errors.Is(err, context.DeadlineExceeded) || !strings.Contains(out, "就绪") {
					t.Fatalf("timeout: %q, %v", out, err)
				}
			})
			t.Run("cancel", func(t *testing.T) {
				testPowerShellCancellation(t, root)
			})
		})
	}
}

func testPowerShellCancellation(t *testing.T, root *os.Root) {
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	type result struct {
		out string
		err error
	}
	done := make(chan result, 1)
	go func() {
		out, err := executeCommandWithDuration(ctx, root, `
$exe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$start = [Diagnostics.ProcessStartInfo]::new($exe, '-NoProfile -NonInteractive -Command Start-Sleep -Seconds 60')
$start.UseShellExecute = $false
$start.CreateNoWindow = $true
$child = [Diagnostics.Process]::Start($start)
[IO.File]::WriteAllText('child.pid', [string]$child.Id)
Start-Sleep -Seconds 60`, 60*time.Second, 60, false)
		done <- result{out, err}
	}()
	deadline := time.Now().Add(45 * time.Second)
	var pid uint64
	for pid == 0 && time.Now().Before(deadline) {
		select {
		case res := <-done:
			t.Fatalf("exited before cancellation: %q, %v", res.out, res.err)
		case <-time.After(25 * time.Millisecond):
			data, _ := root.ReadFile("child.pid")
			pid, _ = strconv.ParseUint(string(data), 10, 32)
		}
	}
	if pid == 0 {
		t.Fatal("child did not start")
	}
	child, err := windows.OpenProcess(windows.SYNCHRONIZE|windows.PROCESS_TERMINATE, false, uint32(pid))
	if err != nil {
		t.Fatal(err)
	}
	defer windows.CloseHandle(child)
	cancel()
	if res := <-done; !errors.Is(res.err, context.Canceled) {
		t.Errorf("cancel: %q, %v", res.out, res.err)
	}
	if status, err := windows.WaitForSingleObject(child, 3000); err != nil || status != windows.WAIT_OBJECT_0 {
		_ = windows.TerminateProcess(child, 1)
		t.Fatalf("child remained alive: %d, %v", status, err)
	}
}
