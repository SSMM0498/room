package main

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// A stand-in for arduino-cli, to test what the service does around it.
func fakeCLI(t *testing.T, script string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "arduino-cli")
	if err := os.WriteFile(path, []byte("#!/bin/sh\n"+script+"\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	return path
}

func testServer(t *testing.T, cli string, timeout time.Duration) *server {
	t.Helper()
	return &server{
		cliPath:   cli,
		workDir:   t.TempDir(),
		timeout:   timeout,
		queueWait: time.Second,
		slots:     make(chan struct{}, 1),
	}
}

func TestCompileTimeoutKillsTheToolchainAndCleansUp(t *testing.T) {
	// arduino-cli starts the compiler as a child: both must die.
	marker := filepath.Join(t.TempDir(), "survived")
	s := testServer(t, fakeCLI(t, "(sleep 3; touch "+marker+") &\nsleep 30"), time.Second)

	started := time.Now()
	resp, status := s.compile(context.Background(), "void setup() {}\nvoid loop() {}\n", false)
	elapsed := time.Since(started)

	if status != 200 || resp.OK || len(resp.Errors) != 1 || resp.Errors[0].Code != "compile-timeout" {
		t.Fatalf("want a compile-timeout error, got status %d %+v", status, resp)
	}
	if elapsed > 4*time.Second {
		t.Fatalf("the request took %s, the timeout is 1s", elapsed)
	}
	if left, _ := os.ReadDir(s.workDir); len(left) != 0 {
		t.Fatalf("the work folder was not deleted: %d entries left", len(left))
	}
	time.Sleep(3 * time.Second)
	if _, err := os.Stat(marker); err == nil {
		t.Fatal("a child of the toolchain outlived the timeout")
	}
}

func TestCompileReportsAKilledCompiler(t *testing.T) {
	s := testServer(t, fakeCLI(t, `echo '{"compiler_err":"avr-g++: internal compiler error: Killed (program cc1plus)","success":false}'; exit 1`), 5*time.Second)
	resp, _ := s.compile(context.Background(), "void setup() {}\nvoid loop() {}\n", false)
	if resp.OK || resp.Errors[0].Code != "compile-killed" {
		t.Fatalf("want compile-killed, got %+v", resp)
	}
}

func TestParseDiagnostics(t *testing.T) {
	code := "void setup() {\n  pinMode(13, OUTPUT)\n}\n\nvoid loop() {\n  digitalWrit(13, HIGH);\n  int x = “a”;\n}\n"
	output := `/tmp/job-1/sketch/sketch.ino: In function 'void setup()':
/tmp/job-1/sketch/sketch.ino:3:1: error: expected ';' before '}' token
 }
 ^
/tmp/job-1/sketch/sketch.ino: In function 'void loop()':
/tmp/job-1/sketch/sketch.ino:6:3: error: 'digitalWrit' was not declared in this scope
/tmp/job-1/sketch/sketch.ino:7:11: error: stray '\342' in program
/tmp/job-1/sketch/sketch.ino:7:12: error: stray '\200' in program
/tmp/job-1/sketch/sketch.ino:7:13: error: stray '\234' in program
/tmp/job-1/sketch/sketch.ino:8:7: warning: unused variable 'x' [-Wunused-variable]
sketch.ino:1:10: fatal error: Foo.h: No such file or directory
/tmp/ccAbc.ltrans0.ltrans.o: In function ` + "`main'" + `:
(.text.startup+0x86): undefined reference to ` + "`loop'" + `
`
	issues := parseDiagnostics(output, code, "error")
	want := []struct {
		line int
		code string
		arg  string
	}{
		{2, "missing-semicolon", ""}, // moved back to the incomplete statement
		{6, "not-declared", "digitalWrit"},
		{7, "stray-char", ""}, // three bytes of one curly quote, reported once
		{1, "missing-header", "Foo.h"},
		{1, "undefined-reference-loop", "loop"},
	}
	if len(issues) != len(want) {
		t.Fatalf("want %d issues, got %d: %+v", len(want), len(issues), issues)
	}
	for i, w := range want {
		got := issues[i]
		arg := ""
		for _, value := range got.Args {
			arg = value
		}
		if got.Line != w.line || got.Code != w.code || arg != w.arg {
			t.Errorf("issue %d: want line %d %s %q, got %+v", i, w.line, w.code, w.arg, got)
		}
	}
	if issues[0].Column != len("  pinMode(13, OUTPUT)")+1 {
		t.Errorf("the missing semicolon should be marked at the end of the statement, got column %d", issues[0].Column)
	}

	warnings := parseDiagnostics(output, code, "warning")
	if len(warnings) != 1 || warnings[0].Line != 8 {
		t.Errorf("want the one warning on line 8, got %+v", warnings)
	}
}

func TestCheckSource(t *testing.T) {
	refused := []string{
		`#include "/etc/passwd"`,
		`#include "../../etc/passwd"`,
		`  #  include </proc/self/environ>`,
		"#define F \"/etc/passwd\"\n#include F",
		`%:include "/etc/passwd"`,
		`??=include "/etc/passwd"`,
		"#inc\\\nlude \"/etc/passwd\"",
		`#include_next "/etc/passwd"`,
		`#import "/etc/passwd"`,
		`asm(".incbin \"/etc/passwd\"");`,
	}
	for _, code := range refused {
		if checkSource(code+"\nvoid setup() {}\nvoid loop() {}\n") == nil {
			t.Errorf("should be refused: %q", code)
		}
	}
	allowed := []string{
		"#include <Servo.h>",
		`#include "Wire.h"`,
		"#include <avr/pgmspace.h>",
		"#include <util/delay.h>",
		"// #include \"/etc/passwd\" inside a comment is not a directive\nint includes = 1;",
	}
	for _, code := range allowed {
		if issue := checkSource(code + "\nvoid setup() {}\nvoid loop() {}\n"); issue != nil {
			t.Errorf("should be allowed: %q, got %+v", code, issue)
		}
	}
	if issue := checkSource("void setup() {}\n\n#include \"/etc/passwd\"\n"); issue == nil || issue.Line != 3 {
		t.Errorf("want the refusal on line 3, got %+v", issue)
	}
}
