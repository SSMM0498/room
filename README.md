<div align="center">

# rOOm

**An online electronics school: replay a course inside a real Arduino simulator, then take control.**

[![License: MIT + NO CLAUDE](https://img.shields.io/badge/License-MIT%20%2B%20NO%20CLAUDE-yellow.svg)](./LICENSE)

</div>

---

> **Status:** free beta in preparation. See [`roadmap.md`](./roadmap.md) for what is built and planned, and [`tasks.todo`](./tasks.todo) for the task in progress.

## How it works

A course is not a video. The instructor builds a circuit, writes the program and runs it in the workshop while speaking; rOOm records each action as a dated event, next to the voice. On playback the workshop rebuilds itself action by action. The learner can stop anywhere, take control of a copy, and has to act at each checkpoint.

The program is really compiled by `arduino-cli`, then runs on an ATmega328P emulated in the browser.

- **Workshop:** Arduino Uno, breadboard, components, C++ or blocks, serial monitor, electrical warnings
- **Courses:** chapters, checkpoints, attempts and progress saved on the account
- **Lives:** teach in real time, give control to a learner, publish the session as a course
- **Catalog and Community:** official courses, paths, tutorials, shared montages, comments, reports
- **Shop:** kits and components (orders without online payment for now)
- **Administration:** review queue, reports, users, catalog, orders, log

## Components

| Component | Path | Stack | Role |
|-----------|------|-------|------|
| **frontend** | `frontend/` | Nuxt 4 · Vue 3 | The pages, and the API (`server/api/`), which checks every right |
| **backend** | `backend/` | PocketBase (Go) | Accounts, data and files. Closed to everyone but the API |
| **arduino-compiler** | `docker/arduino-compiler/` | Go · arduino-cli | Compiles the sketches, isolated in a container |

The data model is drawn in [`exports/schema/schema.png`](./exports/schema/schema.png).

## Getting started

**You need:** Node.js 22.22.3+ or 24.15+, [Yarn 1](https://classic.yarnpkg.com/), Go 1.27+ (an older Go downloads it by itself), and Docker for the compilation service.

```bash
# 1. Settings: choose the e-mail and password of the PocketBase superuser
cp frontend/.env.example frontend/.env

# 2. Create that superuser with the same values
(cd backend && go run . superuser upsert <e-mail> <password>)

# 3. Dependencies, and the compilation service (the first build is long)
(cd frontend && yarn install)
make build-compiler
```

Then, each in its own terminal:

```bash
make dev-backend     # database, on :8090 (its schema is created at the first start)
make dev-frontend    # site, on http://localhost:5555
make dev-compiler    # compilation, on :8200
```

`make seed-backend` adds sample accounts and courses (local only: their passwords are public). To name an administrator, stop the backend, then `cd backend && go run . promote <e-mail>`.

`yarn dev` only answers this computer. To try the site on a phone, use `yarn dev --host 0.0.0.0`, on a network you trust.

## Tests

| Command | What it checks |
|---------|----------------|
| `cd frontend && yarn test` | Simulator, courses, lives and rules of the school |
| `make test-access` | Who may call each API route |
| `make test-backend` | The database is closed to direct access |

## Going online

Pages on Vercel; API, lives, database and compiler on a VPS: `make deploy`, described in [`deploy/README.md`](./deploy/README.md).

## Repository layout

```
frontend/   the site: app/ (pages, workshop), server/ (API), shared/, tests/
backend/    PocketBase, its migrations and the sample data
docker/     the Arduino compilation service
deploy/     installation and deployment scripts
exports/    diagram of the data model
mockups/    design studies
```

## License

[MIT + NO CLAUDE (MITNC-1.0)](./LICENSE): the rights of the MIT license for everyone except Anthropic, its affiliates and its systems, Claude included.
