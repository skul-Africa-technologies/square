"use client";

import { useParams } from "next/navigation";
import { getRank } from "@square/shared";
import dynamic from "next/dynamic";
const RankUpCard = dynamic(() => import("@/components/rank/RankUpCard").then((m) => m.RankUpCard), { ssr: false });

export default function DevRankCardPage() {
  const params = useParams<{ rank: string }>();
  const rank = params?.rank ?? "";
  if (process.env.NODE_ENV === "production") return null;
  if (!getRank(rank)) return <div>Unknown rank</div>;
  return (
    <div className="min-h-screen bg-[#0B0D0B] p-6">
      <RankUpCard rankKey={rank} username="preview-user" onClose={() => {}} />
    </div>
  );
}
