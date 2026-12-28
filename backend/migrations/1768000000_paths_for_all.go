package migrations

import (
	"slices"

	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// Any account can make a path. As the courses, a path is official (`course`, and
// those made before, which have no kind) or from the Community (`tutorial`); it
// goes through the pre-sort, and can be reported and removed.
func init() {
	m.Register(func(app core.App) error {
		paths, err := app.FindCollectionByNameOrId("paths")
		if err != nil {
			return err
		}
		if status, ok := paths.Fields.GetByName("status").(*core.SelectField); ok {
			status.Values = contentStatuses
		}
		if paths.Fields.GetByName("kind") == nil {
			paths.Fields.Add(&core.SelectField{Name: "kind", Values: []string{"course", "tutorial"}, MaxSelect: 1})
		}
		if paths.Fields.GetByName("moderation_note") == nil {
			paths.Fields.Add(&core.TextField{Name: "moderation_note", Max: 2000})
		}
		if paths.Fields.GetByName("published_at") == nil {
			paths.Fields.Add(&core.DateField{Name: "published_at"})
		}
		if err := app.Save(paths); err != nil {
			return err
		}
		return editReportTargets(app, func(values []string) []string {
			if slices.Contains(values, "path") {
				return values
			}
			return append(values, "path")
		})
	}, func(app core.App) error {
		if err := editReportTargets(app, func(values []string) []string {
			return slices.DeleteFunc(values, func(value string) bool { return value == "path" })
		}); err != nil {
			return err
		}
		paths, err := app.FindCollectionByNameOrId("paths")
		if err != nil {
			return err
		}
		for _, name := range []string{"kind", "moderation_note", "published_at"} {
			paths.Fields.RemoveByName(name)
		}
		if status, ok := paths.Fields.GetByName("status").(*core.SelectField); ok {
			status.Values = []string{"draft", "public", "archived"}
		}
		return app.Save(paths)
	})
}

func editReportTargets(app core.App, edit func([]string) []string) error {
	reports, err := app.FindCollectionByNameOrId("reports")
	if err != nil {
		return err
	}
	field, ok := reports.Fields.GetByName("target_type").(*core.SelectField)
	if !ok {
		return nil
	}
	field.Values = edit(slices.Clone(field.Values))
	return app.Save(reports)
}
