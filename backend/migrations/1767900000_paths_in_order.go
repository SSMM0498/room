package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// A path can be followed step by step: each of its courses opens once the one
// before is completed.
func init() {
	m.Register(func(app core.App) error {
		paths, err := app.FindCollectionByNameOrId("paths")
		if err != nil {
			return err
		}
		if paths.Fields.GetByName("in_order") != nil {
			return nil
		}
		paths.Fields.Add(&core.BoolField{Name: "in_order"})
		return app.Save(paths)
	}, func(app core.App) error {
		paths, err := app.FindCollectionByNameOrId("paths")
		if err != nil {
			return err
		}
		paths.Fields.RemoveByName("in_order")
		return app.Save(paths)
	})
}
