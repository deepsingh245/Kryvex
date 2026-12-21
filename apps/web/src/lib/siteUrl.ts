/** Netlify sets URL to the production site's origin in every deploy context. */
export function getSiteOrigin(): string | null {
  const configured = process.env.SITE_URL || process.env.URL;
  if (!configured) return null;

  try {
    const url = new URL(configured);
    if (
      url.protocol !== "https:" ||
      url.pathname !== "/" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

/** Only the production deploy of the prod branch may advertise public URLs. */
export function isProductionSite(): boolean {
  return (
    process.env.CONTEXT === "production" &&
    process.env.BRANCH === "prod" &&
    getSiteOrigin() !== null
  );
}
