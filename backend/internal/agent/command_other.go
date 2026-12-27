//go:build !windows && !linux && !darwin

package agent

import (
	"context"
	"errors"
	"os"
)

func shellSyntax(string) string { return "unavailable shell syntax" }

func commandPath() string { return "" }
func launchCommand(context.Context, string, string, string, *os.File) error {
	return errors.New("shell unavailable")
}
