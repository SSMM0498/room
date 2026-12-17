package main

import (
	"regexp"
	"strconv"
	"strings"
)

const maxIssues = 20

// A compiler diagnostic that points into the sketch: `sketch.ino:7:3: error: …`.
var diagnosticLine = regexp.MustCompile(`^(?:.*[/\\])?sketch\.ino:(\d+):(?:(\d+):)?\s*(fatal error|error|warning):\s*(.*)$`)

// A diagnostic anywhere else (a library header, the linker).
var foreignDiagnostic = regexp.MustCompile(`^\S*:\s*(fatal error|error|warning):\s*(.*)$`)

var undefinedReference = regexp.MustCompile("undefined reference to [`']([A-Za-z_][A-Za-z0-9_]*)")

var (
	sketchTooBig = regexp.MustCompile(`(?i)sketch too big`)
	ramTooBig    = regexp.MustCompile(`(?i)not enough memory|data section exceeds`)
	// The compiler itself ran out of memory: the kernel killed it, or it gave up.
	compilerKilled = regexp.MustCompile(`(?i)internal compiler error: Killed|out of memory allocating|virtual memory exhausted|cannot allocate memory`)
)

type classifier struct {
	pattern *regexp.Regexp
	code    string
	// arg names the first capture group, when the message carries a name.
	arg string
}

// Stable codes for the messages learners meet most. The browser turns a code
// into a plain-language sentence; an unknown message keeps the code
// "compile-error" and is shown as the compiler wrote it.
var classifiers = []classifier{
	{regexp.MustCompile(`expected (?:'[,;]' or )?';' (?:before|after|at end)`), "missing-semicolon", ""},
	{regexp.MustCompile(`expected ',' or ';' before`), "missing-semicolon", ""},
	{regexp.MustCompile(`'([^']+)' was not declared in this scope`), "not-declared", "name"},
	{regexp.MustCompile(`'([^']+)' does not name a type`), "not-declared", "name"},
	{regexp.MustCompile(`expected '}' at end of input`), "expected-brace", ""},
	{regexp.MustCompile(`expected '}' before`), "expected-brace", ""},
	{regexp.MustCompile(`expected (?:declaration|unqualified-id) before '}' token`), "unexpected-brace", ""},
	{regexp.MustCompile(`expected '\)' before`), "expected-paren", ""},
	{regexp.MustCompile(`([^\s:]+): No such file or directory`), "missing-header", "header"},
	{regexp.MustCompile(`too few arguments to function '([^']*)'`), "too-few-arguments", "fn"},
	{regexp.MustCompile(`stray '\\(\d+)' in program`), "stray-char", ""},
	{regexp.MustCompile(`lvalue required as left operand of assignment`), "lvalue-required", ""},
}

// parseDiagnostics extracts the errors (or the warnings) of a compiler output.
func parseDiagnostics(output, code, level string) []compileIssue {
	issues := []compileIssue{}
	seen := map[string]bool{}
	add := func(issue compileIssue) {
		// A curly quote is three bytes, hence three "stray" errors on one spot:
		// one line per kind of problem is enough.
		key := issue.Code + ":" + strconv.Itoa(issue.Line)
		if issue.Code == "compile-error" || issue.Code == "warning" {
			key += ":" + issue.Raw
		}
		if seen[key] || len(issues) >= maxIssues {
			return
		}
		seen[key] = true
		issues = append(issues, issue)
	}

	for _, line := range strings.Split(output, "\n") {
		line = strings.TrimRight(line, "\r ")

		if level == "error" {
			if match := undefinedReference.FindStringSubmatch(line); match != nil {
				issue := compileIssue{Line: 1, Column: 1, Code: "undefined-reference", Raw: "undefined reference to '" + match[1] + "'", Args: map[string]string{"name": match[1]}}
				if match[1] == "setup" || match[1] == "loop" {
					issue.Code = "undefined-reference-" + match[1]
				}
				add(issue)
				continue
			}
			if sketchTooBig.MatchString(line) {
				add(compileIssue{Line: 1, Column: 1, Code: "sketch-too-big", Raw: strings.TrimSpace(line)})
				continue
			}
			if compilerKilled.MatchString(line) {
				add(compileIssue{Line: 1, Column: 1, Code: "compile-killed", Raw: "The compiler was stopped: the program needs too much memory to compile."})
				continue
			}
			if ramTooBig.MatchString(line) {
				add(compileIssue{Line: 1, Column: 1, Code: "ram-too-big", Raw: strings.TrimSpace(line)})
				continue
			}
		}

		lineNo, column, kind, message := 1, 1, "", ""
		if match := diagnosticLine.FindStringSubmatch(line); match != nil {
			lineNo, _ = strconv.Atoi(match[1])
			if match[2] != "" {
				column, _ = strconv.Atoi(match[2])
			}
			kind, message = match[3], match[4]
		} else if match := foreignDiagnostic.FindStringSubmatch(line); match != nil {
			kind, message = match[1], match[2]
		} else {
			continue
		}

		if level == "warning" {
			if kind == "warning" {
				add(compileIssue{Line: lineNo, Column: column, Code: "warning", Raw: message})
			}
			continue
		}
		if kind == "warning" {
			continue
		}

		issue := compileIssue{Line: lineNo, Column: column, Code: "compile-error", Raw: message}
		for _, c := range classifiers {
			match := c.pattern.FindStringSubmatch(message)
			if match == nil {
				continue
			}
			issue.Code = c.code
			if c.arg != "" && len(match) > 1 {
				issue.Args = map[string]string{c.arg: shortName(c.arg, match[1])}
			}
			break
		}
		if issue.Code == "missing-semicolon" {
			issue.Line, issue.Column = incompleteStatement(code, issue.Line, issue.Column)
		}
		add(issue)
	}
	return issues
}

// shortName keeps what a learner typed: `digitalWrite` out of
// `void digitalWrite(uint8_t, uint8_t)`.
func shortName(arg, value string) string {
	if arg != "fn" {
		return value
	}
	if open := strings.Index(value, "("); open >= 0 {
		value = value[:open]
	}
	if space := strings.LastIndex(value, " "); space >= 0 {
		value = value[space+1:]
	}
	return value
}

// incompleteStatement moves a "missing semicolon" marker back to the statement
// that lacks it. The compiler only notices at the next token, which is often on
// a later line: when nothing but spaces precedes that token on its line, the
// culprit is the last line of code above.
func incompleteStatement(code string, line, column int) (int, int) {
	lines := strings.Split(code, "\n")
	if line < 1 || line > len(lines) {
		return line, column
	}
	current := lines[line-1]
	before := current
	if column >= 1 && column-1 <= len(current) {
		before = current[:column-1]
	}
	if strings.TrimSpace(before) != "" {
		return line, column
	}
	for i := line - 2; i >= 0; i-- {
		text := strings.TrimRight(stripLineComment(lines[i]), " \t\r")
		if strings.TrimSpace(text) == "" {
			continue
		}
		return i + 1, len(text) + 1
	}
	return line, column
}

func stripLineComment(line string) string {
	inString := false
	for i := 0; i < len(line)-1; i++ {
		switch {
		case line[i] == '\\':
			i++
		case line[i] == '"':
			inString = !inString
		case !inString && line[i] == '/' && line[i+1] == '/':
			return line[:i]
		}
	}
	return line
}

var (
	includeDirective = regexp.MustCompile(`^\s*#\s*(include|include_next|import)\b(.*)$`)
	plainInclude     = regexp.MustCompile(`^\s*[<"]([A-Za-z0-9_.\-/+]+)[>"]`)
	incbin           = regexp.MustCompile(`(?i)\.incbin\b`)
)

// checkSource refuses the constructs that make the compiler read a file chosen
// by the sketch: an include outside the library folders, an include built by a
// macro, or an assembler `.incbin`. The container holds no secret, so this is a
// second line of defence, not the only one.
func checkSource(code string) *compileIssue {
	// What the preprocessor sees: `%:` is `#`, and a backslash joins two lines.
	// Joined lines are kept as empty lines so that line numbers stay right.
	normalized := strings.ReplaceAll(code, "\r\n", "\n")
	normalized = strings.ReplaceAll(normalized, "??=", "#")
	normalized = strings.ReplaceAll(normalized, "%:", "#")
	lines := strings.Split(normalized, "\n")

	for i := 0; i < len(lines); i++ {
		start := i
		text := lines[i]
		for strings.HasSuffix(strings.TrimRight(text, " \t"), "\\") && i+1 < len(lines) {
			text = strings.TrimSuffix(strings.TrimRight(text, " \t"), "\\") + lines[i+1]
			i++
		}

		if incbin.MatchString(text) {
			return &compileIssue{Line: start + 1, Column: 1, Code: "forbidden-directive", Raw: "The .incbin directive is not allowed."}
		}
		match := includeDirective.FindStringSubmatch(text)
		if match == nil {
			continue
		}
		target := plainInclude.FindStringSubmatch(match[2])
		if target == nil {
			return &compileIssue{Line: start + 1, Column: 1, Code: "forbidden-include", Raw: "An #include must name a library header, as in #include <Servo.h>."}
		}
		name := target[1]
		if strings.HasPrefix(name, "/") || strings.Contains(name, "..") {
			return &compileIssue{Line: start + 1, Column: 1, Code: "forbidden-include", Raw: "#include \"" + name + "\": only library headers can be included.", Args: map[string]string{"header": name}}
		}
	}
	return nil
}
