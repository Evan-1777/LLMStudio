package main

import (
	"context"
	"encoding/json"
	"net/http"
	"path/filepath"
	"testing"

	"github.com/egoist/mygo"

	"llmstudio/backend/internal/desktop"
)

func TestDesktopRuntimeUsesMyGoVersion(t *testing.T) {
	const version = "2.0.0-beta.3"
	defer mygo.App.SetVersion(mygo.App.Version())
	mygo.App.SetVersion(version)

	dir := t.TempDir()
	paths := desktop.ResolveStoragePaths(filepath.Join(dir, "LLMStudio.exe"), dir)
	rt, err := startDesktopRuntime(paths)
	if err != nil {
		t.Fatal(err)
	}
	defer rt.Close()

	req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, rt.Server.BaseURL()+"/api/v1/desktop/status", nil)
	if err != nil {
		t.Fatal(err)
	}
	const origin = "http://mygo.localhost"
	req.Header.Set("Origin", origin)
	req.Header.Set("Authorization", "Bearer "+rt.Server.Token())
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK || resp.Header.Get("Access-Control-Allow-Origin") != origin {
		t.Fatalf("desktop status unavailable to WebView2: %s, headers %v", resp.Status, resp.Header)
	}
	var status desktop.DesktopStatus
	if err := json.NewDecoder(resp.Body).Decode(&status); err != nil {
		t.Fatal(err)
	}
	bridge := &DesktopBridge{paths: paths}
	if got := bridge.GetRuntimeInfo().Version; got != version || status.Version != version {
		t.Fatalf("version mismatch: bridge=%q, status=%q, want %q", got, status.Version, version)
	}
}

func TestShouldHideOnClose(t *testing.T) {
	cases := []struct {
		name          string
		closeToTray   bool
		trayAvailable bool
		quitting      bool
		want          bool
	}{
		{name: "default exit", closeToTray: false, trayAvailable: true, want: false},
		{name: "tray unavailable", closeToTray: true, trayAvailable: false, want: false},
		{name: "explicit quit", closeToTray: true, trayAvailable: true, quitting: true, want: false},
		{name: "hide to tray", closeToTray: true, trayAvailable: true, want: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := shouldHideOnClose(tc.closeToTray, tc.trayAvailable, tc.quitting); got != tc.want {
				t.Fatalf("shouldHideOnClose(%v, %v, %v) = %v, want %v", tc.closeToTray, tc.trayAvailable, tc.quitting, got, tc.want)
			}
		})
	}
}

func TestSetCloseToTrayWriteFailureKeepsPublishedValue(t *testing.T) {
	ctx := context.Background()
	store, err := desktop.OpenDesktopStore(ctx, filepath.Join(t.TempDir(), "desktop.db"))
	if err != nil {
		t.Fatalf("OpenDesktopStore: %v", err)
	}

	bridge := &DesktopBridge{}
	bridge.attachStore(store, true)
	if err := store.Close(); err != nil {
		t.Fatalf("close store: %v", err)
	}

	settings, err := bridge.SetCloseToTray(ctx, false)
	if err == nil {
		t.Fatal("SetCloseToTray on a closed store should fail")
	}
	if !bridge.closeToTray.Load() {
		t.Fatal("failed write must not publish a new close behavior")
	}
	if !settings.CloseToTray {
		t.Fatal("failed write should report the last confirmed value")
	}
}
