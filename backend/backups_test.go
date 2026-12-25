package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
)

// The administrators, and only them, are told when the backups stop reaching Drive.
func TestBackupsWarning(t *testing.T) {
	app, err := tests.NewTestAppWithConfig(core.BaseAppConfig{DataDir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	if err := app.RunAllMigrations(); err != nil {
		t.Fatal(err)
	}
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	for name, role := range map[string]string{"chief": "admin", "someone": "learner"} {
		user := core.NewRecord(users)
		user.Set("username", name)
		user.Set("role", role)
		user.Set("language", "fr")
		user.SetEmail(name + "@test.dev")
		user.SetPassword("password-of-" + name)
		if err := app.Save(user); err != nil {
			t.Fatal(err)
		}
	}
	watchBackups(app)
	run := func() int {
		app.TestMailer.Reset()
		for _, job := range app.Cron().Jobs() {
			if job.Id() == "roomBackups" {
				job.Run()
			}
		}
		return app.TestMailer.TotalSend()
	}

	sent := filepath.Join(filepath.Dir(app.DataDir()), "backup-sent")
	defer os.Remove(sent)
	if n := run(); n != 0 {
		t.Fatalf("not set up: %d e-mails", n)
	}
	if err := os.WriteFile(sent, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if n := run(); n != 0 {
		t.Fatalf("just sent: %d e-mails", n)
	}
	old := time.Now().Add(-49 * time.Hour)
	if err := os.Chtimes(sent, old, old); err != nil {
		t.Fatal(err)
	}
	if n := run(); n != 1 {
		t.Fatalf("stopped: %d e-mails", n)
	}
	message := app.TestMailer.LastMessage()
	if message.To[0].Address != "chief@test.dev" || !strings.Contains(message.Text, old.Format("2006-01-02")) {
		t.Fatalf("unexpected e-mail: %v", message)
	}
}
