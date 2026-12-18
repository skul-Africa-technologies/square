"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { showInfoToast } from "@/lib/errors";
import { CommunitySettingsPage } from "@/features/communities/CommunitySettingsPage";

export default function ClusterSettingsSectionRoute({ params }: { params: Promise<{ community: string; section: string }> }) {
  const router = useRouter();
  const [slug, setSlug] = useState("");
  const [section, setSection] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      const resolved = await params;
      setSlug(resolved.community);
      setSection(resolved.section);
      setReady(true);
    })();
  }, [params]);

  const { data: detail, isLoading } = useQuery({
    queryKey: ["community", slug],
    queryFn: () => api.getCommunity(slug),
    enabled: ready && !!slug,
  });

  useEffect(() => {
    if (!ready || isLoading || !detail?.community) return;
    const role = detail.community.role;
    if (role !== "owner" && role !== "admin") {
      showInfoToast("Only cluster owners and admins can open settings.");
      router.replace(`/c/${slug}`);
    }
  }, [ready, isLoading, detail, slug, router]);

  if (!ready || isLoading || !detail?.community) {
    return null;
  }

  const role = detail.community.role;
  if (role !== "owner" && role !== "admin") {
    return null;
  }

  return (
    <CommunitySettingsPage
      community={detail.community}
      section={section}
      onClose={() => router.push(`/c/${slug}`)}
    />
  );
}
