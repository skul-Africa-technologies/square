import { NextRequest, NextResponse } from "next/server";
import { resolveBrandSeason, type BrandSeason } from "@/lib/brand-season";
import { createBrandManifest } from "@/lib/brand-manifest";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  const requested = request.nextUrl.searchParams.get("season");
  const season: BrandSeason =
    requested === "normal" || requested === "christmas"
      ? requested
      : resolveBrandSeason();
  const manifestUrl = new URL("/manifest.webmanifest", request.nextUrl.origin).toString();
  return NextResponse.json(createBrandManifest(season, manifestUrl), {
    headers: {
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Content-Type": "application/manifest+json; charset=utf-8",
    },
  });
}
