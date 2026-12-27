package agent

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"unicode/utf16"
	"unsafe"

	"golang.org/x/sys/windows"
)

func shellSyntax(shell string) string {
	if strings.EqualFold(filepath.Base(shell), "pwsh.exe") {
		return "PowerShell 7 syntax on Windows (pwsh.exe)"
	}
	return "Windows PowerShell 5.1 syntax (powershell.exe, && and || are unavailable)"
}

func commandPath() string {
	// Only use an absolute PATH match. Disregard executables from the current directory.
	if exe, err := exec.LookPath("pwsh.exe"); err == nil && filepath.IsAbs(exe) && strings.EqualFold(filepath.Base(exe), "pwsh.exe") {
		return exe
	}
	dir, err := windows.GetSystemDirectory()
	if err != nil {
		return ""
	}
	exe := filepath.Join(dir, "WindowsPowerShell", "v1.0", "powershell.exe")
	if fi, err := os.Stat(exe); err == nil && fi.Mode().IsRegular() {
		return exe
	}
	return ""
}

// Parse user code only after selecting UTF-8, including for syntax errors.
// -EncodedCommand can serialize redirected errors as CLIXML in 5.1.
const powerShellLauncher = `[Console]::OutputEncoding = $OutputEncoding = [Text.UTF8Encoding]::new($false)
$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath ([Environment]::CurrentDirectory)
$llmstudioScript = [scriptblock]::Create($env:LLMSTUDIO_COMMAND)
$env:LLMSTUDIO_COMMAND = $null
& $llmstudioScript`

// Only propagate a native exit code if the final command failed.
const powerShellStatus = `
if (-not $?) {
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    exit 1
}`

func launchCommand(ctx context.Context, shell, dir, command string, output *os.File) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	job, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(job)
	limits := windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION{}
	limits.BasicLimitInformation.LimitFlags = windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	if _, err := windows.SetInformationJobObject(job, windows.JobObjectExtendedLimitInformation, uintptr(unsafe.Pointer(&limits)), uint32(unsafe.Sizeof(limits))); err != nil {
		return err
	}
	nul, err := os.Open("NUL")
	if err != nil {
		return err
	}
	defer nul.Close()
	own := windows.CurrentProcess()
	handles := make([]windows.Handle, 2)
	for i, h := range []uintptr{nul.Fd(), output.Fd()} {
		if err := windows.DuplicateHandle(own, windows.Handle(h), own, &handles[i], 0, true, windows.DUPLICATE_SAME_ACCESS); err != nil {
			return err
		}
		defer windows.CloseHandle(handles[i])
	}
	attrs, err := windows.NewProcThreadAttributeList(2)
	if err != nil {
		return err
	}
	defer attrs.Delete()
	if err := attrs.Update(windows.PROC_THREAD_ATTRIBUTE_HANDLE_LIST, unsafe.Pointer(&handles[0]), unsafe.Sizeof(handles[0])*2); err != nil {
		return err
	}
	// Keep children of the Microsoft Store edition in the same job on cancellation.
	const desktopAppPolicy = 0x00020012 // PROC_THREAD_ATTRIBUTE_DESKTOP_APP_POLICY
	noBreakaway := uint32(2)            // PROCESS_CREATION_DESKTOP_APP_BREAKAWAY_DISABLE_PROCESS_TREE
	if err := attrs.Update(desktopAppPolicy, unsafe.Pointer(&noBreakaway), unsafe.Sizeof(noBreakaway)); err != nil {
		return err
	}
	startup := windows.StartupInfoEx{ProcThreadAttributeList: attrs.List()}
	startup.Cb = uint32(unsafe.Sizeof(startup))
	startup.Flags = windows.STARTF_USESTDHANDLES
	startup.StdInput, startup.StdOutput, startup.StdErr = handles[0], handles[1], handles[1]
	args, _ := windows.UTF16PtrFromString(windows.ComposeCommandLine([]string{shell, "-NoLogo", "-NoProfile", "-NonInteractive", "-OutputFormat", "Text", "-Command", powerShellLauncher}))
	exe, _ := windows.UTF16PtrFromString(shell)
	folder, err := windows.UTF16PtrFromString(dir)
	if err != nil {
		return err
	}
	names := append(commandEnvironment(), "NO_COLOR=1", "LLMSTUDIO_COMMAND="+command+powerShellStatus)
	slices.SortFunc(names, func(a, b string) int { return strings.Compare(strings.ToUpper(a), strings.ToUpper(b)) })
	env := append(utf16.Encode([]rune(strings.Join(names, "\x00"))), 0, 0)
	var process windows.ProcessInformation
	// Store aliases reject PROC_THREAD_ATTRIBUTE_JOB_LIST. Suspend until
	// assignment succeeds so no command can spawn a child before then.
	const flags = windows.CREATE_SUSPENDED | windows.CREATE_NO_WINDOW | windows.EXTENDED_STARTUPINFO_PRESENT | windows.CREATE_UNICODE_ENVIRONMENT
	err = windows.CreateProcess(exe, args, nil, nil, true, flags, &env[0], folder, &startup.StartupInfo, &process)
	runtime.KeepAlive(handles)
	runtime.KeepAlive(noBreakaway)
	if err != nil {
		return fmt.Errorf("start PowerShell: %w", err)
	}
	defer windows.CloseHandle(process.Thread)
	defer windows.CloseHandle(process.Process)
	if err := windows.AssignProcessToJobObject(job, process.Process); err != nil {
		_ = windows.TerminateProcess(process.Process, 1)
		return fmt.Errorf("assign PowerShell job: %w", err)
	}
	if _, err := windows.ResumeThread(process.Thread); err != nil {
		return fmt.Errorf("resume PowerShell: %w", err)
	}
	done := make(chan error, 1)
	go func() {
		_, err := windows.WaitForSingleObject(process.Process, windows.INFINITE)
		if err == nil {
			var code uint32
			err = windows.GetExitCodeProcess(process.Process, &code)
			if err == nil && code != 0 {
				err = fmt.Errorf("exit status %d", code)
			}
		}
		done <- err
	}()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		_ = windows.TerminateJobObject(job, 1)
		<-done
		return ctx.Err()
	}
}
