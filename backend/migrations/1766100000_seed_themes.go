package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// The catalog shows one shelf per theme, so the school ships with a full set of
// electronics themes from the start. This upserts them by slug: the five seeded
// by the first migration are updated in place, the others created. It is safe to
// re-run.
func init() {
	m.Register(func(app core.App) error {
		themes, err := app.FindCollectionByNameOrId("themes")
		if err != nil {
			return err
		}
		catalogThemes := []struct{ slug, en, fr string }{
			{"led-display", "LEDs & displays", "LED et affichage"},
			{"sensors", "Sensors", "Capteurs"},
			{"motors", "Motors & actuators", "Moteurs et actionneurs"},
			{"sound", "Sound & audio", "Son et audio"},
			{"communication", "Communication", "Communication"},
			{"power", "Power & energy", "Alimentation et énergie"},
			{"buttons-inputs", "Buttons & inputs", "Boutons et entrées"},
			{"lcd-oled", "LCD & OLED screens", "Écrans LCD et OLED"},
			{"robotics", "Robotics", "Robotique"},
			{"home-automation", "Home automation", "Domotique"},
			{"time-clocks", "Time & clocks", "Temps et horloges"},
			{"analog", "Analog signals", "Signal analogique"},
			{"digital-logic", "Digital logic", "Logique numérique"},
			{"wireless", "Wireless & infrared", "Sans fil et infrarouge"},
			{"serial", "Serial link", "Liaison série"},
			{"memory", "Memory & storage", "Mémoire et stockage"},
			{"prototyping", "Prototyping", "Prototypage"},
			{"safety", "Safety & protection", "Sécurité et protection"},
			{"measurement", "Measurement", "Mesure et instrumentation"},
			{"projects", "Full projects", "Projets complets"},
		}
		for i, theme := range catalogThemes {
			record, err := app.FindFirstRecordByData("themes", "slug", theme.slug)
			if err != nil || record == nil {
				record = core.NewRecord(themes)
				record.Set("slug", theme.slug)
			}
			record.Set("name", theme.en)
			record.Set("name_fr", theme.fr)
			record.Set("order", i)
			if err := app.Save(record); err != nil {
				return err
			}
		}
		return nil
	}, func(app core.App) error {
		// The down step leaves the themes in place: removing them would orphan the
		// courses that point at them.
		return nil
	})
}
