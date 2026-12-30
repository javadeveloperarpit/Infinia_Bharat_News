import type { MetadataRoute } from "next";

import { siteConfig } from "@/config/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",

      allow: "/",

      disallow: [
        "/admin/",
        "/api/",
        "/login"
      ],
    },

    sitemap: [
  `${siteConfig.url}/bhakti-sitemap.xml`,
  `${siteConfig.url}/sitemap.xml`,
  `${siteConfig.url}/news-sitemap.xml`,
],
  };
}