package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// A live may be announced before it takes place: it is then `planned`, and
// `starts` says when. Starting it turns the same row into a live, so that the
// link given beforehand stays the right one.
func init() {
	m.Register(func(app core.App) error {
		lives, err := app.FindCollectionByNameOrId("lives")
		if err != nil {
			return err
		}
		if field, ok := lives.Fields.GetByName("status").(*core.SelectField); ok {
			field.Values = []string{"planned", "live", "ended", "stopped"}
		}
		if lives.Fields.GetByName("starts") == nil {
			lives.Fields.Add(&core.DateField{Name: "starts"})
		}
		return app.Save(lives)
	}, func(app core.App) error {
		lives, err := app.FindCollectionByNameOrId("lives")
		if err != nil {
			return nil
		}
		if _, err := app.DB().NewQuery("DELETE FROM lives WHERE status = 'planned'").Execute(); err != nil {
			return err
		}
		if field, ok := lives.Fields.GetByName("status").(*core.SelectField); ok {
			field.Values = []string{"live", "ended", "stopped"}
		}
		lives.Fields.RemoveByName("starts")
		return app.Save(lives)
	})
}
