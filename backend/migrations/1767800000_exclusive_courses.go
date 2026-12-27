package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// A course can belong to one path only: it is then shown in this path and
// nowhere else in the catalog. Deleting the path empties the field, and the
// course comes back to the catalog.
func init() {
	m.Register(func(app core.App) error {
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return err
		}
		if courses.Fields.GetByName("only_in") != nil {
			return nil
		}
		paths, err := app.FindCollectionByNameOrId("paths")
		if err != nil {
			return err
		}
		courses.Fields.Add(&core.RelationField{Name: "only_in", CollectionId: paths.Id, MaxSelect: 1})
		return app.Save(courses)
	}, func(app core.App) error {
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return err
		}
		courses.Fields.RemoveByName("only_in")
		return app.Save(courses)
	})
}
