import type { Metadata } from "next";
import HotelLanding from "../components/landing/HotelLanding";

const siteUrl = process.env.SITE_URL;

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: "Hotel Marazul | Há 30 anos, o verão da família em Curumim",
  description: "Há 30 anos recebendo famílias em Curumim, RS, a três quadras do mar. Quatro categorias de apartamentos, piscinas, espaço kids e café da manhã.",
  openGraph: {
    title: "Hotel Marazul — Curumim, RS",
    description: "Dias leves. Boas lembranças. Conheça o seu próximo descanso em Curumim.",
    ...(siteUrl ? { images: [{ url: "/hotel/tratadas/piscina-v2.jpg", width: 1448, height: 1086, alt: "Piscinas do Hotel Marazul" }] } : {}),
    locale: "pt_BR",
    type: "website",
  },
};

export default function Home() {
  return <HotelLanding />;
}
