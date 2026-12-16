import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    { buildId: process.env.NEXT_PUBLIC_APP_VERSION || "development" },
    { headers: { "Cache-Control": "no-cache, no-store, must-revalidate" } },
  );
}