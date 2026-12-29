package main

import (
	"debug/dwarf"
	"debug/elf"
	"encoding/binary"
	"io"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
)

// What a run line by line needs to know of a compiled program: where each line
// of the sketch starts, and where its variables are. It is read from the DWARF
// information the compiler leaves in the ELF file. Such a program is compiled
// without optimization (debugPrefix), so that each line keeps its own
// instructions and each variable its place in memory.

// debugPrefix only concerns the sketch: the core and the libraries stay as they
// are. Without the tracking of variables, each one is said to be where it is kept
// in memory, rather than in the register it is being worked on. _delay_ms and
// _delay_us cannot be compiled that way, and are already read when the sketch
// begins: the same wait is written here for them. All this takes a few lines
// (debugShift), taken off every line number afterwards: arduino-cli writes its own
// #line directives, which would undo one written here.
//
// debugLinkOption keeps two functions that do the same thing (an empty setup() and
// an empty loop()) from being made into one, which would then have the lines of
// only one of them. The program is put together as a whole at the end: it is there
// that it must be said, and the core does not have to be compiled again.
const (
	debugPrefix = "#pragma GCC optimize (\"O0\", \"no-var-tracking\", \"no-var-tracking-assignments\")\n" +
		"static __attribute__((unused, optimize(\"Os\"))) void " + debugWait + "(double us) { unsigned long turns = us * (F_CPU / 4e6); for (; turns > 65535; turns -= 65535) _delay_loop_2(65535); if (turns > 0) _delay_loop_2(turns); }\n" +
		"#define _delay_us(us) " + debugWait + "(us)\n" +
		"#define _delay_ms(ms) " + debugWait + "((ms) * 1e3)\n"
	debugShift      = 4
	debugWait       = "__room_wait"
	debugLinkOption = "compiler.c.elf.extra_flags=-fdisable-ipa-icf"
)

const (
	maxDebugLines = 6000
	maxDebugVars  = 400
	maxArray      = 256
	maxFields     = 24
	maxTypeDepth  = 4
	// The compiler counts the addresses of the memory from here.
	ramBase = 0x800000
	// The register pair the variables of a function are placed from.
	framePointer = 28
)

type debugInfo struct {
	// Lines are pairs: the address of the first instruction of a line, and the line.
	Lines     [][2]int        `json:"lines"`
	Functions []debugFunction `json:"functions"`
	Globals   []debugVar      `json:"globals"`
}

type debugFunction struct {
	Name string     `json:"name"`
	Lo   int        `json:"lo"`
	Hi   int        `json:"hi"`
	Vars []debugVar `json:"vars"`
}

// A variable is either at a fixed address (At) or at a distance from the frame
// pointer (Off) while the program is between Lo and Hi.
type debugVar struct {
	Name string    `json:"name"`
	Type debugType `json:"type"`
	At   *int      `json:"at,omitempty"`
	Off  *int      `json:"off,omitempty"`
	Lo   int       `json:"lo,omitempty"`
	Hi   int       `json:"hi,omitempty"`
	line int
}

type debugType struct {
	// int, bool, char, float, enum, text (char *), string (String), array, struct,
	// ref (what is at the address kept there), ptr (that address)
	Kind     string            `json:"k"`
	Name     string            `json:"n"`
	Size     int               `json:"s,omitempty"`
	Unsigned bool              `json:"u,omitempty"`
	Names    map[string]string `json:"names,omitempty"`
	Count    int               `json:"c,omitempty"`
	Of       *debugType        `json:"of,omitempty"`
	Fields   []debugField      `json:"f,omitempty"`
}

type debugField struct {
	Name string    `json:"n"`
	Off  int       `json:"o"`
	Type debugType `json:"t"`
}

type debugReader struct {
	data   *dwarf.Data
	loc    []byte
	sketch string
	// Of the unit being read.
	base  uint64
	files []*dwarf.LineFile
	out   *debugInfo
	seen  map[string]bool
	vars  int
}

func readDebugInfo(elfFile, sketchFile string) (*debugInfo, error) {
	file, err := elf.Open(elfFile)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	data, err := file.DWARF()
	if err != nil {
		return nil, err
	}
	r := &debugReader{data: data, sketch: filepath.Base(sketchFile), out: &debugInfo{Lines: [][2]int{}, Functions: []debugFunction{}, Globals: []debugVar{}}, seen: map[string]bool{}}
	if section := file.Section(".debug_loc"); section != nil {
		if r.loc, err = section.Data(); err != nil {
			return nil, err
		}
	}
	reader := data.Reader()
	for {
		unit, err := reader.Next()
		if err != nil {
			return nil, err
		}
		if unit == nil {
			break
		}
		if unit.Tag != dwarf.TagCompileUnit || !unit.Children {
			reader.SkipChildren()
			continue
		}
		if err := r.readUnit(reader, unit); err != nil {
			return nil, err
		}
	}
	r.finish()
	return r.out, nil
}

func (r *debugReader) readUnit(reader *dwarf.Reader, unit *dwarf.Entry) error {
	r.base, _ = unit.Val(dwarf.AttrLowpc).(uint64)
	r.files = nil
	lines, err := r.data.LineReader(unit)
	if err != nil {
		return err
	}
	if lines != nil {
		var entry dwarf.LineEntry
		for {
			if err := lines.Next(&entry); err != nil {
				if err == io.EOF {
					break
				}
				return err
			}
			if entry.File != nil && r.ofSketch(entry.File.Name) && entry.IsStmt && !entry.EndSequence && entry.Line > debugShift && len(r.out.Lines) < maxDebugLines {
				r.out.Lines = append(r.out.Lines, [2]int{int(entry.Address), entry.Line - debugShift})
			}
		}
		r.files = lines.Files()
	}
	for {
		entry, err := reader.Next()
		if err != nil {
			return err
		}
		if entry == nil || entry.Tag == 0 {
			return nil
		}
		switch entry.Tag {
		case dwarf.TagSubprogram:
			if err := r.readFunction(reader, entry); err != nil {
				return err
			}
		case dwarf.TagVariable:
			r.addVar(&r.out.Globals, entry, 0, 0)
			reader.SkipChildren()
		case dwarf.TagStructType, dwarf.TagClassType:
			if err := r.readLambda(reader, entry); err != nil {
				return err
			}
		default:
			reader.SkipChildren()
		}
	}
}

// readLambda reads a function without a name: the compiler makes it the method of a type of its own.
func (r *debugReader) readLambda(reader *dwarf.Reader, entry *dwarf.Entry) error {
	name, _ := entry.Val(dwarf.AttrName).(string)
	if !entry.Children || !strings.HasPrefix(name, "__lambda") || !r.declaredInSketch(entry) {
		reader.SkipChildren()
		return nil
	}
	for {
		method, err := reader.Next()
		if err != nil {
			return err
		}
		if method == nil || method.Tag == 0 {
			return nil
		}
		ranges, err := r.data.Ranges(method)
		if method.Tag != dwarf.TagSubprogram || err != nil || len(ranges) == 0 {
			reader.SkipChildren()
			continue
		}
		if err := r.addFunction(reader, method, "lambda", ranges[0]); err != nil {
			return err
		}
	}
}

func (r *debugReader) ofSketch(name string) bool { return filepath.Base(name) == r.sketch }

// origin follows an entry to the one that names it: a definition points to its declaration.
func (r *debugReader) origin(entry *dwarf.Entry) *dwarf.Entry {
	for range 4 {
		if entry.Val(dwarf.AttrName) != nil {
			return entry
		}
		offset, ok := entry.Val(dwarf.AttrSpecification).(dwarf.Offset)
		if !ok {
			if offset, ok = entry.Val(dwarf.AttrAbstractOrigin).(dwarf.Offset); !ok {
				return entry
			}
		}
		reader := r.data.Reader()
		reader.Seek(offset)
		next, err := reader.Next()
		if err != nil || next == nil {
			return entry
		}
		entry = next
	}
	return entry
}

func (r *debugReader) declaredInSketch(entry *dwarf.Entry) bool {
	index, ok := entry.Val(dwarf.AttrDeclFile).(int64)
	return ok && index > 0 && int(index) < len(r.files) && r.files[index] != nil && r.ofSketch(r.files[index].Name)
}

func (r *debugReader) readFunction(reader *dwarf.Reader, entry *dwarf.Entry) error {
	ranges, err := r.data.Ranges(entry)
	named := r.origin(entry)
	name, _ := named.Val(dwarf.AttrName).(string)
	// What builds the global objects before setup() bears the lines of their declarations: it is not the learner's.
	if err != nil || len(ranges) == 0 || name == "" || name == debugWait || !r.declaredInSketch(named) || strings.HasPrefix(name, "_GLOBAL__") || strings.HasPrefix(name, "__static_init") {
		reader.SkipChildren()
		return nil
	}
	return r.addFunction(reader, entry, name, ranges[0])
}

func (r *debugReader) addFunction(reader *dwarf.Reader, entry *dwarf.Entry, name string, place [2]uint64) error {
	function := debugFunction{Name: name, Lo: int(place[0]), Hi: int(place[1]), Vars: []debugVar{}}
	if entry.Children {
		if err := r.readScope(reader, &function, function.Lo, function.Hi); err != nil {
			return err
		}
	}
	r.out.Functions = append(r.out.Functions, function)
	return nil
}

// readScope reads the variables of a function, or of a block inside it.
func (r *debugReader) readScope(reader *dwarf.Reader, function *debugFunction, lo, hi int) error {
	for {
		entry, err := reader.Next()
		if err != nil {
			return err
		}
		if entry == nil || entry.Tag == 0 {
			return nil
		}
		switch entry.Tag {
		case dwarf.TagFormalParameter, dwarf.TagVariable:
			r.addVar(&function.Vars, entry, lo, hi)
			reader.SkipChildren()
		case dwarf.TagLexDwarfBlock:
			from, to := lo, hi
			if ranges, err := r.data.Ranges(entry); err == nil && len(ranges) > 0 {
				from, to = int(ranges[0][0]), int(ranges[0][1])
				for _, one := range ranges {
					from, to = min(from, int(one[0])), max(to, int(one[1]))
				}
			}
			if entry.Children {
				if err := r.readScope(reader, function, from, to); err != nil {
					return err
				}
			}
		default:
			reader.SkipChildren()
		}
	}
}

func (r *debugReader) addVar(list *[]debugVar, entry *dwarf.Entry, lo, hi int) {
	named := r.origin(entry)
	name, _ := named.Val(dwarf.AttrName).(string)
	typeOffset, ok := named.Val(dwarf.AttrType).(dwarf.Offset)
	if name == "" || !ok || !r.declaredInSketch(named) || r.vars >= maxDebugVars {
		return
	}
	address, offset, pointed, found := r.place(entry)
	if !found {
		return
	}
	// A constant at a fixed address never changes: it is read in the program. One of a function was worked out there.
	described, ok := r.describe(typeOffset, address < 0)
	if !ok {
		return
	}
	if pointed {
		// An object given to a function (String): the function gets the address of its copy.
		copied := described
		described = debugType{Kind: "ref", Name: copied.Name, Size: 2, Of: &copied}
	}
	line, _ := named.Val(dwarf.AttrDeclLine).(int64)
	variable := debugVar{Name: name, Type: described, Lo: lo, Hi: hi, line: int(line) - debugShift}
	switch {
	case address >= 0:
		variable.At = &address
	default:
		variable.Off = &offset
		// It holds nothing before the line that declares it has been executed.
		if entry.Tag == dwarf.TagVariable {
			variable.Lo = r.bornAfter(variable.line, lo, hi)
		}
	}
	key := name + "@" + strconv.Itoa(address) + "/" + strconv.Itoa(offset) + "/" + strconv.Itoa(lo)
	if r.seen[key] {
		return
	}
	r.seen[key] = true
	r.vars++
	*list = append(*list, variable)
}

// describe reads a type, and what a reference refers to, which the debug package does not follow.
func (r *debugReader) describe(offset dwarf.Offset, constants bool) (debugType, bool) {
	reader := r.data.Reader()
	reader.Seek(offset)
	entry, err := reader.Next()
	if err != nil || entry == nil || r.fromLibrary(offset) {
		return debugType{}, false
	}
	if entry.Tag == dwarf.TagReferenceType || entry.Tag == dwarf.TagRvalueReferenceType {
		target, ok := entry.Val(dwarf.AttrType).(dwarf.Offset)
		if !ok {
			return debugType{}, false
		}
		described, ok := r.describe(target, true)
		return debugType{Kind: "ref", Name: described.Name + " &", Size: 2, Of: &described}, ok && described.Kind != "ref"
	}
	kind, err := r.data.Type(offset)
	if err != nil {
		return debugType{}, false
	}
	return describeType(kind, 0, constants)
}

// fromLibrary tells the objects of a library (Servo, LiquidCrystal_I2C): what is inside them says nothing to a learner.
func (r *debugReader) fromLibrary(offset dwarf.Offset) bool {
	for range 8 {
		reader := r.data.Reader()
		reader.Seek(offset)
		entry, err := reader.Next()
		if err != nil || entry == nil {
			return false
		}
		if entry.Tag == dwarf.TagStructType || entry.Tag == dwarf.TagClassType {
			name, _ := entry.Val(dwarf.AttrName).(string)
			return name != "String" && !r.declaredInSketch(entry)
		}
		next, ok := entry.Val(dwarf.AttrType).(dwarf.Offset)
		if !ok {
			return false
		}
		offset = next
	}
	return false
}

// place says where a variable is: a fixed address, or a distance from the frame
// pointer (address is then -1). `pointed`: only its address is there.
func (r *debugReader) place(entry *dwarf.Entry) (address, offset int, pointed, ok bool) {
	switch location := entry.Val(dwarf.AttrLocation).(type) {
	case []byte:
		return evaluate(location)
	case int64:
		// A list of places, each for a part of the function: the one in memory is the variable's own.
		for at := int(location); at >= 0 && at+8 <= len(r.loc); {
			from, to := binary.LittleEndian.Uint32(r.loc[at:]), binary.LittleEndian.Uint32(r.loc[at+4:])
			at += 8
			if from == 0 && to == 0 {
				break
			}
			if from == 0xffffffff {
				continue
			}
			if at+2 > len(r.loc) {
				break
			}
			size := int(binary.LittleEndian.Uint16(r.loc[at:]))
			at += 2
			if at+size > len(r.loc) {
				break
			}
			if address, offset, pointed, ok = evaluate(r.loc[at : at+size]); ok {
				return address, offset, pointed, true
			}
			at += size
		}
	}
	return 0, 0, false, false
}

func evaluate(expression []byte) (address, offset int, pointed, ok bool) {
	const (
		opAddr      = 0x03
		opDeref     = 0x06
		opBreg0     = 0x70
		opDerefSize = 0x94
	)
	if len(expression) == 5 && expression[0] == opAddr {
		at := int(binary.LittleEndian.Uint32(expression[1:]))
		// Below, it is in the program's memory (PROGMEM), which nothing changes.
		return at - ramBase, 0, false, at >= ramBase
	}
	if len(expression) >= 2 && expression[0] == opBreg0+framePointer {
		value, size := signedLEB(expression[1:])
		switch rest := expression[1+size:]; {
		case len(rest) == 0:
			return -1, value, false, true
		case len(rest) == 1 && rest[0] == opDeref, len(rest) == 2 && rest[0] == opDerefSize && rest[1] == 2:
			return -1, value, true, true
		}
	}
	return 0, 0, false, false
}

func signedLEB(bytes []byte) (value, size int) {
	shift := 0
	for size < len(bytes) && shift < 35 {
		b := bytes[size]
		size++
		value |= int(b&0x7f) << shift
		shift += 7
		if b&0x80 == 0 {
			if b&0x40 != 0 {
				value -= 1 << shift
			}
			break
		}
	}
	return value, size
}

// bornAfter gives the first address where a variable declared on this line holds
// its value. A line that gives it none has no instruction: it is there from the next one.
func (r *debugReader) bornAfter(line, lo, hi int) int {
	first, next := -1, hi
	for _, pair := range r.out.Lines {
		if pair[0] < lo || pair[0] >= hi {
			continue
		}
		if pair[1] == line && (first < 0 || pair[0] < first) {
			first = pair[0]
		}
		if pair[1] > line && pair[0] < next {
			next = pair[0]
		}
	}
	if first < 0 {
		return next
	}
	return first + 2
}

// plainName writes a type the way a learner does.
func plainName(name string) string {
	switch name {
	case "long int":
		return "long"
	case "long unsigned int":
		return "unsigned long"
	case "short int":
		return "short"
	case "short unsigned int":
		return "unsigned short"
	case "long long int":
		return "long long"
	case "long long unsigned int":
		return "unsigned long long"
	}
	return name
}

// describeType says how a value is read and shown. `constants`: those are described too.
func describeType(kind dwarf.Type, depth int, constants bool) (debugType, bool) {
	if depth > maxTypeDepth {
		return debugType{}, false
	}
	name := plainName(kind.String())
	for {
		switch wrapped := kind.(type) {
		case *dwarf.TypedefType:
			// The name it was written with: byte, not uint8_t.
			kind = wrapped.Type
			continue
		case *dwarf.QualType:
			if wrapped.Qual == "const" && !constants {
				return debugType{}, false
			}
			kind = wrapped.Type
			name = plainName(kind.String())
			continue
		}
		break
	}
	size := int(kind.Size())
	switch known := kind.(type) {
	case *dwarf.BoolType:
		return debugType{Kind: "bool", Name: name, Size: size}, size == 1
	case *dwarf.CharType, *dwarf.UcharType:
		_, unsigned := known.(*dwarf.UcharType)
		if kind.Common().Name == "char" {
			return debugType{Kind: "char", Name: name, Size: 1}, true
		}
		return debugType{Kind: "int", Name: name, Size: size, Unsigned: unsigned}, true
	case *dwarf.IntType:
		return debugType{Kind: "int", Name: name, Size: size}, size <= 8
	case *dwarf.UintType:
		return debugType{Kind: "int", Name: name, Size: size, Unsigned: true}, size <= 8
	case *dwarf.FloatType:
		return debugType{Kind: "float", Name: name, Size: size}, size == 4
	case *dwarf.EnumType:
		names := map[string]string{}
		for _, value := range known.Val {
			if len(names) < 64 {
				names[strconv.FormatInt(value.Val, 10)] = value.Name
			}
		}
		if known.EnumName != "" {
			name = known.EnumName
		}
		return debugType{Kind: "enum", Name: name, Size: size, Names: names}, size >= 1 && size <= 4
	case *dwarf.PtrType:
		target := known.Type
		for {
			qualified, ok := target.(*dwarf.QualType)
			if !ok {
				break
			}
			target = qualified.Type
		}
		if char, ok := target.(*dwarf.CharType); ok && char.Name == "char" {
			return debugType{Kind: "text", Name: "char *", Size: 2}, true
		}
		if _, ok := target.(*dwarf.FuncType); ok {
			return debugType{}, false
		}
		return debugType{Kind: "ptr", Name: pointedName(target) + " *", Size: 2}, true
	case *dwarf.ArrayType:
		of, ok := describeType(known.Type, depth+1, constants)
		if !ok || known.Count <= 0 {
			return debugType{}, false
		}
		of.Size = int(known.Type.Size())
		// int[2][3]: the outer size comes first, as it is written.
		base, inner := of.Name, ""
		if of.Kind == "array" {
			if at := strings.Index(base, "["); at > 0 {
				base, inner = base[:at], base[at:]
			}
		}
		return debugType{Kind: "array", Name: base + "[" + strconv.FormatInt(known.Count, 10) + "]" + inner, Size: size, Count: int(min(known.Count, maxArray)), Of: &of}, true
	case *dwarf.StructType:
		if known.StructName == "String" {
			return debugType{Kind: "string", Name: "String", Size: size}, true
		}
		if known.StructName != "" {
			name = known.StructName
		} else if strings.HasPrefix(name, "struct ") {
			name = "struct"
		}
		if known.Kind == "union" || len(known.Field) == 0 {
			return debugType{}, false
		}
		described := debugType{Kind: "struct", Name: name, Size: size}
		for _, field := range known.Field {
			one, ok := describeType(field.Type, depth+1, true)
			if !ok || field.Name == "" || field.BitSize != 0 || len(described.Fields) >= maxFields {
				continue
			}
			described.Fields = append(described.Fields, debugField{Name: field.Name, Off: int(field.ByteOffset), Type: one})
		}
		return described, len(described.Fields) > 0
	}
	return debugType{}, false
}

func pointedName(target dwarf.Type) string {
	switch known := target.(type) {
	case *dwarf.VoidType:
		return "void"
	case *dwarf.StructType:
		if known.StructName == "" {
			return "struct"
		}
		return known.StructName
	case *dwarf.PtrType:
		return pointedName(known.Type) + " *"
	}
	return plainName(target.String())
}

// finish keeps the lines that belong to a function of the sketch, without the
// one that opens it: the variables are not in place yet at its first instruction.
func (r *debugReader) finish() {
	sort.Slice(r.out.Functions, func(a, b int) bool { return r.out.Functions[a].Lo < r.out.Functions[b].Lo })
	sort.SliceStable(r.out.Lines, func(a, b int) bool { return r.out.Lines[a][0] < r.out.Lines[b][0] })
	// The order they are written in, not the one they have in memory.
	sort.SliceStable(r.out.Globals, func(a, b int) bool { return r.out.Globals[a].line < r.out.Globals[b].line })
	lines := [][2]int{}
	for _, function := range r.out.Functions {
		for _, pair := range r.out.Lines {
			if pair[0] <= function.Lo || pair[0] >= function.Hi {
				continue
			}
			if last := len(lines) - 1; last >= 0 && lines[last][0] > function.Lo {
				if lines[last][0] == pair[0] {
					lines[last] = pair
					continue
				}
				// Several instructions written on one line are one line.
				if lines[last][1] == pair[1] {
					continue
				}
			}
			lines = append(lines, pair)
		}
	}
	r.out.Lines = lines
}
