// Compilation service of the Arduino simulator.
//
// It answers POST /compile with either the compiled program (Intel HEX) or the
// list of errors, by running arduino-cli on a temporary folder that is deleted
// after each request. It keeps no state: no account, no program, no cache.
//
// The sketch is hostile input. The service is meant to run in a container
// without outgoing network, without secrets, as an unprivileged user, on a
// read-only file system (see the Makefile target and k8s.yaml).
package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

const (
	maxCodeBytes = 100 * 1024
	maxBodyBytes = 2 * maxCodeBytes
	sketchName   = "sketch"
)

type compileRequest struct {
	Board string `json:"board"`
	Code  string `json:"code"`
	// Debug asks for a program that can be run line by line (see debug.go).
	Debug bool `json:"debug"`
}

type compileIssue struct {
	Line   int               `json:"line"`
	Column int               `json:"column"`
	Code   string            `json:"code"`
	Raw    string            `json:"raw"`
	Args   map[string]string `json:"args,omitempty"`
}

type sizeInfo struct {
	Used int `json:"used"`
	Max  int `json:"max"`
}

type compileResponse struct {
	OK       bool           `json:"ok"`
	Hex      string         `json:"hex,omitempty"`
	Flash    *sizeInfo      `json:"flash,omitempty"`
	RAM      *sizeInfo      `json:"ram,omitempty"`
	Debug    *debugInfo     `json:"debug,omitempty"`
	Warnings []compileIssue `json:"warnings"`
	Errors   []compileIssue `json:"errors,omitempty"`
}

type server struct {
	cliPath    string
	configFile string
	workDir    string
	timeout    time.Duration
	queueWait  time.Duration
	slots      chan struct{}
	toolchain  string
}

func main() {
	s := &server{
		cliPath:    envOr("ARDUINO_CLI", "arduino-cli"),
		configFile: envOr("ARDUINO_CLI_CONFIG", "/etc/arduino-cli.yaml"),
		workDir:    envOr("WORK_DIR", os.TempDir()),
		timeout:    time.Duration(envInt("COMPILE_TIMEOUT_SECONDS", 10)) * time.Second,
		queueWait:  time.Duration(envInt("QUEUE_WAIT_SECONDS", 20)) * time.Second,
		slots:      make(chan struct{}, envInt("COMPILE_CONCURRENCY", 1)),
		// Everything that can change the binary produced for a given sketch. The
		// application server puts it in its cache key.
		toolchain: strings.Join([]string{
			"arduino-cli@" + envOr("ARDUINO_CLI_VERSION", "dev"),
			"arduino:avr@" + envOr("AVR_CORE_VERSION", "dev"),
			"Servo@" + envOr("SERVO_VERSION", "dev"),
			"room-core@" + envOr("ROOM_CORE_PATCH", "none"),
			"LiquidCrystal_I2C@room-1.0.0",
		}, ";"),
	}

	mux := http.NewServeMux()
	mux.HandleFunc("POST /compile", s.handleCompile)
	mux.HandleFunc("GET /version", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"toolchain": s.toolchain})
	})
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	})

	addr := ":" + envOr("PORT", "8200")
	log.Printf("arduino-compiler listening on %s (%s)", addr, s.toolchain)
	httpServer := &http.Server{
		Addr:              addr,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
	}
	log.Fatal(httpServer.ListenAndServe())
}

func (s *server) handleCompile(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	var req compileRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, failure(compileIssue{Line: 1, Column: 1, Code: "bad-request", Raw: "invalid request body"}))
		return
	}
	if req.Board == "" {
		req.Board = "uno"
	}
	if req.Board != "uno" {
		writeJSON(w, http.StatusOK, failure(compileIssue{Line: 1, Column: 1, Code: "unsupported-board", Raw: "Unsupported board '" + req.Board + "'. Only 'uno' is supported."}))
		return
	}
	if strings.TrimSpace(req.Code) == "" {
		writeJSON(w, http.StatusOK, failure(compileIssue{Line: 1, Column: 1, Code: "empty-sketch", Raw: "The sketch is empty."}))
		return
	}
	if len(req.Code) > maxCodeBytes {
		writeJSON(w, http.StatusOK, failure(compileIssue{Line: 1, Column: 1, Code: "code-too-long", Raw: "The sketch is larger than 100 KB."}))
		return
	}
	if issue := checkSource(req.Code); issue != nil {
		writeJSON(w, http.StatusOK, failure(*issue))
		return
	}

	// One compilation at a time per slot; a request that waits too long is
	// turned away rather than piling up.
	select {
	case s.slots <- struct{}{}:
		defer func() { <-s.slots }()
	case <-time.After(s.queueWait):
		writeJSON(w, http.StatusServiceUnavailable, failure(compileIssue{Line: 1, Column: 1, Code: "busy", Raw: "The compilation service is busy."}))
		return
	case <-r.Context().Done():
		return
	}

	started := time.Now()
	resp, status := s.compile(r.Context(), req.Code, req.Debug)
	log.Printf("compile ok=%t debug=%t bytes=%d ms=%d", resp.OK, req.Debug, len(req.Code), time.Since(started).Milliseconds())
	writeJSON(w, status, resp)
}

// cliOutput is the part of `arduino-cli compile --json` the service reads.
type cliOutput struct {
	CompilerOut   string `json:"compiler_out"`
	CompilerErr   string `json:"compiler_err"`
	Success       bool   `json:"success"`
	BuilderResult struct {
		Sections []struct {
			Name    string `json:"name"`
			Size    int    `json:"size"`
			MaxSize int    `json:"max_size"`
		} `json:"executable_sections_size"`
	} `json:"builder_result"`
	Error string `json:"error"`
}

func (s *server) compile(parent context.Context, code string, debug bool) (compileResponse, int) {
	jobDir, err := os.MkdirTemp(s.workDir, "job-")
	if err != nil {
		return failure(compileIssue{Line: 1, Column: 1, Code: "internal", Raw: "could not create the work folder"}), http.StatusInternalServerError
	}
	defer os.RemoveAll(jobDir)

	sketchDir := filepath.Join(jobDir, sketchName)
	buildDir := filepath.Join(jobDir, "build")
	homeDir := filepath.Join(jobDir, "home")
	for _, dir := range []string{sketchDir, buildDir, homeDir} {
		if err := os.Mkdir(dir, 0o700); err != nil {
			return failure(compileIssue{Line: 1, Column: 1, Code: "internal", Raw: "could not create the work folder"}), http.StatusInternalServerError
		}
	}
	sketchFile := filepath.Join(sketchDir, sketchName+".ino")
	source := code
	if debug {
		source = debugPrefix + code
	}
	if err := os.WriteFile(sketchFile, []byte(source), 0o600); err != nil {
		return failure(compileIssue{Line: 1, Column: 1, Code: "internal", Raw: "could not write the sketch"}), http.StatusInternalServerError
	}

	ctx, cancel := context.WithTimeout(parent, s.timeout)
	defer cancel()

	args := []string{
		"compile",
		"--config-file", s.configFile,
		"--fqbn", "arduino:avr:uno",
		"--build-path", buildDir,
		"--warnings", "default",
		"--jobs", "1",
		"--no-color",
		"--json",
	}
	if debug {
		args = append(args, "--build-property", debugLinkOption)
	}
	cmd := exec.CommandContext(ctx, s.cliPath, append(args, sketchDir)...)
	// Nothing of the service's own environment reaches the toolchain.
	cmd.Env = []string{
		"PATH=/usr/local/bin:/usr/bin:/bin",
		"HOME=" + homeDir,
		"TMPDIR=" + jobDir,
	}
	// The compiler runs as children of arduino-cli: on timeout the whole
	// process group is killed, not only arduino-cli.
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error {
		return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	}
	cmd.WaitDelay = 2 * time.Second

	var stdout, stderr strings.Builder
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	runErr := cmd.Run()

	if ctx.Err() == context.DeadlineExceeded {
		return failure(compileIssue{Line: 1, Column: 1, Code: "compile-timeout", Raw: "Compilation took longer than " + strconv.Itoa(int(s.timeout.Seconds())) + " s."}), http.StatusOK
	}

	var out cliOutput
	parsed := json.Unmarshal([]byte(stdout.String()), &out) == nil

	scrub := func(text string) string {
		text = strings.ReplaceAll(text, sketchFile, sketchName+".ino")
		text = strings.ReplaceAll(text, buildDir+string(os.PathSeparator)+"sketch"+string(os.PathSeparator), "")
		return strings.ReplaceAll(text, jobDir+string(os.PathSeparator), "")
	}

	// The lines of the sketch as it was sent, without the one added for debug.
	diagnose := func(text, severity string) []compileIssue {
		issues := parseDiagnostics(scrub(text), source, severity)
		if debug {
			for i := range issues {
				issues[i].Line = max(1, issues[i].Line-debugShift)
			}
		}
		return issues
	}

	if runErr != nil || !parsed || !out.Success {
		raw := out.CompilerErr
		if out.Error != "" {
			raw += "\n" + out.Error
		}
		if !parsed {
			raw = stdout.String() + "\n" + stderr.String()
		}
		issues := diagnose(raw, "error")
		if len(issues) == 0 {
			// The compiler was killed (out of memory) or failed without a
			// message the service understands.
			var exitErr *exec.ExitError
			if errors.As(runErr, &exitErr) && exitErr.ExitCode() == -1 {
				issues = []compileIssue{{Line: 1, Column: 1, Code: "compile-killed", Raw: "The compiler was stopped: the program needs too much memory to compile."}}
			} else {
				issues = []compileIssue{{Line: 1, Column: 1, Code: "compile-error", Raw: firstLine(scrub(raw))}}
			}
		}
		return compileResponse{OK: false, Errors: issues, Warnings: []compileIssue{}}, http.StatusOK
	}

	hex, err := os.ReadFile(filepath.Join(buildDir, sketchName+".ino.hex"))
	if err != nil {
		return failure(compileIssue{Line: 1, Column: 1, Code: "internal", Raw: "the compiled program is missing"}), http.StatusInternalServerError
	}

	resp := compileResponse{
		OK:       true,
		Hex:      string(hex),
		Flash:    &sizeInfo{Max: 32256},
		RAM:      &sizeInfo{Max: 2048},
		Warnings: diagnose(out.CompilerErr, "warning"),
	}
	for _, section := range out.BuilderResult.Sections {
		switch section.Name {
		case "text":
			resp.Flash = &sizeInfo{Used: section.Size, Max: section.MaxSize}
		case "data":
			resp.RAM = &sizeInfo{Used: section.Size, Max: section.MaxSize}
		}
	}
	if debug {
		info, err := readDebugInfo(filepath.Join(buildDir, sketchName+".ino.elf"), sketchFile)
		if err != nil {
			log.Printf("debug information: %v", err)
			return failure(compileIssue{Line: 1, Column: 1, Code: "internal", Raw: "the debug information could not be read"}), http.StatusInternalServerError
		}
		resp.Debug = info
	}
	return resp, http.StatusOK
}

func failure(issue compileIssue) compileResponse {
	return compileResponse{OK: false, Errors: []compileIssue{issue}, Warnings: []compileIssue{}}
}

func firstLine(text string) string {
	for _, line := range strings.Split(text, "\n") {
		if line = strings.TrimSpace(line); line != "" {
			return line
		}
	}
	return "Compilation failed."
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(payload); err != nil {
		log.Printf("write response: %v", err)
	}
}

func envOr(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func envInt(name string, fallback int) int {
	if value, err := strconv.Atoi(os.Getenv(name)); err == nil && value > 0 {
		return value
	}
	return fallback
}
