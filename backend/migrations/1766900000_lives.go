package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

// The live sessions. What happens during one stays in the memory of the server
// of the app: only its existence is kept here, for the reports and the log. Like
// the other collections, it has no API rule.
func init() {
	m.Register(func(app core.App) error {
		if _, err := app.FindCollectionByNameOrId("lives"); err == nil {
			return nil
		}
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		lives := core.NewBaseCollection("lives")
		lives.Fields.Add(
			&core.RelationField{Name: "author", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
			&core.TextField{Name: "title", Required: true, Max: 120},
			&core.SelectField{Name: "status", Required: true, MaxSelect: 1, Values: []string{"live", "ended", "stopped"}},
			&core.DateField{Name: "ended"},
			// The most people present at once.
			&core.NumberField{Name: "peak", OnlyInt: true, Min: types.Pointer(0.0)},
		)
		addAutodates(lives)
		lives.AddIndex("idx_lives_author", false, "author, status", "")
		if err := app.Save(lives); err != nil {
			return err
		}
		return setReportTargets(app, []string{"course", "montage", "comment", "user", "live"})
	}, func(app core.App) error {
		if err := setReportTargets(app, []string{"course", "montage", "comment", "user"}); err != nil {
			return err
		}
		lives, err := app.FindCollectionByNameOrId("lives")
		if err != nil {
			return nil
		}
		return app.Delete(lives)
	})
}

func setReportTargets(app core.App, values []string) error {
	reports, err := app.FindCollectionByNameOrId("reports")
	if err != nil {
		return err
	}
	if field, ok := reports.Fields.GetByName("target_type").(*core.SelectField); ok {
		field.Values = values
		return app.Save(reports)
	}
	return nil
}
