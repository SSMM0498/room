package migrations

import (
	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

// What the files of a course weigh, in bytes: the site counts them against the
// space of their author's account.
func init() {
	m.Register(func(app core.App) error {
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return err
		}
		for _, name := range []string{"recording_size", "audio_size"} {
			if courses.Fields.GetByName(name) == nil {
				courses.Fields.Add(&core.NumberField{Name: name, OnlyInt: true, Min: types.Pointer(0.0)})
			}
		}
		if err := app.Save(courses); err != nil {
			return err
		}
		return measureCourses(app)
	}, func(app core.App) error {
		courses, err := app.FindCollectionByNameOrId("courses")
		if err != nil {
			return nil
		}
		courses.Fields.RemoveByName("recording_size")
		courses.Fields.RemoveByName("audio_size")
		return app.Save(courses)
	})
}

// measureCourses fills the sizes of the courses that already have files.
func measureCourses(app core.App) error {
	records, err := app.FindAllRecords("courses")
	if err != nil {
		return err
	}
	files, err := app.NewFilesystem()
	if err != nil {
		return err
	}
	defer files.Close()
	for _, record := range records {
		sizes := map[string]any{}
		for _, field := range []string{"recording", "audio"} {
			name := record.GetString(field)
			if name == "" {
				continue
			}
			// A file that is missing takes no space.
			if attributes, err := files.Attributes(record.BaseFilesPath() + "/" + name); err == nil {
				sizes[field+"_size"] = attributes.Size
			}
		}
		if len(sizes) == 0 {
			continue
		}
		// Written directly: the date of the last change stays that of its author.
		if _, err := app.DB().Update("courses", sizes, dbx.HashExp{"id": record.Id}).Execute(); err != nil {
			return err
		}
	}
	return nil
}
