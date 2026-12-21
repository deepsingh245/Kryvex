import type { Metadata } from "next";
import { MarketingHome } from "@/components/marketing/MarketingHome";
import { getSiteOrigin, isProductionSite } from "@/lib/siteUrl";

const title = "Kryvex | Encrypted Password Manager & Private Vault";
const description =
  "Keep passwords, secure notes, recovery codes and encrypted files together in a searchable private vault. Kryvex encrypts your content on your device.";

export function generateMetadata(): Metadata {
  const origin = getSiteOrigin();
  const publicUrl = origin && isProductionSite() ? `${origin}/welcome` : null;

  return {
    title,
    description,
    robots: { index: Boolean(publicUrl), follow: Boolean(publicUrl) },
    ...(publicUrl && {
      alternates: { canonical: publicUrl },
      openGraph: {
        type: "website",
        url: publicUrl,
        siteName: "Kryvex",
        title,
        description,
        images: [
          {
            url: `${origin}/marketing/kryvex-vault-hero.png`,
            width: 1536,
            height: 960,
            alt: "Kryvex encrypted vault demo with sample items",
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        images: [`${origin}/marketing/kryvex-vault-hero.png`],
      },
    }),
  };
}

/**
 * Public marketing home and signed-out entry point. Reached either directly
 * or through the SIGNED_OUT redirect from the authenticated vault shell.
 */
export default function WelcomePage() {
  const origin = getSiteOrigin();
  const publicUrl = origin && isProductionSite() ? `${origin}/welcome` : null;
  const structuredData = publicUrl
    ? {
        "@context": "https://schema.org",
        "@type": "WebApplication",
        name: "Kryvex",
        url: publicUrl,
        applicationCategory: "SecurityApplication",
        operatingSystem: "Web browser",
        description,
      }
    : null;

  return (
    <>
      {structuredData && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
          }}
        />
      )}
      <MarketingHome />
    </>
  );
}
