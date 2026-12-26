package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

// What is asked to the tutor and what it answered. The rows give the number of
// questions of the day and the thread of a conversation; those older than 30
// days are deleted every night (main.go).
func init() {
	m.Register(func(app core.App) error {
		if _, err := app.FindCollectionByNameOrId("tutor_exchanges"); err == nil {
			return nil
		}
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		exchanges := core.NewBaseCollection("tutor_exchanges")
		exchanges.Fields.Add(
			&core.RelationField{Name: "user", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
			// The conversation, named by the browser.
			&core.TextField{Name: "thread", Required: true, Max: 40, Pattern: `^[A-Za-z0-9-]+$`},
			// The question this one asks more help about; empty for a question, which is what is counted.
			&core.TextField{Name: "root", Max: 15},
			&core.TextField{Name: "question", Required: true, Max: 1000},
			&core.TextField{Name: "answer", Max: 10000},
			// 1: a lead, 2: the exact place, 3: the solution.
			&core.NumberField{Name: "level", OnlyInt: true, Min: types.Pointer(1.0), Max: types.Pointer(3.0)},
			&core.SelectField{Name: "place", MaxSelect: 1, Values: []string{"search", "workshop"}},
			&core.SelectField{Name: "useful", MaxSelect: 1, Values: []string{"yes", "no"}},
		)
		addAutodates(exchanges)
		exchanges.AddIndex("idx_tutor_user", false, "user, created", "")
		exchanges.AddIndex("idx_tutor_created", false, "created", "")
		return app.Save(exchanges)
	}, func(app core.App) error {
		exchanges, err := app.FindCollectionByNameOrId("tutor_exchanges")
		if err != nil {
			return nil
		}
		return app.Delete(exchanges)
	})
}
