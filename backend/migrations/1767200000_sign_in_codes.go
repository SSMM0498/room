package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// One-time codes sent by e-mail: the site asks administrators for one after their
// password (frontend/server/api/auth/login.post.ts).
func init() {
	m.Register(func(app core.App) error {
		return setSignInCodes(app, true)
	}, func(app core.App) error {
		return setSignInCodes(app, false)
	})
}

func setSignInCodes(app core.App, enabled bool) error {
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return err
	}
	users.OTP.Enabled = enabled
	users.OTP.Duration = 600
	users.OTP.Length = 8
	return app.Save(users)
}
