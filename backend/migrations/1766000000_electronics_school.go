// Package migrations holds the schema of rOOm, the online electronics school.
//
// The first migration replaces the collections of the former programming
// platform. Their content (programming courses, schools, workspaces) is deleted;
// accounts and followers are kept. Every collection rule is left empty
// (superuser only): the Nuxt server is the only client, and it applies the
// rules of the school (who may read or change what) before each call.
package migrations

import (
	"os"

	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

const maxRecordingBytes = 512 << 20

// Former collections, in an order where no deleted collection is still referenced.
var obsoleteCollections = []string{
	"comment_rates", "comments", "course_rates", "course_items", "course_contents",
	"progress", "workspaces", "courses", "schools", "tags",
}

var contentStatuses = []string{"draft", "review", "public", "unlisted", "archived", "removed"}

func init() {
	m.Register(func(app core.App) error {
		// The former collections reference each other (courses.comments and
		// comments.course): their relation fields go first, then the collections.
		var obsolete []*core.Collection
		for _, name := range obsoleteCollections {
			collection, err := app.FindCollectionByNameOrId(name)
			if err != nil {
				continue // a fresh database never had it
			}
			for _, field := range collection.Fields {
				if field.Type() == core.FieldTypeRelation {
					collection.Fields.RemoveById(field.GetId())
				}
			}
			if err := app.SaveNoValidate(collection); err != nil {
				return err
			}
			obsolete = append(obsolete, collection)
		}
		for _, collection := range obsolete {
			if err := app.Delete(collection); err != nil {
				return err
			}
		}

		users, err := updateUsers(app)
		if err != nil {
			return err
		}

		themes := core.NewBaseCollection("themes")
		themes.Fields.Add(
			&core.TextField{Name: "name", Required: true, Max: 60},
			&core.TextField{Name: "name_fr", Max: 60},
			&core.TextField{Name: "slug", Required: true, Max: 60, Pattern: `^[a-z0-9-]+$`},
			&core.TextField{Name: "description", Max: 500},
			&core.NumberField{Name: "order", OnlyInt: true},
		)
		addAutodates(themes)
		themes.AddIndex("idx_themes_slug", true, "slug", "")
		if err := app.Save(themes); err != nil {
			return err
		}

		courses := core.NewBaseCollection("courses")
		courses.Fields.Add(
			&core.TextField{Name: "title", Required: true, Max: 120},
			&core.TextField{Name: "slug", Required: true, Max: 140, Pattern: `^[a-z0-9-]+$`},
			&core.TextField{Name: "description", Max: 5000},
			&core.RelationField{Name: "author", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
			// course: the official catalog (rOOm courses). tutorial: the Community.
			&core.SelectField{Name: "kind", Required: true, Values: []string{"course", "tutorial"}, MaxSelect: 1},
			&core.SelectField{Name: "access", Values: []string{"free", "premium"}, MaxSelect: 1},
			&core.SelectField{Name: "status", Required: true, Values: contentStatuses, MaxSelect: 1},
			&core.SelectField{Name: "level", Values: []string{"beginner", "intermediate", "advanced"}, MaxSelect: 1},
			&core.RelationField{Name: "themes", CollectionId: themes.Id, MaxSelect: 5},
			&core.SelectField{Name: "board", Values: []string{"uno"}, MaxSelect: 1},
			&core.SelectField{Name: "language", Values: []string{"en", "fr"}, MaxSelect: 1},
			// Milliseconds of the recording.
			&core.NumberField{Name: "duration", OnlyInt: true},
			&core.TextField{Name: "prerequisites", Max: 2000},
			// Parts of the starting montage and of the recording: [{type, label, count}].
			&core.JSONField{Name: "parts", MaxSize: 64 << 10},
			// [{title, at}] and [{id, title, at, kind}], copied from the recording at each upload.
			&core.JSONField{Name: "chapters", MaxSize: 64 << 10},
			&core.JSONField{Name: "checkpoints", MaxSize: 256 << 10},
			&core.BoolField{Name: "featured"},
			// Why the automatic pre-sort or an administrator held or refused it.
			&core.TextField{Name: "moderation_note", Max: 2000},
			&core.FileField{Name: "recording", MaxSelect: 1, MaxSize: maxRecordingBytes, MimeTypes: []string{"application/json"}},
			&core.FileField{Name: "audio", MaxSelect: 1, MaxSize: maxRecordingBytes, MimeTypes: []string{"audio/webm", "audio/ogg", "video/webm", "audio/mp4"}},
			&core.FileField{Name: "thumbnail", MaxSelect: 1, MaxSize: 5 << 20, MimeTypes: []string{"image/png", "image/jpeg", "image/webp"}, Thumbs: []string{"640x360"}},
			&core.DateField{Name: "published_at"},
		)
		addAutodates(courses)
		courses.AddIndex("idx_courses_slug", true, "slug", "")
		courses.AddIndex("idx_courses_status", false, "status, kind", "")
		courses.AddIndex("idx_courses_author", false, "author", "")
		if err := app.Save(courses); err != nil {
			return err
		}

		paths := core.NewBaseCollection("paths")
		paths.Fields.Add(
			&core.TextField{Name: "title", Required: true, Max: 120},
			&core.TextField{Name: "slug", Required: true, Max: 140, Pattern: `^[a-z0-9-]+$`},
			&core.TextField{Name: "description", Max: 5000},
			&core.RelationField{Name: "author", CollectionId: users.Id, MaxSelect: 1},
			&core.SelectField{Name: "access", Values: []string{"free", "premium"}, MaxSelect: 1},
			&core.SelectField{Name: "status", Required: true, Values: []string{"draft", "public", "archived"}, MaxSelect: 1},
			&core.SelectField{Name: "level", Values: []string{"beginner", "intermediate", "advanced"}, MaxSelect: 1},
			&core.RelationField{Name: "themes", CollectionId: themes.Id, MaxSelect: 5},
			// In order. The final project is a course with checkpoints.
			&core.RelationField{Name: "courses", CollectionId: courses.Id, MaxSelect: 50},
			&core.RelationField{Name: "final_project", CollectionId: courses.Id, MaxSelect: 1},
			&core.BoolField{Name: "featured"},
			&core.NumberField{Name: "order", OnlyInt: true},
		)
		addAutodates(paths)
		paths.AddIndex("idx_paths_slug", true, "slug", "")
		if err := app.Save(paths); err != nil {
			return err
		}

		montages := core.NewBaseCollection("montages")
		montages.Fields.Add(
			&core.TextField{Name: "title", Required: true, Max: 120},
			&core.TextField{Name: "description", Max: 5000},
			&core.RelationField{Name: "owner", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
			// The montage document of the workshop (app/types/arduino.ts).
			&core.JSONField{Name: "circuit", Required: true, MaxSize: 2 << 20},
			// draft: in My montages, readable with its link. public: listed in the Community.
			&core.SelectField{Name: "status", Required: true, Values: contentStatuses, MaxSelect: 1},
			&core.RelationField{Name: "themes", CollectionId: themes.Id, MaxSelect: 5},
			&core.BoolField{Name: "featured"},
			&core.TextField{Name: "moderation_note", Max: 2000},
			&core.DateField{Name: "published_at"},
			// A copy always names the author of the original.
			&core.TextField{Name: "copied_from", Max: 30},
			&core.RelationField{Name: "original_author", CollectionId: users.Id, MaxSelect: 1},
		)
		addAutodates(montages)
		montages.AddIndex("idx_montages_owner", false, "owner", "")
		montages.AddIndex("idx_montages_status", false, "status", "")
		if err := app.Save(montages); err != nil {
			return err
		}

		attempts := core.NewBaseCollection("attempts")
		attempts.Fields.Add(
			&core.RelationField{Name: "owner", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
			&core.RelationField{Name: "course", Required: true, CollectionId: courses.Id, CascadeDelete: true, MaxSelect: 1},
			// Millisecond of the course the attempt starts from.
			&core.NumberField{Name: "at", OnlyInt: true},
			&core.JSONField{Name: "montage", Required: true, MaxSize: 2 << 20},
		)
		addAutodates(attempts)
		attempts.AddIndex("idx_attempts_owner_course", false, "owner, course", "")
		if err := app.Save(attempts); err != nil {
			return err
		}

		progress := core.NewBaseCollection("progress")
		progress.Fields.Add(
			&core.RelationField{Name: "user", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
			&core.RelationField{Name: "course", Required: true, CollectionId: courses.Id, CascadeDelete: true, MaxSelect: 1},
			// Where the learner left the course, and the furthest instant reached (ms).
			&core.NumberField{Name: "position", OnlyInt: true},
			&core.NumberField{Name: "furthest", OnlyInt: true},
			// Ids of the checkpoints passed, and of those skipped.
			&core.JSONField{Name: "passed", MaxSize: 64 << 10},
			&core.JSONField{Name: "skipped", MaxSize: 64 << 10},
			&core.BoolField{Name: "completed"},
			&core.DateField{Name: "completed_at"},
		)
		addAutodates(progress)
		progress.AddIndex("idx_progress_user_course", true, "user, course", "")
		if err := app.Save(progress); err != nil {
			return err
		}

		reviews := core.NewBaseCollection("reviews")
		reviews.Fields.Add(
			&core.RelationField{Name: "user", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
			&core.RelationField{Name: "course", Required: true, CollectionId: courses.Id, CascadeDelete: true, MaxSelect: 1},
			&core.BoolField{Name: "useful"},
		)
		addAutodates(reviews)
		reviews.AddIndex("idx_reviews_user_course", true, "user, course", "")
		if err := app.Save(reviews); err != nil {
			return err
		}

		comments := core.NewBaseCollection("comments")
		if err := app.Save(comments); err != nil { // saved first so that replyTo can point to it
			return err
		}
		comments.Fields.Add(
			&core.RelationField{Name: "author", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
			&core.RelationField{Name: "course", Required: true, CollectionId: courses.Id, CascadeDelete: true, MaxSelect: 1},
			&core.RelationField{Name: "replyTo", CollectionId: comments.Id, CascadeDelete: true, MaxSelect: 1},
			&core.TextField{Name: "content", Required: true, Max: 2000},
			&core.BoolField{Name: "removed"},
		)
		addAutodates(comments)
		comments.AddIndex("idx_comments_course", false, "course", "")
		if err := app.Save(comments); err != nil {
			return err
		}

		reports := core.NewBaseCollection("reports")
		reports.Fields.Add(
			&core.RelationField{Name: "reporter", CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
			&core.SelectField{Name: "target_type", Required: true, Values: []string{"course", "montage", "comment", "user"}, MaxSelect: 1},
			&core.TextField{Name: "target_id", Required: true, Max: 30},
			&core.TextField{Name: "reason", Required: true, Max: 1000},
			&core.SelectField{Name: "status", Required: true, Values: []string{"open", "resolved", "dismissed"}, MaxSelect: 1},
			&core.RelationField{Name: "resolved_by", CollectionId: users.Id, MaxSelect: 1},
		)
		addAutodates(reports)
		reports.AddIndex("idx_reports_status", false, "status", "")
		if err := app.Save(reports); err != nil {
			return err
		}

		audit := core.NewBaseCollection("audit_log")
		audit.Fields.Add(
			&core.RelationField{Name: "actor", CollectionId: users.Id, MaxSelect: 1},
			&core.TextField{Name: "action", Required: true, Max: 80},
			&core.TextField{Name: "target_type", Max: 30},
			&core.TextField{Name: "target_id", Max: 30},
			&core.JSONField{Name: "details", MaxSize: 64 << 10},
			&core.AutodateField{Name: "created", OnCreate: true},
		)
		if err := app.Save(audit); err != nil {
			return err
		}

		if err := updateFollowers(app, users); err != nil {
			return err
		}

		if err := seedThemes(app, themes); err != nil {
			return err
		}

		settings := app.Settings()
		settings.Meta.AppName = "rOOm"
		if url := os.Getenv("ROOM_APP_URL"); url != "" {
			settings.Meta.AppURL = url
		} else if settings.Meta.AppURL == "" || settings.Meta.AppURL == "http://localhost:8090" {
			settings.Meta.AppURL = "http://127.0.0.1:5555"
		}
		if settings.Meta.SenderName == "" || settings.Meta.SenderName == "Support" {
			settings.Meta.SenderName = "rOOm"
		}
		return app.Save(settings)
	}, nil)
}

func addAutodates(collection *core.Collection) {
	collection.Fields.Add(
		&core.AutodateField{Name: "created", OnCreate: true},
		&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
	)
}

func updateUsers(app core.App) (*core.Collection, error) {
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		users = core.NewAuthCollection("users")
	}

	users.Fields.Add(
		&core.TextField{Name: "name", Max: 80},
		&core.TextField{Name: "username", Required: true, Min: 3, Max: 30, Pattern: `^[A-Za-z0-9_.-]+$`},
		&core.FileField{Name: "avatar", MaxSelect: 1, MaxSize: 5 << 20, MimeTypes: []string{"image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"}, Thumbs: []string{"100x100"}},
		&core.TextField{Name: "bio", Max: 1000},
		// No role means a learner.
		&core.SelectField{Name: "role", Values: []string{"learner", "admin"}, MaxSelect: 1},
		&core.BoolField{Name: "suspended"},
		&core.SelectField{Name: "language", Values: []string{"en", "fr"}, MaxSelect: 1},
	)
	if !hasIndex(users, "idx_users_username") {
		users.AddIndex("idx_users_username", true, "username COLLATE NOCASE", "username != ''")
	}

	if password, ok := users.Fields.GetByName("password").(*core.PasswordField); ok {
		password.Min = 8
	}

	// A user reads only their own record; everything else goes through the server.
	users.ListRule = nil
	users.ViewRule = types.Pointer("id = @request.auth.id")
	users.CreateRule = nil
	users.UpdateRule = nil
	users.DeleteRule = nil
	users.AuthRule = types.Pointer("suspended = false")
	users.PasswordAuth.Enabled = true
	users.PasswordAuth.IdentityFields = []string{"email", "username"}
	users.OAuth2.MappedFields.Name = "name"
	users.OAuth2.MappedFields.Username = "username"
	users.OAuth2.MappedFields.AvatarURL = "avatar"
	configureOAuth(users)

	if err := app.Save(users); err != nil {
		return nil, err
	}
	return users, nil
}

// configureOAuth enables Google and GitHub sign-in for the providers whose
// client id and secret are in the environment (ROOM_GOOGLE_CLIENT_ID, ...).
func configureOAuth(users *core.Collection) {
	providers := []struct{ name, prefix string }{{"google", "ROOM_GOOGLE"}, {"github", "ROOM_GITHUB"}}
	for _, provider := range providers {
		id, secret := os.Getenv(provider.prefix+"_CLIENT_ID"), os.Getenv(provider.prefix+"_CLIENT_SECRET")
		if id == "" || secret == "" {
			continue
		}
		config := core.OAuth2ProviderConfig{Name: provider.name, ClientId: id, ClientSecret: secret}
		replaced := false
		for i, existing := range users.OAuth2.Providers {
			if existing.Name == provider.name {
				users.OAuth2.Providers[i] = config
				replaced = true
			}
		}
		if !replaced {
			users.OAuth2.Providers = append(users.OAuth2.Providers, config)
		}
		users.OAuth2.Enabled = true
	}
}

func updateFollowers(app core.App, users *core.Collection) error {
	followers, err := app.FindCollectionByNameOrId("followers")
	existing := err == nil
	if !existing {
		followers = core.NewBaseCollection("followers")
	}
	followers.Fields.Add(
		&core.RelationField{Name: "user", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
		&core.RelationField{Name: "following", Required: true, CollectionId: users.Id, CascadeDelete: true, MaxSelect: 1},
	)
	if followers.Fields.GetByName("created") == nil {
		addAutodates(followers)
	}
	followers.ListRule, followers.ViewRule, followers.CreateRule, followers.UpdateRule, followers.DeleteRule = nil, nil, nil, nil, nil
	if !hasIndex(followers, "idx_followers_pair") {
		// Duplicates of the former schema would block the unique index.
		if existing {
			if _, err := app.DB().NewQuery(
				"DELETE FROM followers WHERE rowid NOT IN (SELECT MIN(rowid) FROM followers GROUP BY user, following)",
			).Execute(); err != nil {
				return err
			}
		}
		followers.AddIndex("idx_followers_pair", true, "user, following", "")
	}
	return app.Save(followers)
}

func hasIndex(collection *core.Collection, name string) bool {
	return collection.GetIndex(name) != ""
}

func seedThemes(app core.App, themes *core.Collection) error {
	seed := []struct{ slug, en, fr string }{
		{"led-display", "LEDs and displays", "LED et affichage"},
		{"sensors", "Sensors", "Capteurs"},
		{"motors", "Motors", "Moteurs"},
		{"sound", "Sound", "Son"},
		{"communication", "Communication", "Communication"},
	}
	for i, theme := range seed {
		record := core.NewRecord(themes)
		record.Set("slug", theme.slug)
		record.Set("name", theme.en)
		record.Set("name_fr", theme.fr)
		record.Set("order", i)
		if err := app.Save(record); err != nil {
			return err
		}
	}
	return nil
}
