package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// A course has a format on top of its kind: a single course, a cursus (a series),
// or a live session. Existing rows have no value and are read as "single".
func init() {
	m.Register(func(app core.App) error {
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return err
		}
		if courses.Fields.GetByName("type") == nil {
			courses.Fields.Add(&core.SelectField{
				Name:      "type",
				Values:    []string{"single", "cursus", "live"},
				MaxSelect: 1,
			})
			if err := app.Save(courses); err != nil {
				return err
			}
		}
		return nil
	}, func(app core.App) error {
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return err
		}
		if f := courses.Fields.GetByName("type"); f != nil {
			courses.Fields.RemoveByName("type")
			return app.Save(courses)
		}
		return nil
	})
}
