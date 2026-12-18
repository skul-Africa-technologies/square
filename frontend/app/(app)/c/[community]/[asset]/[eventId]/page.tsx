"use client";

import { use } from "react";
import { EventDetail } from "@/features/events/EventDetail";

export default function EventDetailPage({ params }: { params: Promise<{ community: string; asset: string; eventId: string }> }) {
  const { community, asset, eventId } = use(params);
  return <EventDetail community={community} asset={asset} eventId={eventId} />;
}