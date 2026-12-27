# syntax=docker/dockerfile:1

FROM --platform=$BUILDPLATFORM node:24-alpine AS frontend-builder

WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY frontend/ ./
RUN npm run build

# Release builds supply the verified CI artifact as the web-dist named context.
FROM scratch AS web-dist
COPY --from=frontend-builder /src/frontend/dist /

FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS backend-builder

WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download

COPY backend/ ./
ARG TARGETOS
ARG TARGETARCH
ARG VERSION=dev
RUN --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=${TARGETOS:-linux} GOARCH=${TARGETARCH:-amd64} \
    go build -trimpath -ldflags="-s -w -X llmstudio/backend/internal/httpapi.appVersion=${VERSION}" -o /out/llmstudio ./cmd/server

FROM alpine:3.25

LABEL org.opencontainers.image.title="LLMStudio" \
      org.opencontainers.image.description="Personal AI Chat workbench with pluggable Go gateway and React Web UI" \
      org.opencontainers.image.source="https://github.com/Evan-1777/LLMStudio"

RUN apk add --no-cache ca-certificates tzdata bash \
  && addgroup -g 10001 -S llmstudio \
  && adduser -u 10001 -S -G llmstudio -H -h /app llmstudio \
  && mkdir -p /app/web /data \
  && chown 10001:10001 /app /data

COPY --from=backend-builder /out/llmstudio /usr/local/bin/llmstudio
COPY --from=web-dist / /app/web/

ENV LLMSTUDIO_PORT=8080 \
    LLMSTUDIO_DB_PATH=/data/llmstudio.db \
    LLMSTUDIO_STATIC_DIR=/app/web

WORKDIR /app
USER 10001:10001

EXPOSE 8080
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]

ENTRYPOINT ["/usr/local/bin/llmstudio"]
