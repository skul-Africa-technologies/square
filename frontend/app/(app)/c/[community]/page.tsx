"use client";

import { use, useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import CommunityAssetsPage from "@/features/communities/CommunityAssetsPage";

export default function CommunityPage({ params }: { params: Promise<{ community: string }> }) {
  const { community } = use(params);
  const router = useRouter();
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useLayoutEffect(() => {
    const desktop = typeof window !== "undefined" && window.innerWidth >= 768;
    setIsDesktop(desktop);
    if (desktop) {
      try {
        const stored = localStorage.getItem("square:lastAsset");
        const map = stored ? JSON.parse(stored) : {};
        const target = map[community] || "general";
        router.replace(`/c/${community}/${target}`);
      } catch {
        router.replace(`/c/${community}/general`);
      }
    }
  }, [community, router]);

  if (isDesktop === null) return null;
  if (isDesktop) return null;
  return <CommunityAssetsPage community={community} />;
}