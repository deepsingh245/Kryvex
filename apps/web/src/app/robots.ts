import type { MetadataRoute } from "next";
import { getSiteOrigin, isProductionSite } from "@/lib/siteUrl";

export default function robots(): MetadataRoute.Robots {
  if (!isProductionSite()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }

  // Production allows crawling everywhere so crawlers can read each page's
  // noindex tag (the root layout's default; only /welcome opts in). A
  // Disallow would hide that tag, and linked pages such as /sign-in could
  // then be listed as bare URLs.
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${getSiteOrigin()}/sitemap.xml`,
  };
}
