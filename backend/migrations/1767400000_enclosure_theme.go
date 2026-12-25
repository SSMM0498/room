package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// The theme of the 3D workshop's most common subject: the boxes and brackets a
// circuit goes into. "CNC & 3D printing" already exists for the rest.
func init() {
	m.Register(func(app core.App) error {
		themes, err := app.FindCollectionByNameOrId("themes")
		if err != nil {
			return err
		}
		record, err := app.FindFirstRecordByData("themes", "slug", "enclosures")
		if err != nil || record == nil {
			record = core.NewRecord(themes)
			record.Set("slug", "enclosures")
		}
		record.Set("name", "Enclosures & brackets")
		record.Set("name_fr", "Boîtiers et supports")
		record.Set("order", 30)
		return app.Save(record)
	}, func(app core.App) error {
		// Left in place: removing it would orphan any content that points at it.
		return nil
	})
}
