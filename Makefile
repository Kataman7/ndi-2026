.PHONY: setup dev api web build test cover lint fmt docker size run clean

PY := backend/.venv/bin/python

# One-time: commit hook (REGLES_EQUIPE.md), Python venv with dev tools, front dependencies
setup:
	git config core.hooksPath .githooks
	python3 -m venv backend/.venv
	$(PY) -m pip install -q -r backend/requirements-dev.txt
	cd frontend && npm ci

# API (:8080, auto-reload) + Vite dev server (:5173, proxies /api and /mcp) together
dev:
	@$(MAKE) -j2 api web

api:
	cd backend && .venv/bin/uvicorn app.main:create_app --factory --reload --port 8080

web:
	cd frontend && npm run dev

# Production build: front built into backend/web/dist, served by FastAPI
build:
	cd frontend && npm ci && npm run build

run: build
	cd backend && .venv/bin/python -m app

# Same commands as CI and the Toyota pipeline (pytest-cov -> Cobertura, Vitest -> LCOV)
test:
	cd backend && .venv/bin/pytest --cov --cov-report=term --cov-report=xml:coverage.xml
	cd frontend && npm run coverage

cover:
	cd backend && .venv/bin/pytest --cov --cov-report=html && echo "open backend/htmlcov/index.html"

lint:
	cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check .
	cd frontend && npm run lint

fmt:
	cd backend && .venv/bin/ruff format . && .venv/bin/ruff check --fix .

docker:
	docker build -t ndi-2026 .

size: docker
	@docker image inspect ndi-2026 --format 'Image size: {{.Size}} bytes'

clean:
	rm -rf backend/.venv backend/htmlcov backend/.coverage backend/coverage.xml backend/web/dist frontend/node_modules frontend/coverage
