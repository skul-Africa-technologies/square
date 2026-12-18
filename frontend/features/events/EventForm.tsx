"use client";

function toLocalInput(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import clsx from "clsx";

export function EventForm({ community, asset, assetId, eventId }: { community: string; asset: string; assetId: string; eventId?: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: eventsData } = useQuery({
    queryKey: ["events", community, asset],
    queryFn: () => api.listEvents(assetId),
    enabled: !!eventId,
  });
  const existingEvent = eventId ? ((eventsData?.items ?? []).find((item: any) => String(item.id) === eventId) as any) : null;
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [timezone, setTimezone] = useState("Africa/Lagos");
  const [place, setPlace] = useState("");
  const [onlineUrl, setOnlineUrl] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [populated, setPopulated] = useState(false);
  useEffect(() => {
    if (!existingEvent || populated) return;
    setTitle(String(existingEvent.title ?? ""));
    const starts = existingEvent.starts_at ?? existingEvent.startsAt;
    if (starts) setStartsAt(toLocalInput(starts));
    const ends = existingEvent.ends_at ?? existingEvent.endsAt;
    if (ends) setEndsAt(toLocalInput(ends));
    setTimezone(String(existingEvent.timezone ?? "Africa/Lagos"));
    setPlace(String(existingEvent.place ?? ""));
    setOnlineUrl(String(existingEvent.online_url ?? existingEvent.onlineUrl ?? ""));
    setDescription(String(existingEvent.description ?? ""));
    setPopulated(true);
  }, [existingEvent, populated]);

  const save = useMutation({
    mutationFn: async () => {
      const data = {
        title: title.trim(),
        startsAt: new Date(startsAt).toISOString(),
        ...(endsAt ? { endsAt: new Date(endsAt).toISOString() } : {}),
        timezone,
        ...(place.trim() ? { place: place.trim() } : {}),
        ...(onlineUrl.trim() ? { onlineUrl: onlineUrl.trim() } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
      };
      if (eventId) return api.updateEvent(eventId, data);
      return api.createEvent(assetId, data);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["events", community, asset] });
      router.push(`/c/${community}/${asset}`);
    },
    onError: (cause) => setError(cause instanceof Error ? cause.message : "Could not save event."),
  });

  const valid = title.trim().length > 0 && startsAt.length > 0 && (!endsAt || new Date(endsAt) > new Date(startsAt));

  return (
    <div className="mx-auto max-w-2xl p-4 space-y-4">
      <h1 className="font-heading text-xl font-semibold">{eventId ? "Edit event" : "Create event"}</h1>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <label className="block space-y-1">
        <span className="text-sm font-medium">Title</span>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Starts</span>
        <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="h-10 w-full rounded-lg border border-border bg-bg px-3 text-sm text-text" />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Ends (optional)</span>
        <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className="h-10 w-full rounded-lg border border-border bg-bg px-3 text-sm text-text" />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Timezone</span>
        <Input value={timezone} onChange={(e) => setTimezone(e.target.value)} />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Place</span>
        <Input value={place} onChange={(e) => setPlace(e.target.value)} maxLength={200} />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Online URL</span>
        <Input value={onlineUrl} onChange={(e) => setOnlineUrl(e.target.value)} />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Description</span>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} className="min-h-24 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text" />
      </label>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => router.back()}>Back</Button>
        <Button disabled={!valid || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save event"}</Button>
      </div>
    </div>
  );
}