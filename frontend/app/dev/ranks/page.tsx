import { notFound } from "next/navigation";
import { RANKS } from "@square/shared";
import { Username } from "@/components/ui/Username";

const backgrounds = ["#0B0D0B", "#101410", "#121A16"];
const sizes = [13, 15, 18, 24];

export default function RankGalleryPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className="h-dvh overflow-auto bg-bg p-6 text-text">
      <h1 className="mb-5 text-xl font-semibold">Username rank styles</h1>
      <div className="space-y-4">
        {RANKS.map((rank) => (
          <section key={rank.key} className="grid grid-cols-3 gap-2">
            {backgrounds.map((background) => (
              <div key={background} className="flex min-h-20 flex-wrap items-center gap-4 rounded-lg p-3" style={{ backgroundColor: background }}>
                {sizes.map((size) => (
                  <Username key={size} username="victory-gray" rank={rank.key} size={size} />
                ))}
              </div>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
  
}
