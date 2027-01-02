package main

import (
	"bytes"
	"html/template"
	"log"
	"os"
	"strings"

	"github.com/pocketbase/pocketbase/core"
)

// The account e-mails, in the language of the account. Their look is shown,
// with every text, by mockups/emails.html.

// registerMails writes the account e-mails in the language of the account,
// with links to the pages of the app rather than to PocketBase.
func registerMails(app core.App) {
	app.OnMailerRecordVerificationSend("users").BindFunc(func(e *core.MailerRecordEvent) error {
		if err := writeMail(app, e, "verify"); err != nil {
			return err
		}
		return e.Next()
	})
	app.OnMailerRecordPasswordResetSend("users").BindFunc(func(e *core.MailerRecordEvent) error {
		if err := writeMail(app, e, "reset"); err != nil {
			return err
		}
		return e.Next()
	})
	app.OnMailerRecordEmailChangeSend("users").BindFunc(func(e *core.MailerRecordEvent) error {
		if err := writeMail(app, e, "confirm-email"); err != nil {
			return err
		}
		return e.Next()
	})
}

// registerCodes sends the code an administrator types after the password.
func registerCodes(app core.App) {
	app.OnMailerRecordOTPSend("users").BindFunc(func(e *core.MailerRecordEvent) error {
		code, _ := e.Meta["password"].(string)
		if err := fillMail(e, "code", "", code); err != nil {
			return err
		}
		if app.IsDev() {
			// On the computer of a developer, no e-mail leaves.
			log.Printf("Sign-in code of %s: %s", e.Record.GetString("username"), code)
		}
		return e.Next()
	})
	// PocketBase replaces the password of an account whose address the code verifies.
	// Here the password was just given: the address is verified first, and it stays.
	app.OnRecordAuthWithOTPRequest("users").BindFunc(func(e *core.RecordAuthWithOTPRequestEvent) error {
		if !e.Record.Verified() && e.OTP.SentTo() == e.Record.Email() {
			e.Record.SetVerified(true)
			if err := e.App.Save(e.Record); err != nil {
				return err
			}
		}
		return e.Next()
	})
}

// mailText: Trail is the word after the logo, as in the header of the site.
// Action is the label of the button; the e-mail of the code has none.
type mailText struct{ Trail, Subject, Intro, Action, Outro string }

var mailTexts = map[string]map[string]mailText{
	"en": {
		"verify":        {"welcome", "Confirm your e-mail address", "Welcome to rOOm! Confirm your e-mail address to publish and comment.", "Confirm my address", "If you did not create an account, ignore this e-mail."},
		"reset":         {"password", "Reset your password", "Someone asked to reset the password of your rOOm account.", "Choose a new password", "If it was not you, ignore this e-mail: your password does not change."},
		"confirm-email": {"address", "Confirm your new e-mail address", "You asked to change the e-mail address of your rOOm account.", "Confirm the new address", "If it was not you, ignore this e-mail."},
		"code":          {"sign-in", "Your sign-in code", "Type this code to finish signing in to rOOm. It is valid for 10 minutes.", "", "If you are not signing in, someone knows your password: change it now."},
	},
	"fr": {
		"verify":        {"bienvenue", "Confirmez votre adresse e-mail", "Bienvenue sur rOOm ! Confirmez votre adresse pour publier et commenter.", "Confirmer mon adresse", "Si vous n'avez pas créé de compte, ignorez ce message."},
		"reset":         {"mot de passe", "Réinitialisez votre mot de passe", "Quelqu'un a demandé à réinitialiser le mot de passe de votre compte rOOm.", "Choisir un nouveau mot de passe", "Si ce n'est pas vous, ignorez ce message : votre mot de passe ne change pas."},
		"confirm-email": {"adresse", "Confirmez votre nouvelle adresse e-mail", "Vous avez demandé à changer l'adresse e-mail de votre compte rOOm.", "Confirmer la nouvelle adresse", "Si ce n'est pas vous, ignorez ce message."},
		"code":          {"connexion", "Votre code de connexion", "Saisissez ce code pour terminer votre connexion à rOOm. Il est valable 10 minutes.", "", "Si vous n'êtes pas en train de vous connecter, quelqu'un connaît votre mot de passe : changez-le tout de suite."},
	},
}

var mailFallback = map[string]string{
	"en": "The button does not work? Copy this link into your browser:",
	"fr": "Le bouton ne marche pas ? Copiez ce lien dans votre navigateur :",
}

func mailLanguage(record *core.Record) string {
	if record.GetString("language") == "fr" {
		return "fr"
	}
	return "en"
}

func writeMail(app core.App, e *core.MailerRecordEvent, page string) error {
	token, _ := e.Meta["token"].(string)
	if token == "" {
		return nil
	}
	base := strings.TrimRight(os.Getenv("ROOM_APP_URL"), "/")
	if base == "" {
		base = strings.TrimRight(app.Settings().Meta.AppURL, "/")
	}
	prefix := ""
	if mailLanguage(e.Record) == "fr" {
		prefix = "/fr"
	}
	return fillMail(e, page, base+prefix+"/auth/"+page+"?token="+token, "")
}

// fillMail writes the subject and both versions of an e-mail, which has either a link or a code.
func fillMail(e *core.MailerRecordEvent, page, link, code string) error {
	language := mailLanguage(e.Record)
	text := mailTexts[language][page]
	var html bytes.Buffer
	err := mailTemplate.Execute(&html, struct {
		mailText
		Language, Fallback, Link, Code string
	}{text, language, mailFallback[language], link, code})
	if err != nil {
		return err
	}
	e.Message.Subject = text.Subject + " · rOOm"
	e.Message.HTML = html.String()
	e.Message.Text = text.Intro + "\n\n" + link + code + "\n\n" + text.Outro
	return nil
}

// Tables and inline styles: what e-mail programs display reliably. The colours are
// the tokens of frontend/app/assets/css/main.css, light then dark.
var mailTemplate = template.Must(template.New("mail").Parse(`<!DOCTYPE html>
<html lang="{{.Language}}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>{{.Subject}}</title>
<style>
@media (prefers-color-scheme: dark) {
  .page { background: #0b111d !important; }
  .card { background: #101828 !important; }
  .text { color: #e5e7eb !important; }
  .muted { color: #99a1af !important; }
  .line { border-color: #1e2939 !important; }
  .soft { background: #1e2939 !important; color: #e5e7eb !important; }
  .button { background: #2b7fff !important; }
  .link { color: #8ec5ff !important; }
  .cursor { color: #2b7fff !important; }
  .alert { background: #33202f !important; color: #ffa2a2 !important; }
}
@media (max-width: 480px) { .card { padding: 28px 22px !important; } }
</style>
</head>
<body class="page" style="margin:0;background:#f4f5f7">
<div style="display:none;max-height:0;overflow:hidden">{{.Intro}}</div>
<table class="page" role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f4f5f7">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td class="text" style="padding:0 12px 18px;{{template "font"}};font-size:22px;line-height:28px;font-weight:800;color:#0d0d0f">rOOm<span class="muted" style="font-weight:500;color:#656b78">/{{.Trail}}</span><span class="cursor" style="color:#155dfc">_</span></td></tr>
<tr><td class="card" bgcolor="#ffffff" style="padding:36px;border-radius:24px;{{template "font"}}">
<h1 class="text" style="margin:0 0 12px;font-size:24px;line-height:31px;font-weight:700;color:#0d0d0f">{{.Subject}}</h1>
<p class="text" style="margin:0 0 24px;font-size:16px;line-height:25px;color:#0d0d0f">{{.Intro}}</p>
{{if .Code -}}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="soft" align="center" bgcolor="#eceef2" style="padding:20px 12px;border-radius:16px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:32px;line-height:40px;font-weight:700;letter-spacing:5px;color:#0d0d0f">{{.Code}}</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px"><tr><td class="alert" bgcolor="#fbe9e9" style="padding:14px 18px;border-radius:16px;font-size:14px;line-height:21px;color:#b91c1c">{{.Outro}}</td></tr></table>
{{- else -}}
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td class="button" bgcolor="#155dfc" style="border-radius:9999px"><a href="{{.Link}}" style="display:inline-block;padding:13px 26px;{{template "font"}};font-size:16px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none">{{.Action}}</a></td></tr></table>
<p class="muted" style="margin:24px 0 0;font-size:13px;line-height:20px;color:#656b78">{{.Fallback}}<br><a class="link" href="{{.Link}}" style="color:#1447e6;word-break:break-all">{{.Link}}</a></p>
<p class="muted line" style="margin:28px 0 0;padding-top:20px;border-top:1px solid #e5e7eb;font-size:13px;line-height:20px;color:#656b78">{{.Outro}}</p>
{{- end}}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
{{define "font"}}font-family:'Plus Jakarta Sans',system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif{{end}}`))
