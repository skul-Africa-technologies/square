"use client";

import { use } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { EventForm } from "@/features/events/EventForm";

export default function EditEventPage({ params }: { params: Promise<{ community: string; asset: string; eventId: string }> }) {
  const { community, asset, eventId } = use(params);
  const { data } = useQuery({ queryKey: ["community", community], queryFn: () => api.getCommunity(community) });
  const assetDetail = data?.assets?.find((item) => item.slug === asset);
  if (!assetDetail) return <div className="p-6">Loading…</div>;
  return <EventForm community={community} asset={asset} assetId={assetDetail.id} eventId={eventId} />;
}