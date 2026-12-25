package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// The courses an account keeps for later. Like the other collections, it has no
// API rule: only the server of the app reads and writes it.
func init() {
	m.Register(func(app core.App) error {
		if _, err := app.FindCollectionByNameOrId("bookmarks"); err == nil {
			return nil
		}
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return err
		}
		bookmarks := core.NewBaseCollection("bookmarks")
		bookmarks.Fields.Add(
			&core.RelationField{Name: "user", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
			&core.RelationField{Name: "course", Required: true, CollectionId: courses.Id, CascadeDelete: true, MaxSelect: 1},
		)
		addAutodates(bookmarks)
		bookmarks.AddIndex("idx_bookmarks_user_course", true, "user, course", "")
		return app.Save(bookmarks)
	}, func(app core.App) error {
		bookmarks, err := app.FindCollectionByNameOrId("bookmarks")
		if err != nil {
			return nil
		}
		return app.Delete(bookmarks)
	})
}
