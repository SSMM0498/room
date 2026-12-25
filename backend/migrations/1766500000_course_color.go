package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// The author picks the colour of the card of a course, instead of sending a
// picture. Without a value, the first theme of the course gives the colour.
// The names are those of COURSE_COLORS in frontend/shared/types/school.ts.
func init() {
	m.Register(func(app core.App) error {
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return err
		}
		if courses.Fields.GetByName("color") != nil {
			return nil
		}
		courses.Fields.Add(&core.SelectField{
			Name:      "color",
			Values:    []string{"peach", "yellow", "lime", "mint", "teal", "sky", "violet", "pink", "rose", "slate"},
			MaxSelect: 1,
		})
		return app.Save(courses)
	}, func(app core.App) error {
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return err
		}
		if courses.Fields.GetByName("color") == nil {
			return nil
		}
		courses.Fields.RemoveByName("color")
		return app.Save(courses)
	})
}
