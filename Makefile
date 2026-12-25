.PHONY: build build-frontend build-backend build-compiler \
	       dev dev-frontend dev-backend dev-compiler seed-backend seed-products \
	       test test-frontend test-backend \
	       deploy deploy-backend deploy-compiler \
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

deploy: deploy-backend deploy-compiler

deploy-backend:
		kubectl apply -f kubernetes/deployments/backend.yaml
		kubectl apply -f kubernetes/services/backend.yaml

deploy-compiler:
		docker push mrsedok/arduino-compiler:latest
		kubectl apply -f docker/arduino-compiler/k8s.yaml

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
	   @echo " + deploy: Deploy the backend and the compilation service"
	   @echo " + clean: Clean up build artifacts"
	   @echo " + help: Display this help message"
