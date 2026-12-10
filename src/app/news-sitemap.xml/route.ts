import { getAllPublishedArticles } from "@/services/public/article.public.service";
import { siteConfig } from "@/config/site";

export const dynamic = "force-dynamic";

const NEWS_SITEMAP_DAYS = 2;
const MAX_NEWS_URLS = 1000;

const SITE_URL = siteConfig.url.replace(/\/+$/, "");

export async function GET() {
  const articles = await getAllPublishedArticles();

  const now = Date.now();

  const newsAgeLimit =
    NEWS_SITEMAP_DAYS * 24 * 60 * 60 * 1000;

  const validArticles = articles
    .filter((article) => article.slug && article.title)
    .map((article) => {
      const date = article.createdAt
        ? new Date(article.createdAt)
        : null;

      const publishedTime =
        date && !Number.isNaN(date.getTime())
          ? date.getTime()
          : null;

      return {
        ...article,
        publishedTime,
      };
    })
    .sort(
      (a, b) =>
        (b.publishedTime ?? 0) -
        (a.publishedTime ?? 0)
    );

  const uniqueArticles = Array.from(
    new Map(
      validArticles.map((article) => [
        article.slug,
        article,
      ])
    ).values()
  ).slice(0, MAX_NEWS_URLS);

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset
  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
  xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"
>
${uniqueArticles
  .map((article) => {
    const articleUrl =
      `${SITE_URL}/news/${encodeURIComponent(article.slug)}`;

    const isRecent =
      article.publishedTime !== null &&
      article.publishedTime <= now &&
      now - article.publishedTime <= newsAgeLimit;

    const newsMetadata = isRecent
      ? `
    <news:news>
      <news:publication>
        <news:name>${escapeXml(siteConfig.name)}</news:name>
        <news:language>hi</news:language>
      </news:publication>
      <news:publication_date>${new Date(
        article.publishedTime!
      ).toISOString()}</news:publication_date>
      <news:title>${escapeXml(article.title)}</news:title>
    </news:news>`
      : "";

    return `  <url>
    <loc>${escapeXml(articleUrl)}</loc>${newsMetadata}
  </url>`;
  })
  .join("\n")}
</urlset>`;

  return new Response(xml, {
    headers: {
      "Content-Type":
        "application/xml; charset=utf-8",

      "Cache-Control":
        "public, s-maxage=60, stale-while-revalidate=60",
    },
  });
}

function escapeXml(value: string) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}