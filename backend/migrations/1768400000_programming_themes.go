package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// The themes of the path on programming with method: how a program is laid out,
// what must happen on time, finding one's mistakes, and games.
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
			{"code-structure", "Structuring code", "Structurer son code", 18},
			{"timing", "Timing & interrupts", "Temps et interruptions", 18},
			{"debugging", "Debugging", "Déboguer", 18},
			{"games", "Games & interaction", "Jeux et interactions", 18},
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
