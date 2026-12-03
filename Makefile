.PHONY: dev api web build test cover lint docker size run clean

# Run API (:8080) and Vite dev server (:5173, proxies /api and /mcp) together
dev:
	@$(MAKE) -j2 api web

api:
	cd backend && go run .

web:
	cd frontend && npm run dev

# Production build: one static binary with the frontend embedded
build:
	cd frontend && npm ci && npm run build
	cd backend && CGO_ENABLED=0 go build -trimpath -gcflags=all=-l -ldflags="-s -w -buildid=" -o ../bin/app .
	@ls -lh bin/app

run: build
	./bin/app

test:
	cd backend && go vet ./... && go test -race -coverprofile=coverage.out ./...
	cd backend && go tool cover -func=coverage.out | tail -1

cover: test
	cd backend && go tool cover -html=coverage.out -o coverage.html

lint:
	cd backend && test -z "$$(gofmt -l .)" || (gofmt -l . && exit 1)
	cd frontend && npm run lint

docker:
	docker build -t ndi-2026 .

size: docker
	@docker image inspect ndi-2026 --format 'Image size: {{.Size}} bytes'
	@docker image ls ndi-2026

clean:
	rm -rf bin backend/coverage.* frontend/node_modules
	find backend/web/dist -mindepth 1 ! -name .gitkeep -delete
