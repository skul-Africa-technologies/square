"use client";

import { use, useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import CommunityAssetsPage from "@/features/communities/CommunityAssetsPage";
import { ClusterAccessProvider } from "@/lib/cluster-access";

export default function ClusterPreviewRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const router = useRouter();
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useLayoutEffect(() => {
    const desktop = typeof window !== "undefined" && window.innerWidth >= 768;
    setIsDesktop(desktop);
    if (desktop) {
      router.replace(`/explore/${slug}/general`);
    }
  }, [slug, router]);

  if (isDesktop === null) return null;
  if (isDesktop) return null;
  return (
    <ClusterAccessProvider value="preview">
      <CommunityAssetsPage community={slug} />
    </ClusterAccessProvider>
  );
}