import type { Metadata, Viewport } from "next";
import HotelLanding from "../components/landing/HotelLanding";
import { GOOGLE_REVIEWS_URL } from "../components/landing/landing-content";

// Precisa existir no build: a página é gerada estática e o Dockerfile repassa o valor.
const siteUrl = process.env.SITE_URL;
const description = "Há 30 anos recebendo famílias em Curumim, RS, a três quadras do mar. Quatro categorias de apartamentos, piscinas, espaço kids e café da manhã.";
const shareImage = "/hotel/tratadas/piscina-v2.jpg";

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: "Hotel Marazul | Há 30 anos, o verão da família em Curumim",
  description,
  alternates: siteUrl ? { canonical: "/" } : undefined,
  openGraph: {
    title: "Hotel Marazul — Curumim, RS",
    description: "Há 30 anos recebendo famílias em Curumim, a três quadras do mar. Fale com a gente pelo WhatsApp.",
    ...(siteUrl ? { url: "/", images: [{ url: shareImage, width: 1448, height: 1086, alt: "Piscinas do Hotel Marazul" }] } : {}),
    locale: "pt_BR",
    type: "website",
    siteName: "Hotel Marazul",
  },
};

// Barra do navegador no celular na mesma cor de areia do cabeçalho; a landing não tem tema escuro.
// viewport-fit=cover libera env(safe-area-inset-*): o botão flutuante sobe acima da barrinha do iPhone.
export const viewport: Viewport = { themeColor: "#f7f3ea", viewportFit: "cover" };

// Dados para o Google entender a página como hotel (endereço, horários, comodidades).
const hotelSchema = {
  "@context": "https://schema.org",
  "@type": "Hotel",
  name: "Hotel Marazul",
  description,
  ...(siteUrl ? { url: siteUrl, image: new URL(shareImage, siteUrl).toString() } : {}),
  telephone: "+55 51 98218-0262",
  address: {
    "@type": "PostalAddress",
    streetAddress: "Avenida Aimoré, 250",
    addressLocality: "Capão da Canoa",
    addressRegion: "RS",
    addressCountry: "BR",
  },
  geo: { "@type": "GeoCoordinates", latitude: -29.6245758, longitude: -49.9389035 },
  hasMap: GOOGLE_REVIEWS_URL,
  checkinTime: "14:00",
  checkoutTime: "12:00",
  amenityFeature: ["Piscina", "Piscina infantil", "Espaço kids", "Sala de jogos", "Café da manhã", "Wi-Fi", "Estacionamento gratuito", "Ar-condicionado"]
    .map(name => ({ "@type": "LocationFeatureSpecification", name, value: true })),
};

export default function Home() {
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(hotelSchema).replace(/</g, "\\u003c") }} />
    <HotelLanding />
  </>;
}
