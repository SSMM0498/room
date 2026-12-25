package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

const (
	defaultURL = "http://127.0.0.1:8090"
)

type adminAuthResponse struct {
	Token  string `json:"token"`
	Record struct {
		ID string `json:"id"`
	} `json:"record"`
}

type apiError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    any    `json:"data"`
}

type listResponse struct {
	Items []map[string]any `json:"items"`
}

func main() {
	baseURL := strings.TrimRight(os.Getenv("POCKETBASE_URL"), "/")
	if baseURL == "" {
		baseURL = defaultURL
	}

	email := os.Getenv("POCKETBASE_ADMIN_EMAIL")
	if email == "" {
		email = "ssmm0498@gmail.com"
	}
	password := os.Getenv("POCKETBASE_ADMIN_PASSWORD")
	if password == "" {
		password = "P@sser7410"
	}

	fmt.Printf("Connecting to %s as admin %s\n", baseURL, email)

	token, err := loginAsAdmin(baseURL, email, password)
	if err != nil {
		fmt.Fprintf(os.Stderr, "admin login failed: %v\n", err)
		os.Exit(1)
	}

	if err := seedMocks(baseURL, token); err != nil {
		fmt.Fprintf(os.Stderr, "mock seeding failed: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("Mock data seeded successfully: 100 courses, 12 tags.")
}

func loginAsAdmin(baseURL, email, password string) (string, error) {
	endpoint := fmt.Sprintf("%s/api/collections/_superusers/auth-with-password", baseURL)

	body, status, err := doJSONRequest(http.MethodPost, endpoint, "", map[string]string{
		"identity": email,
		"password": password,
	})
	if err != nil {
		return "", err
	}
	if status != http.StatusOK {
		return "", fmt.Errorf("superuser auth returned unexpected status %d: %s", status, string(body))
	}

	var auth adminAuthResponse
	if err := json.Unmarshal(body, &auth); err != nil {
		return "", fmt.Errorf("parse auth response: %w", err)
	}
	if auth.Token == "" {
		return "", fmt.Errorf("empty token in superuser auth response")
	}
	return auth.Token, nil
}

func seedMocks(baseURL, token string) error {
	users := []map[string]any{
		{"email": "alice@room.dev", "password": "alice123", "passwordConfirm": "alice123", "name": "Alice Martin", "username": "alice"},
		{"email": "noah@room.dev", "password": "noah1234", "passwordConfirm": "noah1234", "name": "Noah Patel", "username": "noah"},
		{"email": "sofia@room.dev", "password": "sofia123", "passwordConfirm": "sofia123", "name": "Sofia Nguyen", "username": "sofia"},
	}

	userIDs := map[string]string{}
	for _, user := range users {
		id, err := upsertRecord(baseURL, token, "users", "email", user["email"].(string), user)
		if err != nil {
			return err
		}
		userIDs[user["email"].(string)] = id
	}

	tags := []map[string]any{
		{"name": "javascript", "short": "JS"},
		{"name": "vue", "short": "Vue"},
		{"name": "react", "short": "React"},
		{"name": "design", "short": "UX"},
		{"name": "ai", "short": "AI"},
		{"name": "backend", "short": "Back"},
		{"name": "typescript", "short": "TS"},
		{"name": "python", "short": "Py"},
		{"name": "go", "short": "Go"},
		{"name": "databases", "short": "DB"},
		{"name": "devops", "short": "Ops"},
		{"name": "testing", "short": "QA"},
	}

	tagIDs := map[string]string{}
	for _, tag := range tags {
		id, err := upsertRecord(baseURL, token, "tags", "name", tag["name"].(string), tag)
		if err != nil {
			return err
		}
		tagIDs[tag["name"].(string)] = id
	}

	schools := []map[string]any{
		{"name": "Northstar Academy", "description": "Learn product design, engineering, and experimentation through small cohorts and guided projects.", "owner": userIDs["alice@room.dev"], "topics": []string{tagIDs["design"], tagIDs["vue"]}},
		{"name": "Pixel Forge Lab", "description": "Hands-on software engineering studio for frontend craft, AI workflows, and full-stack product delivery.", "owner": userIDs["noah@room.dev"], "topics": []string{tagIDs["ai"], tagIDs["react"], tagIDs["backend"]}},
	}

	schoolIDs := map[string]string{}
	for _, school := range schools {
		id, err := upsertRecord(baseURL, token, "schools", "name", school["name"].(string), school)
		if err != nil {
			return err
		}
		schoolIDs[school["name"].(string)] = id
	}

	courses := []map[string]any{
		{"title": "Build a SaaS Dashboard with Nuxt 4", "slug": "build-a-saas-dashboard-with-nuxt-4", "description": "Ship a polished admin dashboard with typed data models, responsive layouts, and a reusable product workflow.", "author": userIDs["alice@room.dev"], "school": schoolIDs["Northstar Academy"], "tags": []string{tagIDs["javascript"], tagIDs["vue"], tagIDs["design"]}, "status": "public", "type": "single", "duration": 5400, "price": 49.0},
		{"title": "AI for Product Builders", "slug": "ai-for-product-builders", "description": "Use AI tools and practical prompt patterns to prototype faster, analyze feedback, and move from idea to launch.", "author": userIDs["noah@room.dev"], "school": schoolIDs["Pixel Forge Lab"], "tags": []string{tagIDs["ai"], tagIDs["javascript"], tagIDs["react"]}, "status": "public", "type": "cursus", "duration": 7200, "price": 79.0},
		{"title": "Go & PocketBase API Foundations", "slug": "go-and-pocketbase-api-foundations", "description": "Create a secure backend with data modeling, authentication, and CRUD endpoints for a modern learning platform.", "author": userIDs["sofia@room.dev"], "school": schoolIDs["Pixel Forge Lab"], "tags": []string{tagIDs["backend"], tagIDs["javascript"], tagIDs["ai"]}, "status": "student", "type": "single", "duration": 6600, "price": 59.0},
	}

	generatedTopics := []string{"javascript", "vue", "react", "design", "ai", "backend", "typescript", "python", "go", "databases", "devops", "testing"}
	generatedFormats := []string{"Foundations", "Practical Patterns", "Project Workshop", "Advanced Techniques"}
	for courseNumber := 4; courseNumber <= 100; courseNumber++ {
		topic := generatedTopics[(courseNumber-4)%len(generatedTopics)]
		secondTopic := generatedTopics[(courseNumber-3)%len(generatedTopics)]
		thirdTopic := generatedTopics[(courseNumber-2)%len(generatedTopics)]
		format := generatedFormats[(courseNumber-4)%len(generatedFormats)]
		author := userIDs["alice@room.dev"]
		school := schoolIDs["Northstar Academy"]
		if courseNumber%3 == 1 {
			author = userIDs["noah@room.dev"]
			school = schoolIDs["Pixel Forge Lab"]
		} else if courseNumber%3 == 2 {
			author = userIDs["sofia@room.dev"]
			school = schoolIDs["Pixel Forge Lab"]
		}
		title := fmt.Sprintf("%s: %s %02d", strings.Title(topic), format, courseNumber)
		slug := strings.ToLower(strings.ReplaceAll(strings.ReplaceAll(title, ":", ""), " ", "-"))
		courses = append(courses, map[string]any{
			"title":       title,
			"slug":        slug,
			"description": fmt.Sprintf("Build production-ready skills in %s through guided lessons, practical exercises, and a focused project.", topic),
			"author":      author,
			"school":      school,
			"tags":        []string{tagIDs[topic], tagIDs[secondTopic], tagIDs[thirdTopic]},
			"status":      "public",
			"type":        []string{"single", "cursus", "live"}[courseNumber%3],
			"duration":    2400 + courseNumber*90,
			"price":       float64(19 + (courseNumber%8)*10),
		})
	}

	courseIDs := map[string]string{}
	for _, course := range courses {
		id, err := upsertRecord(baseURL, token, "courses", "slug", course["slug"].(string), course)
		if err != nil {
			return err
		}
		courseIDs[course["title"].(string)] = id
	}

	for _, course := range courses {
		if course["type"] != "cursus" {
			continue
		}

		cursusID := courseIDs[course["title"].(string)]
		for childIndex := 1; childIndex <= 3; childIndex++ {
			childTitle := fmt.Sprintf("%s - Module %d", course["title"].(string), childIndex)
			childSlug := fmt.Sprintf("%s-module-%d", course["slug"].(string), childIndex)
			childTags, _ := course["tags"].([]string)
			childPayload := map[string]any{
				"title":       childTitle,
				"slug":        childSlug,
				"description": fmt.Sprintf("Lesson %d of %s: a focused step-by-step module for this cursus.", childIndex, course["title"].(string)),
				"author":      course["author"],
				"school":      course["school"],
				"tags":        childTags,
				"status":      "public",
				"type":        "single",
				"duration":    float64(1400 + childIndex*300),
				"price":       0.0,
			}

			childID, err := upsertRecord(baseURL, token, "courses", "slug", childSlug, childPayload)
			if err != nil {
				return fmt.Errorf("create child course for cursus %q: %w", course["title"].(string), err)
			}

			if err := upsertCourseItem(baseURL, token, cursusID, childID, childIndex-1); err != nil {
				return fmt.Errorf("link child course %q to cursus %q: %w", childTitle, course["title"].(string), err)
			}
		}
	}

	comments := []map[string]any{
		{"content": "This course is exceptionally practical. I followed the dashboard steps and learned a lot.", "author": userIDs["noah@room.dev"], "course": courseIDs["Build a SaaS Dashboard with Nuxt 4"]},
		{"content": "The AI examples were easy to apply in a real product workflow. Great pacing.", "author": userIDs["sofia@room.dev"], "course": courseIDs["AI for Product Builders"]},
		{"content": "I love the focus on secure backend patterns and user flows.", "author": userIDs["alice@room.dev"], "course": courseIDs["Go & PocketBase API Foundations"]},
	}

	for _, comment := range comments {
		if _, err := upsertRecord(baseURL, token, "comments", "content", comment["content"].(string), comment); err != nil {
			return err
		}
	}

	progressEntries := []map[string]any{
		{"user": userIDs["alice@room.dev"], "course": courseIDs["Build a SaaS Dashboard with Nuxt 4"], "current_time": 3240, "completed": false},
		{"user": userIDs["sofia@room.dev"], "course": courseIDs["AI for Product Builders"], "current_time": 7200, "completed": true},
		{"user": userIDs["noah@room.dev"], "course": courseIDs["Go & PocketBase API Foundations"], "current_time": 4200, "completed": false},
	}

	for _, progress := range progressEntries {
		if _, err := upsertRecord(baseURL, token, "progress", "user", progress["user"].(string), progress); err != nil {
			return err
		}
	}

	workspaces := []map[string]any{
		{"name": "dashboard-lab", "owner": userIDs["alice@room.dev"], "language": tagIDs["vue"], "course": courseIDs["Build a SaaS Dashboard with Nuxt 4"], "status": "running"},
		{"name": "ai-product-lab", "owner": userIDs["noah@room.dev"], "language": tagIDs["ai"], "course": courseIDs["AI for Product Builders"], "status": "sleeping"},
		{"name": "backend-playground", "owner": userIDs["sofia@room.dev"], "language": tagIDs["backend"], "course": courseIDs["Go & PocketBase API Foundations"], "status": "running"},
	}

	for _, workspace := range workspaces {
		if _, err := upsertRecord(baseURL, token, "workspaces", "name", workspace["name"].(string), workspace); err != nil {
			return err
		}
	}

	return nil
}

func upsertRecord(baseURL, token, collection, fieldName, fieldValue string, payload map[string]any) (string, error) {
	findURL := fmt.Sprintf("%s/api/collections/%s/records?filter=%s=%s&page=1&perPage=1", baseURL, collection, fieldName, url.QueryEscape("\""+fieldValue+"\""))
	body, status, err := doJSONRequest(http.MethodGet, findURL, token, nil)
	if err != nil {
		return "", err
	}
	if status == http.StatusOK {
		var list listResponse
		if err := json.Unmarshal(body, &list); err != nil {
			return "", fmt.Errorf("parse list response for %s: %w", collection, err)
		}
		if len(list.Items) > 0 {
			if id, ok := list.Items[0]["id"].(string); ok {
				updatePayload := payload
				if collection == "users" {
					// Rows inserted straight into SQLite can hold a plaintext password and
					// a tokenKey too short to pass validation, which blocks every update.
					// Resending both lets PocketBase hash the password and makes the
					// record writable again.
					updatePayload = make(map[string]any, len(payload)+1)
					for key, value := range payload {
						updatePayload[key] = value
					}
					updatePayload["tokenKey"] = randomTokenKey()
				}

				updateURL := fmt.Sprintf("%s/api/collections/%s/records/%s", baseURL, collection, id)
				updateBody, status, err := doJSONRequest(http.MethodPatch, updateURL, token, updatePayload)
				if err != nil {
					return "", err
				}
				if status != http.StatusOK {
					return "", fmt.Errorf("update %s status %d: %s", collection, status, string(updateBody))
				}
				return id, nil
			}
		}
	}

	createURL := fmt.Sprintf("%s/api/collections/%s/records", baseURL, collection)
	body, status, err = doJSONRequest(http.MethodPost, createURL, token, payload)
	if err != nil {
		return "", err
	}
	if status != http.StatusOK && status != http.StatusCreated {
		return "", fmt.Errorf("create %s returned status %d: %s", collection, status, string(body))
	}

	var created map[string]any
	if err := json.Unmarshal(body, &created); err != nil {
		return "", fmt.Errorf("parse create response for %s: %w", collection, err)
	}
	id, ok := created["id"].(string)
	if !ok {
		return "", fmt.Errorf("missing id in %s create response", collection)
	}
	return id, nil
}

const tokenKeyAlphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"

func randomTokenKey() string {
	key := make([]byte, 50)
	for i := range key {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(tokenKeyAlphabet))))
		if err != nil {
			panic(fmt.Sprintf("generate tokenKey: %v", err))
		}
		key[i] = tokenKeyAlphabet[n.Int64()]
	}
	return string(key)
}

func upsertCourseItem(baseURL, token, cursusID, courseID string, order int) error {
	filter := fmt.Sprintf("cursus = \"%s\" && course = \"%s\"", cursusID, courseID)
	findURL := fmt.Sprintf("%s/api/collections/course_items/records?filter=%s&page=1&perPage=1", baseURL, url.QueryEscape(filter))
	body, status, err := doJSONRequest(http.MethodGet, findURL, token, nil)
	if err != nil {
		return err
	}
	if status == http.StatusOK {
		var list listResponse
		if err := json.Unmarshal(body, &list); err != nil {
			return fmt.Errorf("parse course_items response: %w", err)
		}
		if len(list.Items) > 0 {
			if id, ok := list.Items[0]["id"].(string); ok {
				updateURL := fmt.Sprintf("%s/api/collections/course_items/records/%s", baseURL, id)
				_, status, err = doJSONRequest(http.MethodPatch, updateURL, token, map[string]any{"order": order})
				if err != nil {
					return err
				}
				if status != http.StatusOK {
					return fmt.Errorf("update course_items status %d: %s", status, string(body))
				}
				return nil
			}
		}
	}

	payload := map[string]any{
		"cursus": cursusID,
		"course": courseID,
		"order":  order,
	}
	createURL := fmt.Sprintf("%s/api/collections/course_items/records", baseURL)
	respBody, status, err := doJSONRequest(http.MethodPost, createURL, token, payload)
	if err != nil {
		return err
	}
	if status != http.StatusOK && status != http.StatusCreated {
		return fmt.Errorf("create course_items returned status %d: %s", status, string(respBody))
	}
	return nil
}

func doJSONRequest(method, endpoint, token string, payload any) ([]byte, int, error) {
	var body io.Reader
	if payload != nil {
		data, err := json.Marshal(payload)
		if err != nil {
			return nil, 0, err
		}
		body = bytes.NewReader(data)
	}

	req, err := http.NewRequest(method, endpoint, body)
	if err != nil {
		return nil, 0, err
	}
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, 0, err
	}
	return respBody, resp.StatusCode, nil
}
