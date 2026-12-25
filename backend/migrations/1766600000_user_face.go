package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// The avatar of an account is a face it composes ({color, eyes, mouth}, see
// frontend/shared/utils/face.ts), no longer a picture: the pictures of Google and
// GitHub are not copied any more. The "avatar" field stays, unused, so that nothing
// already sent is lost.
func init() {
	m.Register(func(app core.App) error {
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		if users.Fields.GetByName("face") == nil {
			users.Fields.Add(&core.JSONField{Name: "face", MaxSize: 200})
		}
		users.OAuth2.MappedFields.AvatarURL = ""
		return app.Save(users)
	}, func(app core.App) error {
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		if users.Fields.GetByName("face") != nil {
			users.Fields.RemoveByName("face")
		}
		users.OAuth2.MappedFields.AvatarURL = "avatar"
		return app.Save(users)
	})
}
