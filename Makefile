.PHONY: build build-frontend build-backend build-compiler \
	       dev dev-frontend dev-backend dev-compiler seed-backend seed-products \
	       test test-frontend test-backend \
	       deploy deploy-server deploy-pages deploy-setup smtp oauth promote backup-copy \
	       deploy-staging deploy-staging-setup staging-password \
	       clean clean-frontend clean-backend \
	       help

build: build-frontend build-backend build-compiler

build-frontend:
		cd frontend && yarn build

build-backend:
		cd backend && go build .

# Compilation service of the Arduino workshop: arduino-cli behind a small HTTP
# server (docker/arduino-compiler). The first build downloads the Arduino core.
build-compiler:
		docker build --progress=plain -t mrsedok/arduino-compiler ./docker/arduino-compiler/

# Runs it the way it is meant to run: unprivileged, on a read-only file system
# with a memory-backed /tmp, one CPU and 512 MB, reachable from this machine only.
# Docker cannot both publish a port and cut the outgoing network; in production
# the NetworkPolicy of docker/arduino-compiler/k8s.yaml does it.
dev-compiler:
		docker run --rm --name room-arduino-compiler \
			--read-only --tmpfs /tmp:rw,exec,nosuid,size=256m,uid=65534,gid=65534 \
			--cap-drop ALL --security-opt no-new-privileges \
			--memory 512m --memory-swap 512m --cpus 1 --pids-limit 256 \
			-p 127.0.0.1:8200:8200 \
			mrsedok/arduino-compiler

dev: dev-frontend dev-backend

dev-frontend:
		cd frontend && yarn dev

# The schema is applied by the Go migrations of backend/migrations when the
# server starts.
dev-backend:
		cd backend && go run . serve

# Signs in with the PocketBase administrator of frontend/.env.
seed-backend:
		set -a && . ./frontend/.env && set +a && cd backend && go run ./cmd/seed

seed-products:
		set -a && . ./frontend/.env && set +a && cd backend && go run ./cmd/seed products

test: test-frontend test-backend

test-frontend:
		cd frontend && yarn test

# Who may call each route: on a throwaway copy of the site, about 30 seconds.
test-access:
		cd frontend && yarn test:access

test-backend:
		cd backend && go vet ./... && go test ./...

# The pages are on Vercel, everything else on a VPS: see deploy/README.md.
deploy:
		$(MAKE) deploy-server
		$(MAKE) deploy-pages

deploy-server:
		deploy/deploy.sh server

deploy-pages:
		deploy/deploy.sh pages

deploy-setup:
		deploy/deploy.sh setup

# The staging copy: a version is tried there before `make deploy`.
deploy-staging:
		deploy/deploy.sh staging

deploy-staging-setup:
		deploy/deploy.sh staging-setup

staging-password:
		deploy/deploy.sh staging-password

# The commands below act on production; add INSTANCE=room-staging for the staging copy.
INSTANCE ?= room

# Brings the last nightly backup to this computer, encrypted with a passphrase it asks for.
backup-copy:
		deploy/deploy.sh backup

# Gives the administrator role to an account. The database is stopped meanwhile:
# a second process on its files can detach the write-ahead log of the first.
promote:
		ssh $(or $(ROOM_SERVER),mokkal-vps) 'systemctl stop $(INSTANCE)-site $(INSTANCE)-db; runuser -u $(INSTANCE)-db -- /opt/$(INSTANCE)/bin/room-backend promote $(MAIL) --dir /var/lib/$(INSTANCE)-db/pb_data; systemctl start $(INSTANCE)-db $(INSTANCE)-site'

# Sign-in with Google or GitHub: asks for the client secret.
#   make oauth PROVIDER=github CLIENT_ID=...
oauth:
		ssh -t $(or $(ROOM_SERVER),mokkal-vps) 'set -a; . /etc/$(INSTANCE)/site.env; /opt/$(INSTANCE)/node/bin/node /opt/$(INSTANCE)/bin/oauth.mjs $(PROVIDER) $(CLIENT_ID)'

# The Gmail account that sends the e-mails: asks for its app password.
smtp:
		ssh -t $(or $(ROOM_SERVER),mokkal-vps) 'set -a; . /etc/$(INSTANCE)/site.env; /opt/$(INSTANCE)/node/bin/node /opt/$(INSTANCE)/bin/smtp.mjs $(or $(MAIL),$(error MAIL=<gmail address> is missing))'

clean: clean-frontend

clean-frontend:
		rm -rf frontend/.nuxt

clean-backend:
		rm -rf pb_data

help:
	   @echo "Components:"
	   @echo " + frontend (Nuxt), backend (PocketBase), compiler (arduino-cli service)"
	   @echo "Available targets:"
	   @echo " + build: Build all components"
	   @echo " + build-<component>: Build a specific component (e.g., build-frontend)"
	   @echo " + dev: Start development servers for frontend and backend"
	   @echo " + dev-<component>: Start development server for a specific component"
	   @echo " + build-compiler: Build the compilation service of the Arduino workshop"
	   @echo " + dev-compiler: Run that service on http://127.0.0.1:8200 (needed by /arduino)"
	   @echo " + seed-backend: Seed the running PocketBase with sample accounts and courses (local only)"
	   @echo " + seed-products: Add the sample products of the shop, without touching those already there (local only)"
	   @echo " + test: Run tests for all components"
	   @echo " + test-<component>: Run tests for a specific component"
	   @echo " + deploy: Deploy the server (VPS) and the pages (Vercel), see deploy/README.md"
	   @echo " + deploy-staging: Deploy the staging copy, to try a version first"
	   @echo " + clean: Clean up build artifacts"
	   @echo " + help: Display this help message"
