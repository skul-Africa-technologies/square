"use client";

import { notFound } from "next/navigation";
import dynamic from "next/dynamic";
import { useState, useEffect, useRef } from "react";
import { R } from "@/components/rank/RankUpCard";

const RankUpCard = dynamic(() => import("@/components/rank/RankUpCard").then((m) => m.RankUpCard), { ssr: false });

export default function DevRankCardsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const [cur, setCur] = useState(0);
  const [rm, setRm] = useState(false);
  const [playAll, setPlayAll] = useState(false);
  const [token, setToken] = useState(0);
  const [visible, setVisible] = useState(true);
  const allTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopAll = () => {
    if (allTimer.current) { clearTimeout(allTimer.current); allTimer.current = null; }
    setPlayAll(false);
  };

  const replay = () => {
    stopAll();
    setVisible(true);
    setToken((t) => t + 1);
  };
  const pick = (i: number) => {
    stopAll();
    setVisible(true);
    setCur(i);
    setToken((t) => t + 1);
  };

  useEffect(() => {
    if (!playAll) return;
    let i = cur;
    const step = () => {
      setCur(i % R.length);
      setToken((t) => t + 1);
      i++;
      allTimer.current = setTimeout(step, (R[(i - 1) % R.length].t ?? 1) >= 4 ? 8000 : 6000);
    };
    step();
    return () => { if (allTimer.current) clearTimeout(allTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playAll]);

  return (
    <div className="min-h-screen bg-[#0B0D0B] p-4 text-[#F5F7F2]">
      <h1 className="mb-2 text-xl font-bold" style={{ fontFamily: "Space Grotesk, sans-serif" }}>Rank-up cards</h1>
      <p className="mb-4 max-w-2xl text-sm text-[#7f8c85]">Dev gallery. Pick a rank, replay, play all.</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {R.map((r, i) => (
          <button
            key={r.n}
            onClick={() => pick(i)}
            className="flex items-center gap-2 rounded-[10px] border px-3 py-2 text-sm"
            style={{
              background: cur === i ? `color-mix(in srgb, ${r.c} 16%, #101410)` : "#18211c",
              borderColor: cur === i ? `color-mix(in srgb, ${r.c} 70%, transparent)` : "#222c27",
            }}
          >
            <span style={{ fontFamily: "Kaushan Script, cursive", color: r.c, fontSize: 16 }}>{r.n}</span>
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button onClick={replay} className="h-10 rounded-[10px] bg-[#38c0ff] px-4 text-sm font-semibold text-[#06141c]">Replay</button>
        <button onClick={() => (playAll ? stopAll() : setPlayAll(true))} className="h-10 rounded-[10px] border border-[#222c27] bg-[#18211c] px-4 text-sm font-semibold text-[#F5F7F2]">
          {playAll ? "Stop" : "Play all ranks"}
        </button>
        <label className="ml-2 flex cursor-pointer items-center gap-2 text-sm text-[#7f8c85]">
          <span className={`relative h-6 w-10 rounded-full transition-colors ${rm ? "bg-[#38c0ff]" : "bg-[#222c27]"}`}>
            <span className={`absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all ${rm ? "left-[18px] bg-[#06141c]" : "left-[3px] bg-[#7f8c85]"}`} />
          </span>
          Reduced motion
          <input type="checkbox" className="sr-only" checked={rm} onChange={(e) => { setRm(e.target.checked); setToken((t) => t + 1); }} />
        </label>
      </div>
      <div className="mx-auto max-w-md">
        {visible ? (
          <RankUpCard key={`${cur}-${token}`} rankKey={R[cur].n.toLowerCase()} username="preview-user" reducedMotion={rm} onClose={() => setVisible(false)} />
        ) : (
          <button onClick={() => setVisible(true)} className="h-10 rounded-[10px] bg-[#38c0ff] px-4 text-sm font-semibold text-[#06141c]">Show card</button>
        )}
      </div>
    </div>
  );
}
