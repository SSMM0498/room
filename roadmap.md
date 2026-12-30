## **rOOm — Development Roadmap**

rOOm is an online electronics school: a learner replays an instructor's course in an Arduino simulator, takes control at any moment, and is stopped at checkpoints to practise.

* **This file** lists the general tasks, phase by phase.
* **[`tasks.todo`](./tasks.todo)** holds the details of the task in progress, and only that one.
* **The specification** is in `rOOm — Spécifications fonctionnelles – Cible école d'électronique.md`, and `Phase 1 · Simulateur et IDE texte.md` for the workshop.

A box is ticked when the feature exists in the code. Last checked against the code on 2026-12-25.

### **In progress**

* [x] **Interface redesign on rOOm's own design system** (home, catalog, header, all components). Details in `tasks.todo`.

### **Phase 0: Foundations**

* [x] Data model of the school (themes, courses, paths, montages, attempts, progress, reviews, reports, audit log), applied by Go migrations
* [x] Writes go through the server, which checks roles and rights
* [x] Roles (learner, administrator), suspension of an account, first administrator named from the command line
* [x] Accounts: sign-up, sign-in, e-mail verification, forgotten password, settings, deletion, all inside the app
* [x] Guide of a new account: avatar, then learn, build or teach, up to an advised path or the right workshop
* [x] Account e-mails written in English and French
* [x] Schools, multi-language IDE, terminals and Kubernetes workspaces removed
* [x] Administrator password removed from `backend/cmd/seed`, which now reads it from the environment
* [x] That password, still in the public Git history, replaced on the local PocketBase by a random one
* [x] Sample data script (`make seed-backend`) rewritten for the school, local only
* [x] E-mails sent through a Gmail account (`make smtp`)
* [x] Docs brought up to date: `README.md`, `CLAUDE.md`, `frontend/README.md`, `schema.puml` and `backend/schema/collections.json` (2026-12-25)
* [ ] **Security:** fix the points of the review of 2026-12-25, then update the dependencies

### **Phase 1: Free beta**

#### **1. Workshop (circuit, code, simulation)**
* [x] Workbench: Arduino Uno, breadboard, wiring, undo and redo, bill of materials
* [x] The 11 parts of the beta, plus three planned for phase 2 (7-segment display, relay, DC motor)
* [x] C++ editor with completion and plain-language errors, block editor, serial monitor, `.ino` download
* [x] Simulation of the real compiled program, electrical warnings, speed indicator, pause after 10 minutes
* [x] Isolated compilation service, with cache and quotas
* [x] Montages saved on the account: list, rename, duplicate, share, copy with credit to the author
* [ ] Check the 12 examples on a real board
* [ ] Check the workshop on Chrome, Edge, Firefox and Safari, and its speed on the reference computer

#### **2. Replayable courses**
* [x] Recording: voice, circuit, code, blocks, gestures, pause, chapters, preview
* [x] Upload in pieces, resumed after a failure
* [x] Player: free seeking, chapters, speed, full screen, keyboard, resume where the learner stopped
* [x] Taking control of a copy, attempts saved on the account and shown on the timeline
* [x] Checkpoints: circuit, program, behaviour, quiz, hints, skip
* [x] Record a single chapter again; the next ones are marked when the new one ends otherwise
* [x] Watch a course on a tablet or a phone (building and taking control stay on a computer)
* [x] Live session: learners follow the instructor in the workshop while it happens, ask questions, take part with their own pointer; the live becomes a course to publish
* [x] Lives announced for a later date, shown in the catalog
* [ ] Check a course with its voice on a real iPhone and a real Android phone

#### **3. Catalog and progress**
* [x] Catalog in columns by theme, theme pages with filters, search
* [x] Course page: chapters, prerequisites, parts, access, progress
* [x] Comments, reviews, follow an author, saved courses, reports, author profile, My courses
* [x] Paths, community montages and filters on the catalog board
* [x] rOOm courses and Community tutorials labelled on every course card

#### **4. Community and administration**
* [x] Publishing in steps, pre-sort, three publications a day, dashboard of one's contents
* [x] Administration: review queue, reports, users, themes, official catalog and paths, figures, log
* [x] Google and GitHub sign-in, data export (code ready)
* [x] Google and GitHub applications created, keys entered on the server (`make oauth`)

#### **5. Content**
* [ ] Record the first introductory course (no course has a recording yet, only test data)
* [ ] Build the first free path
* [ ] Legal: terms of use, licence of contributions, content rules, minimum age, commercial use of arduino-cli

#### **6. Going live**
* [x] Deployment: pages on Vercel, API, database and compiler on a VPS (`make deploy`, [`deploy/README.md`](./deploy/README.md))
* [x] Automatic tests on every change (`.github/workflows/tests.yml`)
* [ ] Staging environment (scripts written, `make deploy-staging`; to do: the DNS record and the first installation)
* [ ] Daily backups, with a restore test (every night on the server's own disk; to do: a copy elsewhere, the restore test)
* [x] Tracking of browser and server errors, and audience figures (in the administration)
* [x] Automated tests of access rights on the server routes (`make test-access`) and of the backend (`make test-backend`)

### **Phase 2: AI tutor and certificates**

* [x] AI tutor: free questions, circuit diagnosis, error explanations, hints, daily quotas (2026-12-26, with answers written in advance)
* [ ] AI tutor: turn on the real model (Grok key, then try it for real)
* [ ] First advanced path, with a final project
* [ ] Certificates, with a public page and a PDF
* [ ] Subtitles, generated then corrected by the author
* [x] Notifications on the site (comments, followed authors, moderation, orders)
* [ ] E-mail notifications and feed of followed authors
* [x] Circuits without a board: battery, switch, multimeter (2026-12-28)
* [x] Analog parts: diode, zener, capacitor, transistors, relay, regulator (2026-12-29)
* [x] Slides in Arduino courses, imported from HTML pages, with steps and settings (2026-12-28)
* [x] Arduino program run line by line, with its variables, recorded in the courses (2026-12-29)
* [ ] Line by line: stops chosen in the margin, binary values and place in memory, blocks, learners of a live
* [ ] Slides: an editor, slides made by the AI, slides in the 3D workshop
* [ ] Remaining parts (motion sensor, LED ring), serial plotter
* [x] Shop: kits and components, cart, orders, parts of a course added in one click
* [ ] Shop: online payment, delivery costs, invoices and terms of sale

### **Phase 4: ESP32 and guest authors**

* [ ] ESP32 board and simulated WiFi
    * To study: run the ESP32 emulation in server pods (Espressif's version of QEMU, for example) if it is too heavy for the browser. The Uno stays simulated in the browser.
* [ ] Upload to a real board from the browser
* [ ] Private montages, embeddable player
* [ ] Guest authors, with review
* [ ] Translated subtitles

### **Phase 5: 3D design**

* [x] 3D workshop (`/design`): shapes and holes in millimetres, groups, alignment, ruler, export to STL and 3MF
* [x] Electronic parts at their real size as templates, with their openings, and an enclosure started from a circuit
* [x] Replayable 3D courses: recording with the voice, taking control, checkpoints (dimensions, volume, a part fits), publishing
* [x] Lives in the 3D workshop
* [x] Filter of the catalog by workshop, theme "Enclosures & brackets"
* [ ] Check the dimensions of the templates against real parts (the unconfirmed ones are marked in `lib/design/templates.ts`), and print a first enclosure
* [x] Text on a part, sketch and extrusion, import of an STL
* [x] Import and export of 3D courses as a file
* [ ] Fillets and chamfers

### **Decisions to make**

* [x] Cursus: dropped, a series of courses is a path (2026-12-25)
* [x] Live: kept and built for real, see phase 1 (2026-12-25)
* [x] Voice of the courses: recorded by the instructor, no synthetic voice (2026-12-25)
* [x] On a phone: watching courses is enough, no touch workshop (2026-12-25)
* [x] Classes, teacher accounts and seats (the former phase 3): out of the plan for now, the numbers of the other phases are kept (2026-12-26)
* [x] Premium, its payment, regional prices, affiliate links and paid guest authors: out of the plan for now, only the shop is kept. The code of premium courses stays, unused (2026-12-26)
* [ ] Subject of the first free course and of the first advanced path

### **History**

Until December 2026 rOOm was a platform of programming courses, with a browser IDE and one workspace per course. That roadmap (phases 0 to 5) was dropped with the move to electronics; it remains in the Git history of this file, before 2026-12-25.
