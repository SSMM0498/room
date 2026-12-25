// Command seed fills a local PocketBase with sample accounts, courses, comments
// and progress. It can be run again: it updates what it created.
//
// `seed products` only adds the sample products of the shop.
//
// The administrator comes from the environment (`make seed-backend` reads
// frontend/.env); it is never written here.
package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

const defaultURL = "http://127.0.0.1:8090"

// The sample accounts have public passwords: they must only exist locally.
var sampleUsers = []record{
	{"username": "alice", "name": "Alice Martin", "email": "alice@room.dev", "password": "alice123"},
	{"username": "noah", "name": "Noah Patel", "email": "noah@room.dev", "password": "noah1234"},
	{"username": "sofia", "name": "Sofia Nguyen", "email": "sofia@room.dev", "password": "sofia123"},
}

type sampleCourse struct {
	slug, title, description string
	author, theme            string
	kind, format, access     string
	level                    string
	minutes                  int
	featured                 bool
	published                string
}

var sampleCourses = []sampleCourse{
	{"blink-an-led", "Blink an LED", "The classic first step: make an LED turn on and off on pin 13, and learn the setup/loop rhythm of every sketch.", "alice", "led-display", "course", "single", "free", "beginner", 5, true, "2026-12-20"},
	{"fade-an-rgb-led", "Fade an RGB LED", "Mix red, green and blue with analogWrite to cross-fade a common-cathode RGB LED through the whole colour wheel.", "alice", "led-display", "course", "single", "free", "beginner", 7, false, "2026-12-18"},
	{"play-tones-on-a-buzzer", "Play tones on a buzzer", "Turn a passive buzzer into a tiny instrument: play notes, a scale, and a short melody with tone().", "alice", "sound", "tutorial", "live", "free", "beginner", 4, false, "2026-12-12"},
	{"read-a-temperature-sensor", "Read a temperature sensor", "Wire a TMP36 to an analog pin, convert the reading to degrees, and print it to the serial monitor.", "noah", "sensors", "course", "single", "free", "intermediate", 10, true, "2026-12-19"},
	{"measure-distance-hc-sr04", "Measure distance with HC-SR04", "Fire an ultrasonic ping, time the echo, and turn microseconds into centimetres for a working range finder.", "noah", "sensors", "course", "single", "premium", "intermediate", 9, false, "2026-12-15"},
	{"hello-world-i2c-lcd", "Hello world on an I2C LCD", "Hook up a 16x2 LCD over just two wires and print your first characters with the LiquidCrystal_I2C library.", "noah", "lcd-oled", "course", "single", "free", "beginner", 5, true, "2026-12-16"},
	{"drive-a-servo-motor", "Drive a servo motor", "Sweep a hobby servo from 0 to 180 degrees with the Servo library and a single control pin.", "sofia", "motors", "course", "single", "free", "beginner", 6, false, "2026-12-17"},
	{"spin-dc-motor-l293d", "Spin a DC motor with an L293D", "Use an H-bridge to run a DC motor both ways and control its speed with PWM, safely isolated from the board.", "sofia", "motors", "tutorial", "live", "premium", "advanced", 8, false, "2026-12-10"},
	{"robot-car-obstacle-avoidance", "Robot car obstacle avoidance", "Combine motors and an ultrasonic sensor to build a little car that drives forward and steers around walls.", "sofia", "robotics", "course", "single", "premium", "advanced", 15, true, "2026-12-21"},
}

var sampleComments = []struct{ author, course, content string }{
	{"noah", "blink-an-led", "Very clear. My first LED blinked in five minutes."},
	{"sofia", "read-a-temperature-sensor", "The part about converting the voltage to degrees finally made sense to me."},
	{"alice", "robot-car-obstacle-avoidance", "Great project to put the motors and the sensor together."},
}

var sampleProgress = []struct {
	user, course string
	percent      int
}{
	{"alice", "read-a-temperature-sensor", 60},
	{"noah", "drive-a-servo-motor", 35},
	{"sofia", "blink-an-led", 100},
}

type record map[string]any

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "seed:", err)
		os.Exit(1)
	}
}

func run() error {
	base := strings.TrimRight(os.Getenv("POCKETBASE_URL"), "/")
	if base == "" {
		base = defaultURL
	}
	if !isLocal(base) {
		return fmt.Errorf("%s is not on this computer: the sample accounts have public passwords, so they are only created locally", base)
	}
	email, password := os.Getenv("POCKETBASE_ADMIN_EMAIL"), os.Getenv("POCKETBASE_ADMIN_PASSWORD")
	if email == "" || password == "" {
		return errors.New("set POCKETBASE_ADMIN_EMAIL and POCKETBASE_ADMIN_PASSWORD (`make seed-backend` reads them from frontend/.env)")
	}

	pb := &client{base: base, http: &http.Client{Timeout: 30 * time.Second}}
	if err := pb.login(email, password); err != nil {
		return err
	}

	if err := seedProducts(pb); err != nil {
		return err
	}
	if len(os.Args) > 1 && os.Args[1] == "products" {
		return nil
	}

	users := map[string]string{}
	for _, user := range sampleUsers {
		payload := record{"passwordConfirm": user["password"], "tokenKey": rand.Text() + rand.Text()}
		for key, value := range user {
			payload[key] = value
		}
		id, err := pb.upsert("users", record{"email": user["email"]}, payload)
		if err != nil {
			return err
		}
		users[user["username"].(string)] = id
	}

	// The themes come from the migrations.
	themes := map[string]string{}
	courses := map[string]string{}
	durations := map[string]int{}
	for _, course := range sampleCourses {
		if themes[course.theme] == "" {
			id, err := pb.find("themes", record{"slug": course.theme})
			if err != nil {
				return err
			}
			if id == "" {
				return fmt.Errorf("theme %q not found: start the backend once so that its migrations run", course.theme)
			}
			themes[course.theme] = id
		}
		durations[course.slug] = course.minutes * 60_000
		id, err := pb.upsert("courses", record{"slug": course.slug}, record{
			"title":        course.title,
			"slug":         course.slug,
			"description":  course.description,
			"author":       users[course.author],
			"themes":       []string{themes[course.theme]},
			"kind":         course.kind,
			"type":         course.format,
			"access":       course.access,
			"level":        course.level,
			"status":       "public",
			"board":        "uno",
			"language":     "en",
			"duration":     durations[course.slug],
			"featured":     course.featured,
			"published_at": course.published + " 10:00:00.000Z",
		})
		if err != nil {
			return err
		}
		courses[course.slug] = id
	}

	for _, comment := range sampleComments {
		key := record{"author": users[comment.author], "course": courses[comment.course], "content": comment.content}
		if _, err := pb.upsert("comments", key, key); err != nil {
			return err
		}
	}

	for _, progress := range sampleProgress {
		key := record{"user": users[progress.user], "course": courses[progress.course]}
		position := durations[progress.course] * progress.percent / 100
		payload := record{"user": key["user"], "course": key["course"], "position": position, "furthest": position, "completed": progress.percent == 100}
		if progress.percent == 100 {
			payload["completed_at"] = "2026-12-22 10:00:00.000Z"
		}
		if _, err := pb.upsert("progress", key, payload); err != nil {
			return err
		}
	}
	fmt.Printf("Sample data ready: %d accounts, %d courses.\n", len(sampleUsers), len(sampleCourses))
	return nil
}

func isLocal(base string) bool {
	parsed, err := url.Parse(base)
	if err != nil {
		return false
	}
	switch parsed.Hostname() {
	case "localhost", "127.0.0.1", "::1":
		return true
	}
	return false
}

type client struct {
	base, token string
	http        *http.Client
}

func (c *client) login(email, password string) error {
	var auth struct {
		Token string `json:"token"`
	}
	err := c.call(http.MethodPost, "_superusers/auth-with-password", record{"identity": email, "password": password}, &auth)
	if err != nil {
		return fmt.Errorf("administrator sign-in: %w", err)
	}
	c.token = auth.Token
	return nil
}

// find returns the id of the record whose fields equal those of key, or "".
func (c *client) find(collection string, key record) (string, error) {
	var conditions []string
	for field, value := range key {
		quoted, err := json.Marshal(value)
		if err != nil {
			return "", err
		}
		conditions = append(conditions, field+"="+string(quoted))
	}
	var list struct {
		Items []struct {
			ID string `json:"id"`
		} `json:"items"`
	}
	query := url.Values{"perPage": {"1"}, "filter": {strings.Join(conditions, " && ")}}
	if err := c.call(http.MethodGet, collection+"/records?"+query.Encode(), nil, &list); err != nil {
		return "", err
	}
	if len(list.Items) == 0 {
		return "", nil
	}
	return list.Items[0].ID, nil
}

// upsert updates the record found with key, or creates it.
func (c *client) upsert(collection string, key, payload record) (string, error) {
	id, err := c.find(collection, key)
	if err != nil {
		return "", err
	}
	if id != "" {
		return id, c.call(http.MethodPatch, collection+"/records/"+id, payload, nil)
	}
	var created struct {
		ID string `json:"id"`
	}
	err = c.call(http.MethodPost, collection+"/records", payload, &created)
	return created.ID, err
}

func (c *client) call(method, path string, payload, result any) error {
	var body io.Reader
	if payload != nil {
		data, err := json.Marshal(payload)
		if err != nil {
			return err
		}
		body = bytes.NewReader(data)
	}
	req, err := http.NewRequest(method, c.base+"/api/collections/"+path, body)
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if c.token != "" {
		req.Header.Set("Authorization", c.token)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return err
	}
	if resp.StatusCode >= 300 {
		name, _, _ := strings.Cut(path, "?")
		return fmt.Errorf("%s %s: status %d: %s", method, name, resp.StatusCode, data)
	}
	if result == nil {
		return nil
	}
	return json.Unmarshal(data, result)
}
