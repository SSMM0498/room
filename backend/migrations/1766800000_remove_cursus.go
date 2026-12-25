package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// The cursus format is dropped: a series of courses is a path. The courses that
// had this format become single courses.
func init() {
	m.Register(func(app core.App) error {
		if _, err := app.DB().NewQuery("UPDATE courses SET type = 'single' WHERE type = 'cursus'").Execute(); err != nil {
			return err
		}
		return setCourseTypes(app, []string{"single", "live"})
	}, func(app core.App) error {
		return setCourseTypes(app, []string{"single", "cursus", "live"})
	})
}

func setCourseTypes(app core.App, values []string) error {
	courses, err := app.FindCollectionByNameOrId("courses")
	if err != nil {
		return err
	}
	if field, ok := courses.Fields.GetByName("type").(*core.SelectField); ok {
		field.Values = values
		return app.Save(courses)
	}
	return nil
}
