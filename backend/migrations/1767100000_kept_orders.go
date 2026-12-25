package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// The orders of the shop stay when their buyer deletes the account: the buyer is
// only emptied. And a course remembers that its voice was replaced since an
// administrator last put it online.
func init() {
	m.Register(func(app core.App) error {
		if err := setOrderBuyer(app, false); err != nil {
			return err
		}
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return err
		}
		if courses.Fields.GetByName("voice_unheard") == nil {
			courses.Fields.Add(&core.BoolField{Name: "voice_unheard"})
		}
		return app.Save(courses)
	}, func(app core.App) error {
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return err
		}
		courses.Fields.RemoveByName("voice_unheard")
		if err := app.Save(courses); err != nil {
			return err
		}
		return setOrderBuyer(app, true)
	})
}

func setOrderBuyer(app core.App, bound bool) error {
	orders, err := app.FindCollectionByNameOrId("orders")
	if err != nil {
		return err
	}
	if buyer, ok := orders.Fields.GetByName("user").(*core.RelationField); ok {
		buyer.Required = bound
		buyer.CascadeDelete = bound
	}
	return app.Save(orders)
}
