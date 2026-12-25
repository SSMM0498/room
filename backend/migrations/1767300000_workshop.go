package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// Which workshop a montage, a course or a live belongs to: the Arduino one, or
// the 3D one ("design"). The rows made before have no value and are read as
// "arduino".
func init() {
	names := []string{"montages", "courses", "lives"}
	m.Register(func(app core.App) error {
		for _, name := range names {
			collection, err := app.FindCollectionByNameOrId(name)
			if err != nil {
				return err
			}
			if collection.Fields.GetByName("workshop") != nil {
				continue
			}
			collection.Fields.Add(&core.SelectField{
				Name:      "workshop",
				Values:    []string{"arduino", "design"},
				MaxSelect: 1,
			})
			if err := app.Save(collection); err != nil {
				return err
			}
		}
		return nil
	}, func(app core.App) error {
		for _, name := range names {
			collection, err := app.FindCollectionByNameOrId(name)
			if err != nil {
				continue
			}
			if collection.Fields.GetByName("workshop") != nil {
				collection.Fields.RemoveByName("workshop")
				if err := app.Save(collection); err != nil {
					return err
				}
			}
		}
		return nil
	})
}
