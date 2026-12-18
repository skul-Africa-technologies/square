"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";

function downloadIcs(event: any) {
  const start = new Date(event.starts_at ?? event.startsAt).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const end = new Date(event.ends_at ?? event.endsAt ?? event.starts_at ?? event.startsAt).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    `UID:${event.id}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${String(event.title ?? "Event").replace(/\n/g, " ")}`,
    `DESCRIPTION:${String(event.description ?? "").replace(/\n/g, " ")}`,
    `LOCATION:${String(event.place ?? "").replace(/\n/g, " ")}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const blob = new Blob([body], { type: "text/calendar" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${event.title || "event"}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}

export function EventDetail({ community, asset, eventId }: { community: string; asset: string; eventId: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [rsvpState, setRsvpState] = useState<"going" | "interested" | "not_going">("going");
  const { data: communityDetail } = useQuery({ queryKey: ["community", community], queryFn: () => api.getCommunity(community) });
  const assetDetail = communityDetail?.assets?.find((item) => item.slug === asset);
  const myRole = communityDetail?.community?.role ?? null;
  const canManage = myRole === "owner" || myRole === "admin";
  const { data: eventsData, isLoading, isError, refetch } = useQuery({
    queryKey: ["events", community, asset],
    queryFn: () => api.listEvents(assetDetail!.id),
    enabled: !!assetDetail,
  });
  const event = (eventsData?.items ?? []).find((item: any) => String(item.id) === eventId) as any;

  const rsvp = useMutation({
    mutationFn: () => api.rsvpEvent(eventId, rsvpState),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["events", community, asset] }),
  });
  const cancel = useMutation({
    mutationFn: () => api.cancelEvent(eventId),
    onSuccess: () => router.push(`/c/${community}/${asset}`),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteEvent(eventId),
    onSuccess: () => router.push(`/c/${community}/${asset}`),
  });

  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (isLoading || !communityDetail) return <div className="p-6">Loading event…</div>;
  if (isError) return <div className="p-6">Could not load event. <button type="button" className="text-blue-strong underline" onClick={() => void refetch()}>Retry</button></div>;
  if (!event) return <div className="p-6">Event not found.</div>;

  return (
    <div className="mx-auto max-w-2xl p-4 space-y-4">
      <button type="button" onClick={() => router.back()} className="text-sm text-muted hover:text-text">Back</button>
      <h1 className="font-heading text-2xl font-semibold">{event.title}</h1>
      <p className="text-sm text-muted">{new Date(event.starts_at ?? event.startsAt).toLocaleString()}</p>
      {(event.ends_at ?? event.endsAt) && <p className="text-sm text-muted">Ends {new Date(event.ends_at ?? event.endsAt).toLocaleString()}</p>}
      {event.place && <p className="text-sm text-muted">{event.place}</p>}
      {(event.online_url ?? event.onlineUrl) && <a className="text-sm text-blue-strong underline" href={event.online_url ?? event.onlineUrl} target="_blank" rel="noopener noreferrer">Online</a>}
      {event.description && <p className="text-sm">{event.description}</p>}
      <div className="flex flex-wrap gap-2">
        <select value={rsvpState} onChange={(e) => setRsvpState(e.target.value as any)} className="h-10 rounded-lg border border-border bg-bg px-3 text-sm text-text">
          <option value="going">Going</option>
          <option value="interested">Interested</option>
          <option value="not_going">Not going</option>
        </select>
        <Button onClick={() => rsvp.mutate()} disabled={rsvp.isPending}>RSVP</Button>
        <Button variant="secondary" onClick={() => downloadIcs(event)}>Add to calendar (.ics)</Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {canManage && <Button variant="secondary" onClick={() => router.push(`/c/${community}/${asset}/${eventId}/edit`)}>Edit event</Button>}
        {canManage && <Button variant="secondary" onClick={() => setConfirmCancel(true)} disabled={cancel.isPending}>Cancel event</Button>}
        {canManage && <Button variant="secondary" onClick={() => setConfirmDelete(true)} disabled={remove.isPending}>Delete event</Button>}
      </div>
      {confirmCancel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-panel p-5">
            <h2 className="font-heading text-base font-semibold">Cancel this event?</h2>
            <p className="mt-2 text-sm text-muted">Attendees will be notified that the event is cancelled.</p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirmCancel(false)}>Keep event</Button>
              <Button onClick={() => { setConfirmCancel(false); cancel.mutate(); }} disabled={cancel.isPending}>Cancel event</Button>
            </div>
          </div>
        </div>
      )}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-panel p-5">
            <h2 className="font-heading text-base font-semibold">Delete this event?</h2>
            <p className="mt-2 text-sm text-muted">This cannot be undone.</p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirmDelete(false)}>Keep event</Button>
              <Button onClick={() => { setConfirmDelete(false); remove.mutate(); }} disabled={remove.isPending}>Delete event</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}