# syntax=docker/dockerfile:1
# Front built by Node, served by the FastAPI app (one container, one port).

# ---- 1. frontend ----
FROM node:22-alpine AS web
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci --ignore-scripts
COPY frontend/ ./
RUN npm run build   # outputs to /src/backend/web/dist

# ---- 2. python dependencies ----
FROM python:3.12-slim AS deps
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /venv
COPY backend/requirements.txt .
RUN /venv/bin/pip install --require-hashes --only-binary :all: -r requirements.txt

# ---- 3. runtime ----
FROM python:3.12-slim
ENV PATH=/venv/bin:$PATH PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HOST=0.0.0.0 PORT=8080
WORKDIR /srv
COPY --from=deps /venv /venv
COPY backend/app ./app
COPY --from=web /src/backend/web/dist ./web/dist
USER 65534:65534
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD ["python", "-m", "app", "healthcheck"]
CMD ["python", "-m", "app"]
