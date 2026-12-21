import { notFound } from "next/navigation";
import { RANKS } from "@square/shared";
import Link from "next/link";

export default function DevRankCardsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="min-h-screen bg-[#0B0D0B] p-6 text-[#F5F7F2]">
      <h1 className="font-heading mb-6 text-2xl font-bold">Rank card previews (dev)</h1>
      <ul className="space-y-2">
        {RANKS.map((rank) => (
          <li key={rank.key}>
            <Link className="text-[#38c0ff] underline" href={`/dev/rank-card/${rank.key}`}>
              {rank.name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
