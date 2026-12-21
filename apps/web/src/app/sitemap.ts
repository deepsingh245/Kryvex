import type { MetadataRoute } from "next";
import { getSiteOrigin, isProductionSite } from "@/lib/siteUrl";

export default function sitemap(): MetadataRoute.Sitemap {
  if (!isProductionSite()) return [];

  return [{ url: `${getSiteOrigin()}/welcome` }];
}
