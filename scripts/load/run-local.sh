#!/usr/bin/env bash
# Sobe o frontend de produção limitado a 2 CPUs (igual à VPS), com cache frio, e roda o k6.
# Uso: scripts/load/run-local.sh <tag-da-imagem> <ramp|burst> [PEAK_VUS] [volume-do-cache]
# Com volume-do-cache, as fotos otimizadas de uma rodada anterior sobrevivem, como no deploy de produção.
# A imagem sai de: docker build -t marazul-frontend-load:<tag> --build-arg NEXT_PUBLIC_API_URL=http://localhost:5000 frontend
set -euo pipefail
TAG=${1:?image tag}; MODE=${2:?ramp or burst}; VUS=${3:-200}; CACHE_VOLUME=${4:-}
cd "$(dirname "$0")/../.."

docker network create marazul-load >/dev/null 2>&1 || true
docker rm -f frontend-load >/dev/null 2>&1 || true
docker run -d --name frontend-load --network marazul-load --network-alias frontend \
  --cpus=2 -m 8g -e SITE_URL=https://example.test \
  ${CACHE_VOLUME:+-v "$CACHE_VOLUME:/app/.next/cache/images"} "marazul-frontend-load:$TAG" >/dev/null
until docker run --rm --network marazul-load curlimages/curl:8.11.1 -sf -o /dev/null http://frontend:3000/login; do sleep 1; done

docker run --rm -i --network marazul-load -e BASE_URL=http://frontend:3000 -e MODE="$MODE" -e PEAK_VUS="$VUS" \
  grafana/k6:1.3.0 run --quiet - < scripts/load/landing.js
