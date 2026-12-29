package main

import (
	"context"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestDebugKeepsTheLinesOfTheSketch(t *testing.T) {
	// The line added before the sketch moves everything down by debugShift in what the compiler says.
	s := testServer(t, fakeCLI(t, "cat <<'END'\n{\"compiler_err\":\"sketch.ino:"+strconv.Itoa(3+debugShift)+":1: error: expected ';' before '}' token\",\"success\":false}\nEND\nexit 1"), 5*time.Second)
	resp, _ := s.compile(context.Background(), "void setup() {\n  pinMode(13, OUTPUT)\n}\nvoid loop() {}\n", true)
	if resp.OK || len(resp.Errors) != 1 || resp.Errors[0].Line != 2 || resp.Errors[0].Code != "missing-semicolon" {
		t.Fatalf("want a missing semicolon on line 2, got %+v", resp)
	}
}

func TestEvaluatePlaces(t *testing.T) {
	cases := []struct {
		name            string
		expression      []byte
		address, offset int
		pointed, ok     bool
	}{
		{"in memory", []byte{0x03, 0x00, 0x01, 0x80, 0x00}, 0x100, 0, false, true},
		{"in the program's memory", []byte{0x03, 0x68, 0x00, 0x00, 0x00}, 0, 0, false, false},
		{"in the frame", []byte{0x70 + 28, 0x03}, -1, 3, false, true},
		{"in the frame, far", []byte{0x70 + 28, 0x80, 0x01}, -1, 128, false, true},
		{"an address in the frame", []byte{0x70 + 28, 0x01, 0x94, 0x02}, -1, 1, true, true},
		{"below the frame", []byte{0x70 + 28, 0x7f}, -1, -1, false, true},
		{"from the stack pointer", []byte{0x70 + 32, 0x03}, 0, 0, false, false},
		{"cut", []byte{0x03, 0x00}, 0, 0, false, false},
		{"empty", nil, 0, 0, false, false},
	}
	for _, c := range cases {
		address, offset, pointed, ok := evaluate(c.expression)
		if ok != c.ok || (ok && (address != c.address || offset != c.offset || pointed != c.pointed)) {
			t.Errorf("%s: got %d %d %t", c.name, address, offset, ok)
		}
	}
}

func TestFinishKeepsTheLinesOfTheSketch(t *testing.T) {
	r := &debugReader{out: &debugInfo{
		Functions: []debugFunction{{Name: "loop", Lo: 40, Hi: 60}, {Name: "setup", Lo: 20, Hi: 40}},
		// Out of order, with a line outside any function, the opening of both, two lines at one address, and a line in two pieces.
		Lines: [][2]int{{40, 6}, {44, 7}, {50, 8}, {50, 9}, {54, 9}, {20, 2}, {24, 3}, {90, 1}},
	}}
	r.finish()
	want := [][2]int{{24, 3}, {44, 7}, {50, 9}}
	if len(r.out.Lines) != len(want) {
		t.Fatalf("want %v, got %v", want, r.out.Lines)
	}
	for i := range want {
		if r.out.Lines[i] != want[i] {
			t.Fatalf("want %v, got %v", want, r.out.Lines)
		}
	}
}

func TestDebugPrefixTakesTheLinesItSays(t *testing.T) {
	if lines := strings.Count(debugPrefix, "\n"); lines != debugShift || !strings.HasSuffix(debugPrefix, "\n") {
		t.Fatalf("debugPrefix has %d lines, debugShift says %d", lines, debugShift)
	}
}
