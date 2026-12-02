import type { Metadata, Viewport } from "next";
import { Kaushan_Script } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

const kaushan = Kaushan_Script({ subsets: ["latin"], weight: "400", variable: "--font-kaushan", display: "swap" });

export const metadata: Metadata = {
  title: "Square",
  description: "Discord for campus builders, where doing things is rewarded and visible",
  icons: {
    icon: "/logo-mark.png",
    shortcut: "/logo-mark.png",
    apple: "/logo-mark.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${kaushan.variable}`} style={{ height: "100dvh", overflow: "hidden" }}>
      <body className="bg-bg text-text" style={{ height: "100dvh", overflow: "hidden" }}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
