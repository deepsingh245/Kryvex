import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { generateMetadata } from "@/app/welcome/page";
import { getSiteOrigin, isProductionSite } from "./siteUrl";

afterEach(() => vi.unstubAllEnvs());

describe("public search routes", () => {
  it("publishes only /welcome on the production origin", () => {
    vi.stubEnv("CONTEXT", "production");
    vi.stubEnv("BRANCH", "prod");
    vi.stubEnv("SITE_URL", "https://kryvex.example");

    expect(isProductionSite()).toBe(true);
    expect(sitemap()).toEqual([{ url: "https://kryvex.example/welcome" }]);
    expect(generateMetadata()).toMatchObject({
      robots: { index: true, follow: true },
      alternates: { canonical: "https://kryvex.example/welcome" },
      openGraph: { url: "https://kryvex.example/welcome" },
    });
    // No Disallow: crawlers must reach other pages to read their noindex.
    expect(robots()).toEqual({
      rules: { userAgent: "*", allow: "/" },
      sitemap: "https://kryvex.example/sitemap.xml",
    });
  });

  it("blocks previews even when Netlify provides the production URL", () => {
    vi.stubEnv("CONTEXT", "deploy-preview");
    vi.stubEnv("BRANCH", "dev");
    vi.stubEnv("SITE_URL", "");
    vi.stubEnv("URL", "https://kryvex.example");

    expect(getSiteOrigin()).toBe("https://kryvex.example");
    expect(isProductionSite()).toBe(false);
    expect(generateMetadata()).toMatchObject({
      robots: { index: false, follow: false },
    });
    expect(sitemap()).toEqual([]);
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });

  it("fails closed when the configured URL is not a secure origin", () => {
    vi.stubEnv("CONTEXT", "production");
    vi.stubEnv("BRANCH", "prod");
    vi.stubEnv("SITE_URL", "https://kryvex.example/other?secret=x");

    expect(getSiteOrigin()).toBeNull();
    expect(isProductionSite()).toBe(false);
    expect(sitemap()).toEqual([]);
  });

  it("blocks a staging site even if Netlify calls its context production", () => {
    vi.stubEnv("CONTEXT", "production");
    vi.stubEnv("BRANCH", "main");
    vi.stubEnv("SITE_URL", "https://kryvex.example");

    expect(isProductionSite()).toBe(false);
    expect(sitemap()).toEqual([]);
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });
});
