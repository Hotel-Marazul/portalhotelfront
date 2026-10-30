# Imagem de produção do frontend (Next standalone). NEXT_PUBLIC_* entram no build.
FROM node:22-slim AS build
WORKDIR /app
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_HOTEL_TIMEZONE=America/Sao_Paulo
# A landing é gerada no build: sem o domínio aqui, ela sai sem imagem de compartilhamento.
ARG SITE_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    SITE_URL=$SITE_URL \
    NEXT_PUBLIC_HOTEL_TIMEZONE=$NEXT_PUBLIC_HOTEL_TIMEZONE \
    NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# Cache das fotos otimizadas. Existe na imagem com dono node para o volume do compose herdar o dono.
RUN mkdir -p .next/cache/images && chown -R node:node .next/cache
USER node
EXPOSE 3000
CMD ["node", "server.js"]
