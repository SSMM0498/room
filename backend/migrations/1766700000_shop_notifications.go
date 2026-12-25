package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

// The shop (kits and components, and their orders) and the notifications of the
// accounts. Like the other collections, they have no API rule: only the server of
// the app reads and writes them.
func init() {
	m.Register(func(app core.App) error {
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		themes, err := app.FindCollectionByNameOrId("themes")
		if err != nil {
			return err
		}

		if _, err := app.FindCollectionByNameOrId("products"); err != nil {
			products := core.NewBaseCollection("products")
			products.Fields.Add(
				&core.TextField{Name: "slug", Required: true, Max: 100, Pattern: `^[a-z0-9]+(?:-[a-z0-9]+)*$`},
				&core.TextField{Name: "name", Required: true, Max: 120},
				&core.TextField{Name: "name_fr", Max: 120},
				&core.TextField{Name: "description", Max: 5000},
				&core.TextField{Name: "description_fr", Max: 5000},
				&core.SelectField{Name: "category", Required: true, MaxSelect: 1, Values: []string{"kit", "component"}},
				// The part of the workshop it is (frontend/app/types/arduino.ts), which also gives its picture.
				&core.TextField{Name: "part", Max: 60},
				&core.TextField{Name: "color", Max: 20},
				// In cents. The stock never goes below zero: an order that would do so is refused.
				&core.NumberField{Name: "price", OnlyInt: true, Min: types.Pointer(0.0)},
				&core.NumberField{Name: "stock", OnlyInt: true, Min: types.Pointer(0.0)},
				// What a kit holds: [{"slug": "led", "count": 5}].
				&core.JSONField{Name: "contents", MaxSize: 20000},
				&core.RelationField{Name: "themes", CollectionId: themes.Id, MaxSelect: 5},
				&core.SelectField{Name: "status", Required: true, MaxSelect: 1, Values: []string{"draft", "public", "archived"}},
				&core.NumberField{Name: "order", OnlyInt: true},
			)
			addAutodates(products)
			products.AddIndex("idx_products_slug", true, "slug", "")
			if err := app.Save(products); err != nil {
				return err
			}
		}

		if _, err := app.FindCollectionByNameOrId("orders"); err != nil {
			orders := core.NewBaseCollection("orders")
			orders.Fields.Add(
				&core.TextField{Name: "number", Required: true, Max: 20},
				&core.RelationField{Name: "user", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
				// The lines as they were when ordered: [{product, slug, name, name_fr, price, count}].
				&core.JSONField{Name: "lines", Required: true, MaxSize: 50000},
				&core.NumberField{Name: "total", OnlyInt: true, Min: types.Pointer(0.0)},
				&core.TextField{Name: "currency", Required: true, Max: 3},
				&core.SelectField{Name: "status", Required: true, MaxSelect: 1, Values: []string{"received", "confirmed", "shipped", "delivered", "cancelled"}},
				// {name, phone, address, postal, city, country, note}
				&core.JSONField{Name: "delivery", Required: true, MaxSize: 10000},
			)
			addAutodates(orders)
			orders.AddIndex("idx_orders_number", true, "number", "")
			orders.AddIndex("idx_orders_user", false, "user", "")
			if err := app.Save(orders); err != nil {
				return err
			}
		}

		if _, err := app.FindCollectionByNameOrId("notifications"); err != nil {
			notifications := core.NewBaseCollection("notifications")
			notifications.Fields.Add(
				&core.RelationField{Name: "user", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
				&core.RelationField{Name: "actor", CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
				&core.TextField{Name: "type", Required: true, Max: 40},
				&core.TextField{Name: "title", Max: 200},
				&core.TextField{Name: "detail", Max: 200},
				&core.TextField{Name: "link", Max: 300},
				&core.BoolField{Name: "read"},
			)
			addAutodates(notifications)
			notifications.AddIndex("idx_notifications_user", false, "user, read, created", "")
			if err := app.Save(notifications); err != nil {
				return err
			}
		}
		return nil
	}, func(app core.App) error {
		for _, name := range []string{"notifications", "orders", "products"} {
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
