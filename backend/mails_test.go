package main

import (
	"html"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/mails"
)

// Every account e-mail leaves in the language of the account, with its link or its code.
// MAILS_DIR=<folder> keeps the pages, to look at them.
func TestAccountMails(t *testing.T) {
	t.Setenv("ROOM_APP_URL", "https://room.test/")
	app, _ := newAccessApp(t)
	registerMails(app)
	registerCodes(app)

	for language, prefix := range map[string]string{"fr": "/fr", "en": ""} {
		user, _ := newUser(t, app, "user"+language, "learner")
		user.Set("language", language)
		if err := app.Save(user); err != nil {
			t.Fatal(err)
		}
		for page, send := range map[string]func(core.App, *core.Record) error{
			"verify":        mails.SendRecordVerification,
			"reset":         mails.SendRecordPasswordReset,
			"confirm-email": func(a core.App, r *core.Record) error { return mails.SendRecordChangeEmail(a, r, "new@test.dev") },
			"code":          func(a core.App, r *core.Record) error { return mails.SendRecordOTP(a, r, "otp", "48205173") },
		} {
			name := page + " in " + language
			app.TestMailer.Reset()
			if err := send(app, user); err != nil {
				t.Fatalf("%s: %v", name, err)
			}
			message := app.TestMailer.LastMessage()
			text := mailTexts[language][page]
			if message.Subject != text.Subject+" · rOOm" {
				t.Errorf("%s: subject %q", name, message.Subject)
			}
			shown := html.UnescapeString(message.HTML)
			for _, part := range []string{text.Trail, text.Intro, text.Action, text.Outro} {
				if !strings.Contains(shown, part) {
					t.Errorf("%s: %q is missing", name, part)
				}
			}
			if page == "code" {
				if !strings.Contains(shown, ">48205173<") || !strings.Contains(message.Text, "48205173") {
					t.Errorf("%s: the code is missing", name)
				}
				if strings.Contains(message.HTML, "href=") {
					t.Errorf("%s: a link is not expected", name)
				}
			} else {
				link := regexp.MustCompile(`https://\S+`).FindString(message.Text)
				if !strings.HasPrefix(link, "https://room.test"+prefix+"/auth/"+page+"?token=ey") {
					t.Errorf("%s: link %q", name, link)
				}
				if strings.Count(shown, `href="`+link+`"`) != 2 || !strings.Contains(shown, ">"+link+"<") {
					t.Errorf("%s: the page does not have the link of the text", name)
				}
			}
			if folder := os.Getenv("MAILS_DIR"); folder != "" {
				if err := os.WriteFile(filepath.Join(folder, language+"-"+page+".html"), []byte(message.HTML), 0o600); err != nil {
					t.Fatal(err)
				}
			}
		}
	}
}
