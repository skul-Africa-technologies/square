import type { Metadata, Viewport } from "next";
import { Kaushan_Script } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { Providers } from "./providers";
import brandAssets from "@/lib/brand-assets.generated.json";
import { resolveBrandSeason, seasonBootstrapScript } from "@/lib/brand-season";

const kaushan = Kaushan_Script({ subsets: ["latin"], weight: "400", variable: "--font-kaushan", display: "swap" });

export const metadata: Metadata = {
  title: "Square",
  description: "Discord for campus builders, where doing things is rewarded and visible",
  openGraph: {
    title: "Square",
    description: "Discord for campus builders, where doing things is rewarded and visible",
    type: "website",
    images: [{ url: brandAssets.normal.ogImage, width: 1200, height: 630, alt: "Square" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Square",
    description: "Discord for campus builders, where doing things is rewarded and visible",
    images: [brandAssets.normal.ogImage],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0B0D0B" },
    { media: "(prefers-color-scheme: light)", color: "#0B0D0B" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${kaushan.variable}`} style={{ height: "100dvh", overflow: "hidden" }} data-square-season={resolveBrandSeason()}>
      <head>
        <Script id="square-season-bootstrap" strategy="beforeInteractive">
          {seasonBootstrapScript()}
        </Script>
        <link id="square-favicon" rel="icon" href={brandAssets.normal.icons.favicon} />
        <link id="square-favicon-32" rel="icon" sizes="32x32" type="image/png" href={brandAssets.normal.icons.icon32} />
        <link id="square-apple-touch-icon" rel="apple-touch-icon" href={brandAssets.normal.icons.appleTouch} />
        <link id="square-manifest" rel="manifest" href="/manifest.webmanifest?season=normal" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Square" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <link data-square-splash="0" rel="apple-touch-startup-image" href={brandAssets.normal.splash[0]} media="(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)" />
        <link data-square-splash="1" rel="apple-touch-startup-image" href={brandAssets.normal.splash[1]} media="(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3)" />
        <link data-square-splash="2" rel="apple-touch-startup-image" href={brandAssets.normal.splash[2]} media="(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3)" />
        <link data-square-splash="3" rel="apple-touch-startup-image" href={brandAssets.normal.splash[3]} media="(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3)" />
        <link data-square-splash="4" rel="apple-touch-startup-image" href={brandAssets.normal.splash[4]} media="(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3)" />
        <link data-square-splash="5" rel="apple-touch-startup-image" href={brandAssets.normal.splash[5]} media="(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3)" />
        <link data-square-splash="6" rel="apple-touch-startup-image" href={brandAssets.normal.splash[6]} media="(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3)" />
        <link data-square-splash="7" rel="apple-touch-startup-image" href={brandAssets.normal.splash[7]} media="(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2)" />
        <link data-square-splash="8" rel="apple-touch-startup-image" href={brandAssets.normal.splash[8]} media="(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2)" />
        <Script src="/install-prompt.js" strategy="beforeInteractive" />
      </head>
      <body className="bg-bg text-text" style={{ height: "100dvh", overflow: "hidden" }}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
