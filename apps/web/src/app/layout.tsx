import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { ServiceWorkerRegistrar } from "@/components/layout/ServiceWorkerRegistrar";
import { ThemedToaster } from "@/components/layout/ThemedToaster";
import { THEME_CHROME_COLORS, THEME_INIT_SCRIPT } from "@/config/theme.config";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { VaultProvider } from "@/providers/VaultProvider";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Kryvex",
  description:
    "Your private vault for passwords, credentials, and sensitive information.",
  manifest: "/manifest.webmanifest",
  // iOS can't recolor its status bar per theme; "default" keeps content out
  // from under it (black-translucent would need safe-area padding on every
  // page and shows white status text on the light theme).
  appleWebApp: { capable: true, title: "Kryvex", statusBarStyle: "default" },
};

// theme-color is intentionally NOT set here: it's a single <meta> in <head>
// below that THEME_INIT_SCRIPT and ThemeProvider retarget to the resolved
// theme, so an explicit Light/Dark choice wins over the OS setting.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Lets the app paint edge to edge; layouts pad with env(safe-area-inset-*).
  viewportFit: "cover",
  // Keyboard shrinks the layout viewport, so fixed bars and focused inputs
  // stay visible instead of being covered.
  interactiveWidget: "resizes-content",
  colorScheme: "light dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Must precede the init script, which retargets it before paint. */}
        <meta name="theme-color" content={THEME_CHROME_COLORS.dark} />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <ThemeProvider>
          <VaultProvider>{children}</VaultProvider>
          <ThemedToaster />
        </ThemeProvider>
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
