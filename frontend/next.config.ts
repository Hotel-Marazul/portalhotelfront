import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";
// Em produção a API é a mesma origem (app.hotelmarazul.com/api); em dev é outra porta.
const apiOrigin = (process.env.NEXT_PUBLIC_API_URL?.trim() || "http://localhost:5000").replace(/\/+$/, "");

// O App Router estático precisa dos scripts inline de hidratação. Mantemos essa
// exceção explícita, mas bloqueamos outras violações em produção. Em desenvolvimento
// a política apenas relata, para não interromper HMR e as ferramentas do Next.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProduction ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${apiOrigin}`,
  `media-src 'self' blob: ${apiOrigin}`,
  `connect-src 'self' ${apiOrigin}`,
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: isProduction ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(isProduction ? [{ key: "Strict-Transport-Security", value: "max-age=63072000" }] : []),
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",
  images: {
    // As fotos só mudam com deploy e o cache fica num volume; o padrão (4 h) refaria tudo à toa.
    // A chave do cache é o nome do arquivo, não o conteúdo: foto nova vai com nome novo.
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
