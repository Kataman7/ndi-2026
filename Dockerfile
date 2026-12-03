# syntax=docker/dockerfile:1
# Défi « Le dRAMe de la pénurie » : smallest possible image.
# Front built by Node, embedded into a static Go binary, compressed with UPX,
# shipped on `scratch` (no shell, no libc, no OS = nothing to download at runtime).

# ---- 1. frontend ----
FROM node:22-alpine AS web
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build   # outputs to /src/backend/web/dist

# ---- 2. backend ----
FROM golang:1.24-alpine AS build
RUN apk add --no-cache upx
WORKDIR /src/backend
COPY backend/go.mod ./
RUN go mod download
COPY backend/ ./
COPY --from=web /src/backend/web/dist ./web/dist
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -gcflags=all=-l -ldflags="-s -w -buildid=" -o /app . \
 && upx --best --lzma /app

# ---- 3. runtime ----
FROM scratch
COPY --from=build /app /app
USER 65534:65534
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD ["/app", "healthcheck"]
ENTRYPOINT ["/app"]
