package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// The themes of the path on electronic components: resistors, then diodes and
// capacitors. Transistors join the relays, which they are used with: that theme
// takes its new name only if nobody has changed the first one.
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
			{"resistors", "Resistors & dividers", "Résistances et ponts diviseurs", 18},
			{"diodes-capacitors", "Diodes & capacitors", "Diodes et condensateurs", 18},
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
		relays, err := app.FindFirstRecordByData("themes", "slug", "relays")
		if err != nil || relays == nil || relays.GetString("name") != "Relays & switching" {
			return nil
		}
		relays.Set("name", "Transistors & relays")
		relays.Set("name_fr", "Transistors et relais")
		return app.Save(relays)
	}, func(app core.App) error {
		// Left in place: removing them would orphan any content that points at them.
		return nil
	})
}
