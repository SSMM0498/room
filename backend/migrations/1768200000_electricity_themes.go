package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// Three themes for the first paths of the school, which had none of their own:
// the first programs, the laws of electricity and the reading of schematics.
// Upserts by slug, so a theme an administrator already made is kept.
//
// Themes are sorted by order, then by name: with the order of "LEDs & displays"
// the first two come before it, and "Schematics" comes just after "Measurement".
func init() {
	m.Register(func(app core.App) error {
		themes, err := app.FindCollectionByNameOrId("themes")
		if err != nil {
			return err
		}
		more := []struct {
			slug, en, fr string
			order        int
		}{
			{"electricity", "Electricity basics", "Lois de l’électricité", 0},
			{"first-programs", "First programs", "Premiers programmes", 0},
			{"schematics", "Schematics & components", "Schémas et composants", 18},
		}
		for _, theme := range more {
			if record, err := app.FindFirstRecordByData("themes", "slug", theme.slug); err == nil && record != nil {
				continue
			}
			record := core.NewRecord(themes)
			record.Set("slug", theme.slug)
			record.Set("name", theme.en)
			record.Set("name_fr", theme.fr)
			record.Set("order", theme.order)
			if err := app.Save(record); err != nil {
				return err
			}
		}
		return nil
	}, func(app core.App) error {
		// Left in place: removing them would orphan any content that points at them.
		return nil
	})
}
