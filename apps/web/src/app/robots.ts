import type { MetadataRoute } from "next";
import { getSiteOrigin, isProductionSite } from "@/lib/siteUrl";

export default function robots(): MetadataRoute.Robots {
  if (!isProductionSite()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/welcome",
      disallow: [
        "/sign-in",
        "/sign-up",
        "/unlock",
        "/recover",
        "/item",
        "/profile",
        "/settings",
        "/generator",
        "/conflicts",
        "/import",
        "/sidebar",
      ],
    },
    sitemap: `${getSiteOrigin()}/sitemap.xml`,
  };
}
