import type { MetadataRoute } from "next";

const siteUrl = process.env.SITE_URL;

export default function sitemap(): MetadataRoute.Sitemap {
  return siteUrl ? [{ url: `${siteUrl}/`, changeFrequency: "monthly", priority: 1 }] : [];
}
