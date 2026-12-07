import { brandForSeason, type BrandSeason } from "./brand-season";

export function createBrandManifest(season: BrandSeason, manifestUrl?: string) {
  const { icons } = brandForSeason(season);
  return {
    id: "/",
    name: "Square",
    short_name: "Square",
    description: "Your campus, connected.",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    ...(manifestUrl
      ? {
          related_applications: [{ platform: "webapp", url: manifestUrl }],
          prefer_related_applications: false,
        }
      : {}),
    orientation: "portrait",
    theme_color: "#0B0D0B",
    background_color: "#0B0D0B",
    lang: "en",
    icons: [
      { src: icons.icon192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: icons.icon512, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: icons.maskable512, sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: icons.monochrome512, sizes: "512x512", type: "image/png", purpose: "monochrome" },
    ],
  };
}
