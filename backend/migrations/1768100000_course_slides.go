package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// What the pre-sort must know of the slides of a course: their texts, and which
// of them hold images, with those an administrator has already looked at.
func init() {
	m.Register(func(app core.App) error {
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return err
		}
		if courses.Fields.GetByName("slides") != nil {
			return nil
		}
		courses.Fields.Add(&core.JSONField{Name: "slides", MaxSize: 1 << 18})
		return app.Save(courses)
	}, func(app core.App) error {
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return err
		}
		courses.Fields.RemoveByName("slides")
		return app.Save(courses)
	})
}
