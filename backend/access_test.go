package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
)

// The Nuxt server checks every right, then reads and writes as superuser.
// PocketBase itself must therefore stay closed: whoever reaches it directly,
// with or without an account, gets nothing but their own account.

func newAccessApp(t *testing.T) (*tests.TestApp, http.Handler) {
	t.Helper()
	// An empty folder: the database is made by the migrations alone.
	app, err := tests.NewTestApp(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(app.Cleanup)
	router, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	handler, err := router.BuildMux()
	if err != nil {
		t.Fatal(err)
	}
	return app, handler
}

func newUser(t *testing.T, app core.App, name string, role string) (*core.Record, string) {
	t.Helper()
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	user := core.NewRecord(users)
	user.SetEmail(name + "@test.dev")
	user.SetPassword("password-of-" + name)
	user.SetVerified(true)
	user.Set("username", name)
	user.Set("role", role)
	if err := app.Save(user); err != nil {
		t.Fatal(err)
	}
	token, err := user.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	return user, token
}

func call(handler http.Handler, method, url, token, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, url, strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	if token != "" {
		request.Header.Set("Authorization", token)
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	return response
}

func TestCollectionsAreClosed(t *testing.T) {
	app, handler := newAccessApp(t)
	alice, learner := newUser(t, app, "alice", "learner")
	_, admin := newUser(t, app, "admin", "admin")
	callers := map[string]string{"visitor": "", "learner": learner, "administrator of the school": admin}

	collections, err := app.FindAllCollections()
	if err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	for _, collection := range collections {
		if collection.System {
			continue
		}
		seen[collection.Name] = true
		base := "/api/collections/" + collection.Name + "/records"
		for caller, token := range callers {
			for _, try := range []struct{ method, url string }{
				{"GET", base},
				{"POST", base},
				{"PATCH", base + "/" + alice.Id},
				{"DELETE", base + "/" + alice.Id},
			} {
				if code := call(handler, try.method, try.url, token, `{"title":"x","role":"admin"}`).Code; code != http.StatusForbidden {
					t.Errorf("%s %s as %s: got %d, want 403", try.method, try.url, caller, code)
				}
			}
			if collection.Name == "users" {
				continue // see TestAccountsAreReadByTheirOwner
			}
			if code := call(handler, "GET", base+"/"+alice.Id, token, "").Code; code != http.StatusForbidden {
				t.Errorf("GET %s/:id as %s: got %d, want 403", base, caller, code)
			}
		}
	}
	for _, name := range []string{"users", "courses", "montages", "attempts", "progress", "orders", "notifications", "audit_log", "reports", "tutor_exchanges"} {
		if !seen[name] {
			t.Errorf("the collection %s was not checked", name)
		}
	}
}

func TestAccountsAreReadByTheirOwner(t *testing.T) {
	app, handler := newAccessApp(t)
	alice, aliceToken := newUser(t, app, "alice", "learner")
	_, bobToken := newUser(t, app, "bob", "learner")
	url := "/api/collections/users/records/" + alice.Id

	own := call(handler, "GET", url, aliceToken, "")
	if own.Code != http.StatusOK {
		t.Fatalf("own account: got %d, want 200", own.Code)
	}
	for _, secret := range []string{"tokenKey", "password"} {
		if strings.Contains(own.Body.String(), `"`+secret+`"`) {
			t.Errorf("the account shows its %s", secret)
		}
	}
	for caller, token := range map[string]string{"visitor": "", "someone else": bobToken} {
		if code := call(handler, "GET", url, token, "").Code; code != http.StatusNotFound {
			t.Errorf("account read by %s: got %d, want 404", caller, code)
		}
	}
}

func TestOldExchangesWithTheTutorAreForgotten(t *testing.T) {
	app, _ := newAccessApp(t)
	alice, _ := newUser(t, app, "alice", "learner")
	collection, err := app.FindCollectionByNameOrId("tutor_exchanges")
	if err != nil {
		t.Fatal(err)
	}
	exchange := core.NewRecord(collection)
	exchange.Load(map[string]any{"user": alice.Id, "thread": "t1", "question": "Pourquoi ?", "level": 1})
	if err := app.Save(exchange); err != nil {
		t.Fatal(err)
	}
	for _, step := range []struct {
		days int
		want int64
	}{{29, 1}, {31, 0}} {
		if err := forgetExchanges(app, time.Now().AddDate(0, 0, step.days)); err != nil {
			t.Fatal(err)
		}
		if count, _ := app.CountRecords("tutor_exchanges"); count != step.want {
			t.Errorf("after %d days: %d left, want %d", step.days, count, step.want)
		}
	}
}

func TestOldNotificationsAreForgotten(t *testing.T) {
	app, _ := newAccessApp(t)
	alice, _ := newUser(t, app, "alice", "learner")
	collection, err := app.FindCollectionByNameOrId("notifications")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	// The last day each type is kept, once read and when it was not.
	for kind, kept := range map[string][2]int{
		"live": {1, 1}, "course": {30, 60}, "follow": {30, 60}, "review": {30, 60}, "new_order": {30, 60}, "error": {30, 60},
		"comment": {90, 180}, "reply": {90, 180},
		"published": {180, 360}, "refused": {180, 360}, "removed": {180, 360}, "order": {180, 360},
	} {
		for i, read := range []bool{true, false} {
			notice := core.NewRecord(collection)
			notice.Load(map[string]any{"user": alice.Id, "type": kind, "read": read})
			if err := app.Save(notice); err != nil {
				t.Fatal(err)
			}
			for _, step := range []struct {
				after time.Duration
				want  bool
			}{{-time.Hour, true}, {time.Hour, false}} {
				if err := forgetNotifications(app, now.AddDate(0, 0, kept[i]).Add(step.after)); err != nil {
					t.Fatal(err)
				}
				_, err := app.FindRecordById("notifications", notice.Id)
				if (err == nil) != step.want {
					t.Errorf("%s (read: %v), %v around day %d: kept %v, want %v", kind, read, step.after, kept[i], err == nil, step.want)
				}
			}
		}
	}
}

func TestSuspendedAccountsCannotSignIn(t *testing.T) {
	app, handler := newAccessApp(t)
	alice, _ := newUser(t, app, "alice", "learner")
	signIn := func() int {
		return call(handler, "POST", "/api/collections/users/auth-with-password", "",
			`{"identity":"alice@test.dev","password":"password-of-alice"}`).Code
	}
	if code := signIn(); code != http.StatusOK {
		t.Fatalf("active account: got %d, want 200", code)
	}
	alice.Set("suspended", true)
	if err := app.Save(alice); err != nil {
		t.Fatal(err)
	}
	if code := signIn(); code == http.StatusOK {
		t.Error("a suspended account signed in")
	}
}
