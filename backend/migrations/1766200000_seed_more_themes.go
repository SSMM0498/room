package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// Ten more themes, so the catalog covers a wider slice of electronics. Upserts by
// slug (safe to re-run); the order continues after the first twenty.
func init() {
	m.Register(func(app core.App) error {
		themes, err := app.FindCollectionByNameOrId("themes")
		if err != nil {
			return err
		}
		const startOrder = 20
		more := []struct{ slug, en, fr string }{
			{"relays", "Relays & switching", "Relais et commutation"},
			{"rfid-nfc", "RFID & NFC", "RFID et NFC"},
			{"bluetooth", "Bluetooth", "Bluetooth"},
			{"wifi-iot", "Wi-Fi & IoT", "Wi-Fi et IoT"},
			{"gps", "GPS & location", "GPS et localisation"},
			{"data-logging", "Data logging", "Enregistrement de données"},
			{"seven-segment", "7-segment & matrix", "Afficheurs 7 segments et matrices"},
			{"camera", "Camera & vision", "Caméra et vision"},
			{"cnc-3d", "CNC & 3D printing", "CNC et impression 3D"},
			{"wearables", "Wearables", "Objets portables"},
		}
		for i, theme := range more {
			record, err := app.FindFirstRecordByData("themes", "slug", theme.slug)
			if err != nil || record == nil {
				record = core.NewRecord(themes)
				record.Set("slug", theme.slug)
			}
			record.Set("name", theme.en)
			record.Set("name_fr", theme.fr)
			record.Set("order", startOrder+i)
			if err := app.Save(record); err != nil {
				return err
			}
		}
		return nil
	}, func(app core.App) error {
		// Leave the themes in place: removing them would orphan any course that
		// points at them.
		return nil
	})
}
