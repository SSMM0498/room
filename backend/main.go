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
