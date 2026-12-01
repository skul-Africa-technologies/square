"use client";

import { Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { ProfileView } from "@/features/profile/ProfileView";

function OwnProfile() {
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api.me(), staleTime: 30_000 });
  if (!me) return <div className="p-6 text-sm text-muted">Loading…</div>;
  return <ProfileView username={me.username} mode="own" />;
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted">Loading…</div>}>
      <OwnProfile />
    </Suspense>
  );
}