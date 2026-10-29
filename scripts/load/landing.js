// Teste de carga da landing: muitos visitantes abrindo / e as fotos, enquanto uma sonda
// mede o /login (mesmo processo Next) para ver quanto a landing atrasa o portal.
//
// Rodar sem instalar nada:
//   docker run --rm -i --network <rede> -e BASE_URL=http://frontend:3000 \
//     grafana/k6:1.3.0 run - < scripts/load/landing.js
// Variáveis: BASE_URL (obrigatória), PEAK_VUS (padrão 200) e MODE:
//   ramp  (padrão) sobe até PEAK_VUS e segura, como um pico de visitas;
//   burst todos chegam de uma vez, uma visita cada, como logo depois de um deploy (cache frio).
// Nunca apontar para a produção em horário de uso: o portal é o mesmo container.
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = (__ENV.BASE_URL || "").replace(/\/+$/, "");
const PEAK_VUS = Number(__ENV.PEAK_VUS || 200);
const MODE = __ENV.MODE || "ramp";
// Larguras que o next/image aceita por padrão, do celular à tela retina grande.
const DEVICE_WIDTHS = [640, 750, 828, 1080, 1200, 1920, 2048, 3840];

if (!BASE_URL) throw new Error("BASE_URL is required, e.g. http://frontend:3000");

const VISITORS = {
  ramp: {
    executor: "ramping-vus",
    exec: "visitor",
    stages: [
      { duration: "20s", target: Math.round(PEAK_VUS / 4) },
      { duration: "20s", target: Math.round(PEAK_VUS / 2) },
      { duration: "20s", target: PEAK_VUS },
      { duration: "30s", target: PEAK_VUS },
      { duration: "10s", target: 0 },
    ],
  },
  burst: { executor: "per-vu-iterations", exec: "visitor", vus: PEAK_VUS, iterations: 1, maxDuration: "60s" },
};
if (!VISITORS[MODE]) throw new Error(`MODE must be one of: ${Object.keys(VISITORS).join(", ")}`);

export const options = {
  scenarios: {
    visitors: VISITORS[MODE],
    portal: {
      executor: "constant-arrival-rate",
      exec: "portalProbe",
      rate: 2,
      timeUnit: "1s",
      duration: MODE === "burst" ? "30s" : "100s",
      preAllocatedVUs: 20,
    },
  },
  thresholds: {
    "http_req_failed": ["rate<0.01"],
    "http_req_duration{page:landing}": ["p(95)<1000"],
    "http_req_duration{page:image}": ["p(95)<2000"],
    "http_req_duration{page:portal}": ["p(95)<500"],
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "max"],
};

// As fotos saem do HTML da própria landing, então o teste acompanha qualquer troca de arquivo.
export function setup() {
  const res = http.get(`${BASE_URL}/`);
  const urls = new Set();
  for (const match of res.body.matchAll(/\/_next\/image\?url=([^&"]+)/g)) urls.add(match[1]);
  if (urls.size === 0) throw new Error("No /_next/image URLs found on the landing page");
  return { images: [...urls] };
}

export function visitor({ images }) {
  const page = http.get(`${BASE_URL}/`, { tags: { page: "landing" } });
  check(page, { "landing 200": (r) => r.status === 200 });

  // Um visitante tem uma tela só; o navegador pede todas as fotos dela de uma vez.
  const width = DEVICE_WIDTHS[Math.floor(Math.random() * DEVICE_WIDTHS.length)];
  const responses = http.batch(images.map((url) => ["GET", `${BASE_URL}/_next/image?url=${url}&w=${width}&q=75`, null, {
    headers: { Accept: "image/avif,image/webp,image/*" },
    tags: { page: "image" },
  }]));
  for (const r of responses) check(r, { "image 200": (res) => res.status === 200 });

  sleep(1 + Math.random() * 2);
}

export function portalProbe() {
  const res = http.get(`${BASE_URL}/login`, { tags: { page: "portal" } });
  check(res, { "portal 200": (r) => r.status === 200 });
}
