package main

import (
	"errors"
	"log"
	"os"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/plugins/migratecmd"
	"github.com/pocketbase/pocketbase/tools/types"
	"github.com/spf13/cobra"

	_ "room-backend/migrations"
)

func main() {
	app := pocketbase.New()

	// The migrations of backend/migrations run when the server starts.
	migratecmd.MustRegister(app, app.RootCmd, migratecmd.Config{Dir: "migrations"})

	registerMails(app)
	registerCodes(app)

	// What was asked to the tutor is kept for 30 days.
	app.Cron().MustAdd("tutor_exchanges", "20 3 * * *", func() {
		if err := forgetExchanges(app, time.Now()); err != nil {
			app.Logger().Error("the old exchanges with the tutor were not deleted", "error", err)
		}
	})

	// Every hour, because the news of a live is only worth a day.
	app.Cron().MustAdd("notifications", "40 * * * *", func() {
		if err := forgetNotifications(app, time.Now()); err != nil {
			app.Logger().Error("the old notifications were not deleted", "error", err)
		}
	})

	// The first administrator is designated here; the others in the app.
	app.RootCmd.AddCommand(&cobra.Command{
		Use:   "promote <email>",
		Short: "Give the administrator role of rOOm to an account",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			if err := app.Bootstrap(); err != nil {
				return err
			}
			user, err := app.FindAuthRecordByEmail("users", args[0])
			if err != nil {
				return errors.New("no account with this e-mail")
			}
			user.Set("role", "admin")
			user.RefreshTokenKey() // signs in again, this time with a code
			if err := app.Save(user); err != nil {
				return err
			}
			log.Printf("%s is now an administrator", args[0])
			return nil
		},
	})

	// The account the site signs in with. Its password is read from the environment:
	// on the command line, every user of the machine could see it.
	app.RootCmd.AddCommand(&cobra.Command{
		Use:   "site-account",
		Short: "Create or update the superuser given by NUXT_POCKETBASE_ADMIN_EMAIL and _PASSWORD",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			email, password := os.Getenv("NUXT_POCKETBASE_ADMIN_EMAIL"), os.Getenv("NUXT_POCKETBASE_ADMIN_PASSWORD")
			if email == "" || password == "" {
				return errors.New("NUXT_POCKETBASE_ADMIN_EMAIL and NUXT_POCKETBASE_ADMIN_PASSWORD are required")
			}
			return saveSiteAccount(app, email, password)
		},
	})

	if err := app.Start(); err != nil {
		log.Fatal(err)
	}
}

func forgetExchanges(app core.App, now time.Time) error {
	_, err := app.DB().NewQuery("DELETE FROM tutor_exchanges WHERE created < {:before}").
		Bind(dbx.Params{"before": now.UTC().AddDate(0, 0, -30).Format(types.DefaultDateLayout)}).Execute()
	return err
}

// How many days a notification is kept once read, by type (NOTIFICATION_TYPES in
// frontend/shared/types/notifications.ts). Those not listed, the decisions about a
// publication and the orders, are kept the longest.
var notificationDays = map[string]int{
	"live":   1, // the site already deletes it when the live ends
	"course": 30, "follow": 30,
	"review": 30, "new_order": 30, "error": 30,
	"comment": 90, "reply": 90,
}

const longestNotificationDays = 180

// forgetNotifications deletes the old notifications. One that was not read is kept
// twice as long, except the news of a live.
func forgetNotifications(app core.App, now time.Time) error {
	before := func(days int) string {
		return now.UTC().AddDate(0, 0, -days).Format(types.DefaultDateLayout)
	}
	forget := func(condition string, days, unreadDays int, params dbx.Params) error {
		params["read"], params["unread"] = before(days), before(unreadDays)
		_, err := app.DB().NewQuery("DELETE FROM notifications WHERE " + condition +
			" AND ((read = TRUE AND created < {:read}) OR created < {:unread})").Bind(params).Execute()
		return err
	}
	others, names := dbx.Params{}, []string{}
	for kind, days := range notificationDays {
		others[kind] = kind
		names = append(names, "{:"+kind+"}")
		unreadDays := 2 * days
		if kind == "live" {
			unreadDays = days
		}
		if err := forget("type = {:type}", days, unreadDays, dbx.Params{"type": kind}); err != nil {
			return err
		}
	}
	return forget("type NOT IN ("+strings.Join(names, ", ")+")", longestNotificationDays, 2*longestNotificationDays, others)
}

func saveSiteAccount(app core.App, email, password string) error {
	if err := app.Bootstrap(); err != nil {
		return err
	}
	if err := app.RunAllMigrations(); err != nil {
		return err
	}
	account, err := app.FindAuthRecordByEmail(core.CollectionNameSuperusers, email)
	if err != nil {
		superusers, err := app.FindCollectionByNameOrId(core.CollectionNameSuperusers)
		if err != nil {
			return err
		}
		account = core.NewRecord(superusers)
		account.SetEmail(email)
	}
	account.SetPassword(password)
	return app.Save(account)
}

// registerMails writes the account e-mails in the language of the account,
// with links to the pages of the app rather than to PocketBase.
func registerMails(app *pocketbase.PocketBase) {
	app.OnMailerRecordVerificationSend("users").BindFunc(func(e *core.MailerRecordEvent) error {
		writeMail(app, e, "verify")
		return e.Next()
	})
	app.OnMailerRecordPasswordResetSend("users").BindFunc(func(e *core.MailerRecordEvent) error {
		writeMail(app, e, "reset")
		return e.Next()
	})
	app.OnMailerRecordEmailChangeSend("users").BindFunc(func(e *core.MailerRecordEvent) error {
		writeMail(app, e, "confirm-email")
		return e.Next()
	})
}

// registerCodes sends the code an administrator types after the password.
func registerCodes(app *pocketbase.PocketBase) {
	app.OnMailerRecordOTPSend("users").BindFunc(func(e *core.MailerRecordEvent) error {
		code, _ := e.Meta["password"].(string)
		text := codeTexts["en"]
		if e.Record.GetString("language") == "fr" {
			text = codeTexts["fr"]
		}
		e.Message.Subject = text.subject + " · rOOm"
		e.Message.HTML = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;line-height:1.5">` +
			`<p>` + text.intro + `</p>` +
			`<p style="font-size:28px;letter-spacing:4px"><strong>` + code + `</strong></p>` +
			`<p style="color:#6b7280;font-size:13px">` + text.outro + `</p>` +
			`</div>`
		e.Message.Text = text.intro + "\n\n" + code + "\n\n" + text.outro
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

var codeTexts = map[string]mailText{
	"en": {subject: "Your sign-in code", intro: "Type this code to finish signing in to rOOm. It is valid for 10 minutes.", outro: "If you are not signing in, someone knows your password: change it now."},
	"fr": {subject: "Votre code de connexion", intro: "Saisissez ce code pour terminer votre connexion à rOOm. Il est valable 10 minutes.", outro: "Si vous n'êtes pas en train de vous connecter, quelqu'un connaît votre mot de passe : changez-le tout de suite."},
}

type mailText struct{ subject, intro, action, outro string }

var mailTexts = map[string]map[string]mailText{
	"en": {
		"verify":        {"Confirm your e-mail address", "Welcome to rOOm! Confirm your e-mail address to publish and comment.", "Confirm my address", "If you did not create an account, ignore this e-mail."},
		"reset":         {"Reset your password", "Someone asked to reset the password of your rOOm account.", "Choose a new password", "If it was not you, ignore this e-mail: your password does not change."},
		"confirm-email": {"Confirm your new e-mail address", "You asked to change the e-mail address of your rOOm account.", "Confirm the new address", "If it was not you, ignore this e-mail."},
	},
	"fr": {
		"verify":        {"Confirmez votre adresse e-mail", "Bienvenue sur rOOm ! Confirmez votre adresse pour publier et commenter.", "Confirmer mon adresse", "Si vous n'avez pas créé de compte, ignorez ce message."},
		"reset":         {"Réinitialisez votre mot de passe", "Quelqu'un a demandé à réinitialiser le mot de passe de votre compte rOOm.", "Choisir un nouveau mot de passe", "Si ce n'est pas vous, ignorez ce message : votre mot de passe ne change pas."},
		"confirm-email": {"Confirmez votre nouvelle adresse e-mail", "Vous avez demandé à changer l'adresse e-mail de votre compte rOOm.", "Confirmer la nouvelle adresse", "Si ce n'est pas vous, ignorez ce message."},
	},
}

func writeMail(app core.App, e *core.MailerRecordEvent, page string) {
	token, _ := e.Meta["token"].(string)
	if token == "" {
		return
	}
	language := e.Record.GetString("language")
	if language != "fr" {
		language = "en"
	}
	text := mailTexts[language][page]

	base := strings.TrimRight(os.Getenv("ROOM_APP_URL"), "/")
	if base == "" {
		base = strings.TrimRight(app.Settings().Meta.AppURL, "/")
	}
	prefix := ""
	if language == "fr" {
		prefix = "/fr"
	}
	link := base + prefix + "/auth/" + page + "?token=" + token

	e.Message.Subject = text.subject + " · rOOm"
	e.Message.HTML = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;line-height:1.5">` +
		`<p>` + text.intro + `</p>` +
		`<p><a href="` + link + `" style="display:inline-block;padding:10px 16px;background:#111827;color:#fff;border-radius:6px;text-decoration:none">` + text.action + `</a></p>` +
		`<p style="color:#6b7280;font-size:13px">` + text.outro + `</p>` +
		`</div>`
	e.Message.Text = text.intro + "\n\n" + link + "\n\n" + text.outro
}
