## 1. Medir antes

- [x] 1.1 Criar `scripts/load/landing.js` (k6): visitantes abrem `/` e as fotos em larguras variadas, e uma sonda mede `/login` em paralelo; verificar que roda pela imagem `grafana/k6`.
- [x] 1.2 Rodar contra o build de produção local limitado a 2 CPUs, com o cache frio, e anotar o p95 e os erros em `results.md`.

## 2. Otimizar

- [x] 2.1 Converter as fotos referenciadas em `tratadas/` para JPEG e atualizar as referências e a imagem OpenGraph; verificar o build e conferir a qualidade visual.
- [x] 2.2 Persistir `/app/.next/cache/images` em volume com dono `node` e subir `minimumCacheTTL` para 30 dias; verificar que o cache é gravado e sobrevive à recriação do container.

## 3. Medir depois

- [x] 3.1 Rodar o mesmo teste e anotar o antes e depois em `results.md`.
