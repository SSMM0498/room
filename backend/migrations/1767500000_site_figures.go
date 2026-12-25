package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

// The audience of the site and the errors its visitors and its server meet. Only
// totals and texts: nothing here says who visited a page or met an error.
func init() {
	m.Register(func(app core.App) error {
		if _, err := app.FindCollectionByNameOrId("visits"); err != nil {
			visits := core.NewBaseCollection("visits")
			visits.Fields.Add(
				// The day, in UTC: 2026-12-25.
				&core.TextField{Name: "day", Required: true, Max: 10, Pattern: `^\d{4}-\d{2}-\d{2}$`},
				// `site`: the whole site, with an empty name; `page`: an address; `from`: the site a visitor came from.
				&core.SelectField{Name: "kind", Required: true, MaxSelect: 1, Values: []string{"site", "page", "from"}},
				&core.TextField{Name: "name", Max: 200},
				&core.NumberField{Name: "views", OnlyInt: true, Min: types.Pointer(0.0)},
				&core.NumberField{Name: "visitors", OnlyInt: true, Min: types.Pointer(0.0)},
			)
			visits.AddIndex("idx_visits_day", true, "day, kind, name", "")
			if err := app.Save(visits); err != nil {
				return err
			}
		}
		if _, err := app.FindCollectionByNameOrId("errors"); err != nil {
			problems := core.NewBaseCollection("errors")
			problems.Fields.Add(
				// What makes two errors the same one: where they come from and their text.
				&core.TextField{Name: "fingerprint", Required: true, Max: 64},
				// `browser`, `server` (the API) or `pages` (the pages rendered on Vercel).
				&core.SelectField{Name: "source", Required: true, MaxSelect: 1, Values: []string{"browser", "server", "pages"}},
				&core.TextField{Name: "message", Required: true, Max: 500},
				&core.TextField{Name: "stack", Max: 4000},
				// The last page or route where it happened, and the browser.
				&core.TextField{Name: "place", Max: 200},
				&core.TextField{Name: "browser", Max: 60},
				&core.NumberField{Name: "count", OnlyInt: true, Min: types.Pointer(0.0)},
				&core.DateField{Name: "last_seen"},
				&core.BoolField{Name: "resolved"},
			)
			addAutodates(problems)
			problems.AddIndex("idx_errors_fingerprint", true, "fingerprint", "")
			problems.AddIndex("idx_errors_open", false, "resolved, last_seen", "")
			if err := app.Save(problems); err != nil {
				return err
			}
		}
		return nil
	}, func(app core.App) error {
		for _, name := range []string{"errors", "visits"} {
			collection, err := app.FindCollectionByNameOrId(name)
			if err != nil {
				continue
			}
			if err := app.Delete(collection); err != nil {
				return err
			}
		}
		return nil
	})
}
