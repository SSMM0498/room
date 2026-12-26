# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**rOOm** is an online electronics school. A learner replays an instructor's course inside an Arduino simulator (the course is a log of dated events with a voice, not a video), takes control of a copy at any moment, and is stopped at checkpoints to practise. Around the workshop: a second workshop to model printable parts in 3D, a catalog of courses, paths and Community tutorials, montages saved on the account, live sessions, a shop of kits and components, and an administration area.

Until December 2026 it was a platform of programming courses with a browser IDE and one Kubernetes workspace per course. **All of that is gone** (bridge, worker, terminals, workspaces, MinIO/SeaweedFS, the IDE recorder and player): it only remains in the Git history.

`roadmap.md` lists what is built and planned, `tasks.todo` details the task in progress. The specifications are `rOOm — Spécifications fonctionnelles – Cible école d'électronique.md` and, for the workshop, `Phase 1 · Simulateur et IDE texte.md`.

## Components & how to run them

| Component | Path | Stack | Dev command | Port |
|-----------|------|-------|-------------|------|
| frontend (pages and API) | `frontend/` | Nuxt 4 (Vue 3), Nitro | `make dev-frontend` (`yarn dev`) | 5555 |
| backend (database) | `backend/` | PocketBase as a Go program | `make dev-backend` (`go run . serve`) | 8090 |
| arduino-compiler | `docker/arduino-compiler/` | Go HTTP server around arduino-cli | `make dev-compiler` (after `make build-compiler`) | 8200 |

Run each in its own terminal (`make dev` chains frontend then backend, so the second only starts when the first stops, unless `make -j2 dev`). `make help` lists the targets. The Makefile covers build, sample data (`make seed-backend`, `make seed-products`, local only), tests and deployment.

Frontend scripts (inside `frontend/`, package manager is **yarn** 1): `yarn dev`, `yarn build`, `yarn preview`, `yarn typecheck`, `yarn lint`, `yarn format` (eslint --fix).

**Tests** (no browser):
- `yarn test` in `frontend/` (vitest): the 3D workshop, its geometry and courses (`tests/design`), the Arduino simulator and courses (`tests/arduino`, see its `README.md`; it needs the compilation service running the first time, to compile the sketches), the pure rules of the school (`tests/school`) and the lives (`tests/live`: merging, rooms, voice).
- `make test-access` (`yarn test:access`): who may call each route of `server/api`, on a throwaway copy of the site and an empty database. Every route needs its line in `ROUTES` of `tests/access/access.test.ts`: a new route without one makes it fail.
- `make test-backend`: the PocketBase collections are closed to direct access (`backend/access_test.go`).

GitHub Actions runs all of them, lint and types included, on every push and pull request (`.github/workflows/tests.yml`).

## Configuration

Copy `frontend/.env.example` to `frontend/.env`: the PocketBase address, the PocketBase superuser the server signs in with, and optionally `APP_URL`, `COOKIE_SECRET` and `ARDUINO_COMPILER_URL`. Keys are declared in `runtimeConfig` of `nuxt.config.ts`; on a built server they are read from `NUXT_…` variables (`NUXT_POCKETBASE_URL`, `NUXT_COOKIE_SECRET`…). `COOKIE_SECRET` falls back to a constant when it is missing: always set it online.

The backend reads `ROOM_APP_URL` (links of the e-mails). Its first migration also reads `ROOM_GOOGLE_CLIENT_ID` / `_SECRET` and `ROOM_GITHUB_…`; online the providers are set with `make oauth`.

## Architecture

```
Browser ── pages ──────────────► Vercel (Nuxt)
   │                                │ /api/* forwarded, with a shared secret
   └── WebSocket of the lives ──► VPS: nginx ─► Nuxt server ─► PocketBase (data, files)
                                                    └───────► arduino-compiler (Docker, no network)
```

Locally one Nuxt server does it all. Online the same code is deployed twice: `ROOM_API_ORIGIN`, set on Vercel only, forwards `/api` to the VPS and gives the browsers the address of the lives (`LIVE_ORIGIN`). The site server must stay a **single instance**: the lives, rate limits and tickets are in its memory. A staging copy lives on the same VPS (`deploy/instance.sh`, `make deploy-staging`). Commands and administration: `deploy/README.md`.

### Backend (PocketBase)
`backend/main.go` is PocketBase plus three things: the account e-mails in French and English (`registerMails`) the `promote <email>` command, which names an administrator, and `site-account`, which saves the superuser of the site from the environment. The schema is made by the Go migrations of `backend/migrations`, applied when the server starts: **a change of schema is a new migration**. `backend/schema/collections.json` (an export) and `schema.puml` / `exports/schema/schema.png` (the diagram) are for reading only; refresh them after a migration.

Every collection has empty API rules, so only the superuser reads and writes it; an account can only read its own `users` record. A suspended account cannot sign in (`authRule`).

### Server (`frontend/server/`)
The Nuxt routes (`server/api/**`) are the only client of the database, and the only place where rights are checked. The pattern of a route:
1. `requireUser` / `requireVerified` / `requireAdmin` / `getUser` (`server/utils/school.ts`) identify the caller. The token of the session cookie `__room_session` is checked by PocketBase on each request and the account is read afresh.
2. `adminPb()` (`server/utils/admin-pb.ts`) gives the superuser client. It bypasses every rule: check first (`assertReadable`, `loadEditableCourse`, `loadOwnedMontage`…), and always build filters with `pb.filter('x = {:x}', { x })`, never by joining text.
3. Records are mapped before they leave (`toCourseCard`, `toPublicUser`, `toOrder`…), never returned as they are.

Hidden content answers 404 rather than 403. Administrators' actions go through `audit()`. Bodies are limited by address in `body-limit.ts` (256 KB unless the route is listed there), before anything reads them. What reads a content then changes it runs in `oneAtATime('courses:<id>')` (`turns.ts`). Other helpers: `account.ts` (rate limits, signed OAuth cookie), `catalog.ts` (filters, premium preview), `uploads.ts` (editing, status changes, uploads in pieces), `presort.ts` (automatic sorting of submissions), `progress.ts`, `audience.ts` and `site-errors.ts` (visits per day without cookies nor addresses kept, errors grouped by fingerprint; kept in memory and written every 30 s by `plugins/figures.ts`), `shop.ts` (stock changes run one at a time with `inTurn`), `notifications.ts`.

Rules worth knowing:
- Roles are `learner` (default) and `admin`. Publishing, commenting, ordering and going live need a verified e-mail address.
- A content is `draft`, `review`, `public`, `unlisted`, `archived` or `removed`. A montage in `draft` can be read by anyone who has its link: this is intended.
- `course` is the official catalog (administrators), `tutorial` the Community (any verified account, three publications a day, after the pre-sort).
- An author's change to the text, the program or the recording of a content that is online, or putting one back online, goes through the pre-sort again (`reviewEdit`, `changeStatus`): it may go back to `review`.
- The files of a course: 32 MB for the recording, 200 MB for the voice, 1 GB per account (`recording_size`, `audio_size`).
- A voice replaced after a first publication (`voice_unheard`) keeps the tutorial in `review` until an administrator puts it online: the pre-sort cannot listen.
- A premium course is cut at the end of its first chapter by the server (`cutRecording`; `voice-cut.ts` for the voice, WebM and Ogg only, otherwise no voice is sent) for everyone but its author and administrators; nobody can buy it yet.
- The shop takes no payment: an order is confirmed by an administrator, who arranges it with the buyer. An account holds at most two unconfirmed orders (60 pieces). Orders outlive the account of their buyer.
- Signing out revokes the session (`revoked.ts`); wrong passwords are counted per account (`login-guard.ts`); an administrator also types a code sent by e-mail (`login-code.ts`, printed in the backend's terminal in development), except through Google or GitHub; an account linked to Google or GitHub is deleted only after a fresh sign-in with the provider.

Types and constants shared with the pages are in `frontend/shared/`.

### Pages (`frontend/app/`)
SSR is globally **off** except the home and the public pages listed in `routeRules` (about, contact, terms, privacy, and their `/fr` variants). i18n is `prefix_except_default` with `en` default and `fr`; texts are in `i18n/en.json`, `i18n/fr.json` and one file per area in `i18n/<language>/`. The legal pages are Markdown in `content/`.

Main pages: `/` and `/catalog` (course, path, theme), `/arduino` and `/design` (the two workshops, each with its player and lives), `/publish` (publishing in steps), `/me/*` (contents, montages, orders), `/my-courses`, `/montage/:id`, `/profile/:username`, `/shop`, `/admin`, `/settings`. State is managed with **composables** (`app/composables/use*.ts`) rather than a store. Route middleware (`auth`, `guest`, `admin`) is a convenience: the server checks again.

**Design system.** The UI is built only from rOOm's own components, `app/components/ds/` (`<DsButton>`, `<DsInput>`, `<DsTag>`, `<DsModal>`…). Tokens (colours for light and dark, radii, shadows) are in `app/assets/css/main.css`, shared types and class scales in `app/utils/ds.ts`, messages go through `useToast()`, and icons through `<Icon name="i-ri-…">`. Menus, windows, tabs and selects get their keyboard and focus behaviour from `reka-ui` (unstyled). Everything is shown at `/design-system`: add new components there.

**The look of the workshops.** From 1024 px, `/arduino` and `/design` have a workbench over the whole page and panels floating over it (`app/components/workshop/`: `Island`, `Dock` and its tray, `Chapters`; classes in `app/utils/workshop-ui.ts`). `useWorkshopLayout.ts` says what the panels leave free (`inset`): fitting, centring and the view a course records or replays all use that part, so anything new that covers the workbench must be counted there. The dock is along the left side, its tray opens beside it, and the tools of the view are in a row at the bottom. While a course is watched the dock stays, and the player is a bar over the whole width of the bottom. What the instructor points at (`data-pointer`) must keep its name: old recordings use them.

### The Arduino workshop (`/arduino`)
The core of the product: a workbench where a circuit is built around an Arduino Uno, programmed in C++ or with blocks (Blockly, `lib/arduino/blocks/`, loaded on demand) and simulated in the browser. Its specification is `Phase 1 · Simulateur et IDE texte.md`.

- **Compilation.** `POST /api/arduino/compile` (`server/api/arduino/compile.post.ts`, helpers in `server/utils/arduino-compiler.ts`) applies the quota (20 per minute per account, 10 per IP for a visitor), looks the sketch up in a 30-day cache (Nitro `data` storage, keyed by board + toolchain + sketch), and otherwise calls the **compilation service** on `ARDUINO_COMPILER_URL`. That service (`docker/arduino-compiler/`) runs the real `arduino-cli` for `arduino:avr:uno` on a temporary folder and returns the Intel HEX or the errors, each with a stable code that `app/lib/arduino/errors.ts` turns into a plain sentence in French or English. It is stateless and treats the sketch as hostile input: see the run flags of `make dev-compiler` and `deploy/release.sh` (`k8s.yaml` is an unused Kubernetes equivalent). The display library (`libraries/LiquidCrystal_I2C`) was written for rOOm; pinned tool versions are build arguments of the Dockerfile. The image patches the Arduino core: its `delay()` (`core/delay.c`) puts the processor to sleep between interrupts instead of spinning, which the simulator skips (`runUntil` in `sim/core.ts` jumps from one timer event to the next while the processor sleeps). Changing that patch means raising `ROOM_CORE_PATCH`, which is part of the toolchain id and so of the cache key.
- **Simulation.** The HEX runs on an emulated ATmega328P ([avr8js](https://github.com/wokwi/avr8js)), so the real Arduino core executes. `app/lib/arduino/sim/core.ts` is the headless, deterministic core: its only clock is the processor's cycle counter, and it adds the outside world — pins, the DC solver of `circuit.ts` (one solve per electrical state, cached), servo, HC-SR04, buzzer, the I2C display (`sim/lcd.ts`), the serial link. `sim/runner.ts` paces it against real time and `sim/sim.worker.ts` hosts it in a Web Worker; `runtime.ts` is the page's handle on it (and plays the sound).
- **Page.** `app/pages/arduino.vue` with `app/components/arduino/*` (SVG workbench, Monaco editor, Problems / serial monitor). A montage is one JSON document (`app/types/arduino.ts`): a visitor's is kept in `localStorage`, and a signed-in account's can be saved, automatically from then on, in the `montages` collection (`useWorkshopMontage.ts`, `/arduino?montage=<id>`).
- **Replayable courses.** An instructor records a session in the workshop and a learner replays it, pauses, takes control of a copy, then returns to the course. Its engine is `app/lib/arduino/course/`. A recording (`types.ts`) is one JSON document: the starting state, dated events, a full state every 20 s and at each chapter, the chapters, and the compiled programs (so playback needs no compilation service); the voice is a separate webm/ogg file. `state.ts` holds the one reducer (`applyEvent`) that both `recorder.ts` and `player.ts` use, so a replay equals what was recorded; the recorder captures by comparing states (`captureMontage`) rather than by instrumenting each action. Since format 2 the recording also holds what the simulation showed (`sim:view`, differences between two views, and `sim:out`, the serial text; the 20-second states leave that text out and point to where it starts, `outFrom`): playback draws the simulation from the recording and never waits. The simulation itself is still re-run alongside, out of sight: gestures carry the processor cycle they were applied at, and the runner's *scripted* mode (`sim/runner.ts`, `setTarget`) applies them at the same cycles. When the viewer takes control during a run, the player waits until that hidden simulation reaches the instant (“Préparation de la simulation…”), then `goLive()` hands it over still running. How the panels are set (size of the letters, searches, fields, scrolls, autoscroll, tray) is recorded too, as `ui:desk` events over one `desk` object of the page (`course/desk.ts`): anything new a learner must see there goes in it. Recordings in format 1 have no display track and are played the old way (the course waits while the simulation is computed). `app/composables/useArduinoCourse.ts` wires this to the page (modes `edit`, `recording`, `watch`, `try`) and `components/arduino/CoursePlayerBar.vue` is the player bar. Recordings and attempts are kept in IndexedDB (`course/store.ts`); publishing sends the recording and the voice in pieces (`course/upload.ts`, resumable) to the `recording` and `audio` files of the `courses` record, whose duration, chapters, checkpoints and parts the server copies from the recording (`server/utils/recording-summary.ts`), and `/arduino?course=<course id>` opens it. Checkpoints (`course/checkpoints.ts`) check the circuit, the program or the behaviour of the simulation, in the browser. Recording one chapter again is `course/retake.ts` (`replaceChapter`, pure and tested): the new take replaces the chapter's events, and where it ends in another state, joining events dated 1 ms after the next chapter's mark put the workshop back in the state the following events expect (including a simulation in progress); the following chapters are then marked `stale` for the author. The voice file may then hold several recordings one after the other, laid out by `recording.voice` and played by `course/voice.ts`; the voice that is no longer heard is then cut out of the file (`course/voice-trim.ts`, `tidyVoice`; WebM only, another format is kept whole and the author is told). Under 1024 px the page only watches courses (`smallScreen`, `watchOnly`): circuit and program share the screen, there is no taking control and the hidden simulation is not computed.

- **Lives.** An author teaches live from the workshop (`?live=<id>` for those who follow). The instructor's browser is the authority: it records a course as usual and each `CourseEvent` is also sent to the others, so the live ends as an ordinary recording, published with `type: 'live'` (shown as a replay). `app/composables/useArduinoLive.ts` holds both sides (a learner's `stance`: `follow`, `control`, `try`, `share`); `app/lib/arduino/live/` holds the messages (`protocol.ts`), their checks (`check.ts`), edits made at the same time by several people (`merge.ts`: whoever's montage is on show owns it, the others send steps and wait for its `ack`) and the voice (`voice.ts`, 16 kHz ADPCM packets, instructor only). The room limits what each connection sends and the size of the workshop it keeps: an event that makes the montage grow must be checked in `checkEvents`. A page handler that acts on the simulation must first call `course.live.forward(…)`, for when the workshop on screen is someone else's. The server side is a WebSocket (`server/api/live/[id]/socket.ts`) over rooms kept **in memory** (`server/utils/live-room.ts`, `live-hub.ts`): lives need a single instance of the site, and a restart ends them. Online the socket is on another host than the pages, so the browser first asks for a single-use ticket (`live/[id]/ticket.post.ts`). The `lives` collection keeps only the trace, and the lives announced for later (`status: 'planned'`, `starts`): starting one keeps its row, so its link stays the same (`WorkshopLiveForm`, `live-hub.ts`). A recording says itself that it was a live (`live`), and the server sets the `type` of the course from it. Named pointers are `ui:peer` events, so the replay has them too.

### The 3D workshop (`/design`)
Models printable parts, enclosures first: shapes added together or dug into one another, in millimetres. `montages`, `courses` and `lives` have a `workshop` (`arduino`, also when empty, or `design`): lists, sharing, quotas, reports and moderation are the same for both. The server sets a course's from the `kind` of its recording; `workshopPath` and `montagePath` (`app/utils/workshop.ts`) give the page to open.

- **Model.** `app/types/design.ts`: a flat list of `items` with an `id` and a `parent` (a group). `hole` digs into its group, `props.base` is a group's size when it was made. Rules in `lib/design/model.ts` (pure); `checkModel` / `checkItem` read an untrusted document, on the server too. Actions and undo are in `useDesignEditor.ts`.
- **Geometry.** `lib/design/kernel.ts` uses `manifold-3d` (WebAssembly), on the main thread, results cached by content: parts are always watertight. `DesignViewport.vue` draws with three.js and changes nothing itself: it emits `change`. `lib/design/export.ts` writes STL and 3MF.
- **Text, sketches, imported files.** `text` uses the outlines of one font (`lib/design/font/`, OFL) and `sketch` a closed outline of points (`lib/design/outline.ts`, edited in `DesignSketchPanel.vue`), both raised by the kernel. A `mesh` comes from an STL (`lib/design/mesh.ts`, `kernel.bring`: closed, 10 000 triangles at most, made lighter if needed). Its triangles are kept once in `model.meshes`, under a name made from their content; in a course they travel in the event that brings them (`m` of a patch) and the snapshots leave them out (`snapshotOf`). What is written on a part goes through the pre-sort (`designTexts`).
- **Templates.** `lib/design/templates.ts`: electronic parts at their real size, shown and never printed, with the openings they need. Their sources are in comments; what is `not confirmed` must be measured. `/design?parts=…` and `?montage=<id>` start from a circuit.
- **Courses.** `lib/design/course/` follows the Arduino engine with one reducer (`applyDesignEvent`) and no simulation, so playback never waits. A course can be saved as a file and brought back (`course/store.ts`), checked like a published one. It reuses the voice, the uploads, the player bar and the checkpoint panel of `/arduino`. `course/check.ts` holds the checks of events and states, run by the server.
- **Lives.** `lib/design/live/` has the merge (the last change of an object wins) and the checks. `useLiveRoom.ts` is the part common to both workshops (connection, people, questions, voice), used by `useArduinoLive.ts` and `useDesignLive.ts`; on the server the room is common and `live-bench.ts` holds what depends on the workshop.

## Conventions worth knowing
- A new route: its line in `ROUTES` of `tests/access/access.test.ts`, a size and a rate limit on what it accepts, and no write before the caller is identified.
- Anything a browser sends (recordings, montages, live messages) is hostile input, checked field by field on the server (`recording-summary.ts`, `lib/arduino/live/check.ts`).
- Security headers (CSP) are set in `nuxt.config.ts`, on built sites only: a new outside address (script, font, API) must be added there, and tried on a build.
- The GitHub repository is **public**: no secret, database or personal data in a commit.
