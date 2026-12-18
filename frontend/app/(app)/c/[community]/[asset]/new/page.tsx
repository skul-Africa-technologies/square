"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { EventForm } from "@/features/events/EventForm";

import { use } from "react";

export default function NewEventPage({ params }: { params: Promise<{ community: string; asset: string }> }) {
  const { community, asset } = use(params);
  const { data } = useQuery({ queryKey: ["community", community], queryFn: () => api.getCommunity(community) });
  const assetDetail = data?.assets?.find((item) => item.slug === asset);
  if (!assetDetail) return <div className="p-6">Loading…</div>;
  return <EventForm community={community} asset={asset} assetId={assetDetail.id} />;
}