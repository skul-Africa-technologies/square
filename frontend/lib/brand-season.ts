import brandAssets from "./brand-assets.generated.json";
export { brandAssets };

export type BrandSeason = "normal" | "christmas";
export type BrandAssets = typeof brandAssets;

export function resolveBrandSeason(
  date: Date = new Date(),
  override: string | undefined = process.env.NEXT_PUBLIC_SEASON_OVERRIDE,
): BrandSeason {
  if (override === "normal" || override === "christmas") return override;
  const month = date.getMonth();
  const day = date.getDate();
  return month === 11 || (month === 0 && day <= 5) ? "christmas" : "normal";
}

export function brandForSeason(season: BrandSeason) {
  return brandAssets[season];
}

export function iconVersionForSeason(season: BrandSeason) {
  return `${season}:${brandAssets[season].hash}`;
}

export function seasonIconNotificationsEnabled(
  value: string | undefined = process.env.NEXT_PUBLIC_SEASON_ICON_NOTIFY,
) {
  return value === "true";
}

export function seasonBootstrapScript() {
  const override = JSON.stringify(process.env.NEXT_PUBLIC_SEASON_OVERRIDE || "");
  const versions = JSON.stringify({
    normal: brandAssets.normal.hash,
    christmas: brandAssets.christmas.hash,
  });
  return `(()=>{const o=${override};const v=${versions};const d=new Date();const s=o==="normal"||o==="christmas"?o:(d.getMonth()===11||(d.getMonth()===0&&d.getDate()<=5)?"christmas":"normal");const b=${JSON.stringify(brandAssets)}[s];window.__squareSeason=s;const set=(q,h)=>document.querySelectorAll(q).forEach(e=>e.href=h);set("#square-favicon",b.icons.favicon);set("#square-favicon-32",b.icons.icon32);set("#square-apple-touch-icon",b.icons.appleTouch);set("#square-manifest","/manifest.webmanifest?season="+s);document.querySelectorAll("[data-square-splash]").forEach((e)=>{const i=Number(e.dataset.squareSplash);if(b.splash[i])e.href=b.splash[i]});window.__squareIconVersions=v;})();`;
}

export function syncBrandHeadLinks(season: BrandSeason) {
  const brand = brandAssets[season];
  const setHref = (selector: string, href: string) => {
    document.querySelectorAll<HTMLLinkElement>(selector).forEach((element) => {
      element.href = href;
    });
  };
  setHref("#square-favicon", brand.icons.favicon);
  setHref("#square-favicon-32", brand.icons.icon32);
  setHref("#square-apple-touch-icon", brand.icons.appleTouch);
  setHref("#square-manifest", `/manifest.webmanifest?season=${season}`);
  document.querySelectorAll<HTMLLinkElement>("[data-square-splash]").forEach((element) => {
    const index = Number(element.dataset.squareSplash);
    if (brand.splash[index]) element.href = brand.splash[index];
  });
  window.__squareSeason = season;
  window.dispatchEvent(new CustomEvent("square:season-change", { detail: season }));
}

declare global {
  interface Window {
    __squareSeason?: BrandSeason;
    __squareIconVersions?: Record<BrandSeason, string>;
  }
}
