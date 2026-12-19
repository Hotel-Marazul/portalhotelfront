import type { MetadataRoute } from "next";

const siteUrl = process.env.SITE_URL;

// Só a landing interessa à busca; o portal fica atrás do login.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/login", "/dashboard", "/gestao", "/reservas", "/cliente", "/quarto", "/categoria", "/whatsapp", "/assinar", "/ficha"] },
    ...(siteUrl ? { sitemap: `${siteUrl}/sitemap.xml` } : {}),
  };
}
