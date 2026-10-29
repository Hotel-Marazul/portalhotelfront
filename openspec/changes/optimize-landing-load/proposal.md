## Why

A landing e o portal rodam no mesmo container `frontend`, na mesma VPS de 2 CPUs. Muita gente abrindo a landing de uma vez, principalmente logo depois de um deploy, pode deixar o portal lento para a recepção. O peso vem das fotos. O `next/image` gera uma versão WebP de cada foto para cada largura de tela, na primeira visita que pede aquela largura. Esse cache some a cada deploy e, pelo padrão do Next, expira a cada 4 horas. Além disso, as fontes são PNGs de cerca de 2 MB, e a prévia de link (OpenGraph) é servida crua, sem passar pelo `next/image`.

## What Changes

- Um teste de carga em k6 (`scripts/load/landing.js`) abre a landing e as fotos em vários tamanhos e mede o `/login` ao mesmo tempo, para ver quanto a landing atrasa o portal.
- As fotos usadas na landing passam de PNG (~2 MB) para JPEG (~250 KB), com a mesma resolução. A imagem de prévia de link (OpenGraph) também vira JPEG.
- O cache de imagens do Next fica num volume do Docker e sobrevive ao deploy.
- As imagens otimizadas ficam válidas por 30 dias (`images.minimumCacheTTL`), já que a foto só muda com um deploy novo.

## Capabilities

### New Capabilities

- `landing-load`: a landing aguenta visitas em massa sem atrasar o portal.

### Modified Capabilities

(nenhuma)

## Impact

- **Frontend:** `public/hotel/tratadas/`, `src/components/landing/landing-content.ts`, `src/app/page.tsx`, `next.config.ts`, `Dockerfile`.
- **Infra:** `docker-compose.prod.yaml` (volume `frontend-image-cache`).
- **Scripts:** `scripts/load/landing.js`, que roda pela imagem `grafana/k6`, sem instalar nada.
- Fora do escopo: CDN, deploy na VPS e apagar fotos que não são usadas.
