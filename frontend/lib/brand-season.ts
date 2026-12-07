import brandAssets from "./brand-assets.generated.json";
import { resolveSeasonId, SEASONS } from "./seasons";
export { brandAssets };

export type BrandSeason = "normal" | "christmas";
export type BrandAssets = typeof brandAssets;

export function resolveBrandSeason(
  date: Date = new Date(),
  override: string | undefined = process.env.NEXT_PUBLIC_SEASON_OVERRIDE,
): BrandSeason {
  return resolveSeasonId(date, override) === "christmas" ? "christmas" : "normal";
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
  const seasons = JSON.stringify(SEASONS.map(({ id, start, end }) => ({ id, start, end })));
  const versions = JSON.stringify({
    normal: brandAssets.normal.hash,
    christmas: brandAssets.christmas.hash,
  });
  return `(()=>{const o=${override};const rules=${seasons};const v=${versions};const d=new Date();const key=(x)=>String(x.getMonth()+1).padStart(2,"0")+"-"+String(x.getDate()).padStart(2,"0");const active=(x,a,b)=>a<=b?x>=a&&x<=b:x>=a||x<=b;const id=o==="off"||o==="normal"?null:o&&o!=="auto"?(rules.some(r=>r.id===o)?o:null):(rules.find(r=>active(key(d),r.start,r.end))||{}).id||null;const s=id==="christmas"?"christmas":"normal";const b=${JSON.stringify(brandAssets)}[s];window.__squareSeason=s;document.documentElement.dataset.squareSeason=id||"normal";const set=(q,h)=>document.querySelectorAll(q).forEach(e=>e.href=h);set("#square-favicon",b.icons.favicon);set("#square-favicon-32",b.icons.icon32);set("#square-apple-touch-icon",b.icons.appleTouch);set("#square-manifest","/manifest.webmanifest?season="+s);document.querySelectorAll("[data-square-splash]").forEach((e)=>{const i=Number(e.dataset.squareSplash);if(b.splash[i])e.href=b.splash[i]});window.__squareIconVersions=v;})();`;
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
  document.documentElement.dataset.squareSeason = season;
  window.dispatchEvent(new CustomEvent("square:season-change", { detail: season }));
}

declare global {
  interface Window {
    __squareSeason?: BrandSeason;
    __squareIconVersions?: Record<BrandSeason, string>;
  }
}
