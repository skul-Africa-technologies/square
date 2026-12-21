"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { showSuccessToast } from "@/lib/errors";
import clsx from "clsx";

function pad(n: number) { return String(n).padStart(2, "0"); }

function nextFullHour() {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

function toLocalDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function toLocalTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

type Draft = {
  title: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  timezone: string;
  place: string;
  onlineUrl: string;
  description: string;
};

function draftKey(assetId: string, eventId?: string) {
  return `square:event-draft:${assetId}:${eventId || "new"}`;
}

function loadDraft(assetId: string, eventId?: string): Draft {
  const def = nextFullHour();
  const base: Draft = {
    title: "",
    startDate: toLocalDate(def.toISOString()),
    startTime: toLocalTime(def.toISOString()),
    endDate: "",
    endTime: "",
    timezone: typeof Intl !== "undefined" ? (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC") : "UTC",
    place: "",
    onlineUrl: "",
    description: "",
  };
  try {
    const raw = window.sessionStorage.getItem(draftKey(assetId, eventId));
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<Draft>;
    return {
      title: typeof parsed.title === "string" ? parsed.title : base.title,
      startDate: typeof parsed.startDate === "string" ? parsed.startDate : base.startDate,
      startTime: typeof parsed.startTime === "string" ? parsed.startTime : base.startTime,
      endDate: typeof parsed.endDate === "string" ? parsed.endDate : base.endDate,
      endTime: typeof parsed.endTime === "string" ? parsed.endTime : base.endTime,
      timezone: typeof parsed.timezone === "string" ? parsed.timezone : base.timezone,
      place: typeof parsed.place === "string" ? parsed.place : base.place,
      onlineUrl: typeof parsed.onlineUrl === "string" ? parsed.onlineUrl : base.onlineUrl,
      description: typeof parsed.description === "string" ? parsed.description : base.description,
    };
  } catch {
    return base;
  }
}

const TZ_LIST = (typeof Intl !== "undefined" && typeof (Intl as any).supportedValuesOf === "function")
  ? (Intl as any).supportedValuesOf("timeZone") as string[]
  : ["UTC", "Africa/Lagos", "America/New_York", "Europe/London"];

const inputCls = "h-11 w-full rounded-[10px] border border-border bg-bg px-3 text-sm text-text outline-none focus:border-[#38c0ff] focus:ring-2 focus:ring-[#38c0ff]/20 md:h-10";

export function EventForm({ community, asset, assetId, eventId }: { community: string; asset: string; assetId: string; eventId?: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: eventsData } = useQuery({
    queryKey: ["events", community, asset],
    queryFn: () => api.listEvents(assetId),
    enabled: !!eventId,
  });
  const existingEvent = eventId ? ((eventsData?.items ?? []).find((item: any) => String(item.id) === eventId) as any) : null;

  const initial = loadDraft(assetId, eventId);
  const [draft, setDraft] = useState<Draft>(() => initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [populated, setPopulated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tzOpen, setTzOpen] = useState(false);
  const [tzQuery, setTzQuery] = useState("");
  const [savingGuard, setSavingGuard] = useState(false);

  const titleRef = useRef<HTMLInputElement>(null);
  const startsDateRef = useRef<HTMLInputElement>(null);
  const onlineUrlRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!existingEvent || populated) return;
    const starts = existingEvent.starts_at ?? existingEvent.startsAt;
    const ends = existingEvent.ends_at ?? existingEvent.endsAt;
    setDraft((d) => ({
      ...d,
      title: String(existingEvent.title ?? d.title),
      startDate: starts ? toLocalDate(starts) : d.startDate,
      startTime: starts ? toLocalTime(starts) : d.startTime,
      endDate: ends ? toLocalDate(ends) : "",
      endTime: ends ? toLocalTime(ends) : "",
      timezone: String(existingEvent.timezone ?? d.timezone),
      place: String(existingEvent.place ?? ""),
      onlineUrl: String(existingEvent.online_url ?? existingEvent.onlineUrl ?? ""),
      description: String(existingEvent.description ?? ""),
    }));
    setPopulated(true);
  }, [existingEvent, populated]);

  useEffect(() => {
    try { window.sessionStorage.setItem(draftKey(assetId, eventId), JSON.stringify(draft)); } catch {}
  }, [assetId, eventId, draft]);

  useEffect(() => {
    const el = descRef.current;
    if (!el) return;
    el.style.height = "auto";
    const max = 200;
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
  }, [draft.description]);

  useEffect(() => {
    if (!tzOpen) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") setTzOpen(false); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [tzOpen]);

  const filteredTz = TZ_LIST.filter((t) => t.toLowerCase().includes(tzQuery.toLowerCase())).slice(0, 50);

  function validate(): { ok: boolean; first?: string } {
    const e: Record<string, string> = {};
    if (!draft.title.trim()) e.title = "Title is required.";
    if (draft.title.trim().length > 80) e.title = "Title must be 80 characters or fewer.";
    if (!draft.startDate) e.starts = "Start date is required.";
    if (!draft.startTime) e.starts = e.starts || "Start time is required.";
    if (draft.endDate || draft.endTime) {
      const s = new Date(`${draft.startDate}T${draft.startTime}`);
      const eDate = draft.endDate || draft.startDate;
      const eTime = draft.endTime || draft.startTime;
      const en = new Date(`${eDate}T${eTime}`);
      if (!Number.isNaN(en.getTime()) && !Number.isNaN(s.getTime()) && en <= s) {
        e.ends = "End must be after start.";
      }
    }
    if (draft.onlineUrl.trim()) {
      try {
        const u = new URL(draft.onlineUrl.trim());
        if (u.protocol !== "https:") e.onlineUrl = "URL must be an https link.";
      } catch {
        e.onlineUrl = "Enter a valid https URL.";
      }
    }
    setErrors(e);
    const first = ["title", "starts", "ends", "onlineUrl"].find((k) => e[k]);
    return { ok: Object.keys(e).length === 0, first };
  }

  const save = useMutation({
    mutationFn: async () => {
      const startsAt = new Date(`${draft.startDate}T${draft.startTime}`).toISOString();
      const data: any = {
        title: draft.title.trim(),
        startsAt,
        timezone: draft.timezone,
        ...(draft.endDate || draft.endTime ? { endsAt: new Date(`${draft.endDate || draft.startDate}T${draft.endTime || draft.startTime}`).toISOString() } : {}),
        ...(draft.place.trim() ? { place: draft.place.trim() } : {}),
        ...(draft.onlineUrl.trim() ? { onlineUrl: draft.onlineUrl.trim() } : {}),
        ...(draft.description.trim() ? { description: draft.description.trim() } : {}),
      };
      if (eventId) return api.updateEvent(eventId, data);
      return api.createEvent(assetId, data);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["events", community, asset] });
      try { window.sessionStorage.removeItem(draftKey(assetId, eventId)); } catch {}
      showSuccessToast(eventId ? "Event updated" : "Event created");
      router.push(`/c/${community}/${asset}`);
    },
    onError: (cause) => setErrors((e) => ({ ...e, _form: cause instanceof Error ? cause.message : "Could not save event." })),
  });

  function handleCreate() {
    if (savingGuard || save.isPending) return;
    const { ok, first } = validate();
    if (!ok) {
      const refMap: Record<string, React.RefObject<any>> = {
        title: titleRef,
        starts: startsDateRef,
        onlineUrl: onlineUrlRef,
      };
      const r = refMap[first || "title"];
      const el = r?.current;
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        requestAnimationFrame(() => el.focus?.());
      }
      return;
    }
    setSavingGuard(true);
    save.mutate(undefined, { onSettled: () => setSavingGuard(false) });
  }

  const title = eventId ? "Edit event" : "Create event";
  const buttonLabel = eventId ? "Save event" : "Create event";

  return (
    <OverlayPortal>
      <div className="fixed inset-0 z-50 flex flex-col bg-bg" role="dialog" aria-modal="true" aria-label={title}>
        <header className="flex shrink-0 items-center gap-2 border-b border-[rgba(255,255,255,0.08)] bg-[#101410] px-3 py-2">
          <button type="button" onClick={() => router.back()} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text">
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <h2 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h2>
          <button type="button" onClick={() => router.back()} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text">
            <span aria-hidden="true" className="text-lg">×</span>
          </button>
        </header>

        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          <div className="mx-auto w-full max-w-[560px] space-y-4">
            <label className="block">
              <span className="flex items-center justify-between text-[13px] font-medium text-text">
                <span>Title</span>
                <span className="text-muted">{draft.title.length} / 80</span>
              </span>
              <input
                ref={titleRef}
                value={draft.title}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value.slice(0, 80) }))}
                maxLength={80}
                className={clsx(inputCls, "mt-1")}
                aria-label="Title"
              />
              {errors.title && <p className="mt-1 text-sm text-red-400">{errors.title}</p>}
            </label>

            <div>
              <span className="text-[13px] font-medium text-text">Starts</span>
              <div className="mt-1 flex gap-2">
                <input
                  ref={startsDateRef}
                  type="date"
                  value={draft.startDate}
                  onChange={(e) => setDraft((d) => ({ ...d, startDate: e.target.value }))}
                  className={clsx(inputCls, "flex-1")}
                  aria-label="Start date"
                />
                <input
                  type="time"
                  value={draft.startTime}
                  onChange={(e) => setDraft((d) => ({ ...d, startTime: e.target.value }))}
                  className={clsx(inputCls, "w-32")}
                  aria-label="Start time"
                />
              </div>
              {errors.starts && <p className="mt-1 text-sm text-red-400">{errors.starts}</p>}
            </div>

            <div>
              <span className="text-[13px] font-medium text-text">Ends (optional)</span>
              <div className="mt-1 flex gap-2">
                <input
                  type="date"
                  value={draft.endDate}
                  onChange={(e) => setDraft((d) => ({ ...d, endDate: e.target.value }))}
                  className={clsx(inputCls, "flex-1")}
                  aria-label="End date"
                />
                <input
                  type="time"
                  value={draft.endTime}
                  onChange={(e) => setDraft((d) => ({ ...d, endTime: e.target.value }))}
                  className={clsx(inputCls, "w-32")}
                  aria-label="End time"
                />
              </div>
              {errors.ends && <p className="mt-1 text-sm text-red-400">{errors.ends}</p>}
            </div>

            <div className="relative">
              <span className="text-[13px] font-medium text-text">Timezone</span>
              <button
                type="button"
                onClick={() => setTzOpen((v) => !v)}
                className={clsx(inputCls, "mt-1 flex items-center justify-between text-left")}
                aria-label="Timezone"
              >
                <span>{draft.timezone}</span>
                <span className="text-muted">▾</span>
              </button>
              {tzOpen && (
                <div className="absolute z-50 mt-1 w-full rounded-[10px] border border-border bg-panel shadow-lg">
                  <div className="p-2">
                    <input
                      value={tzQuery}
                      onChange={(e) => setTzQuery(e.target.value)}
                      placeholder="Search timezone"
                      className={clsx(inputCls, "h-9")}
                      aria-label="Search timezone"
                    />
                  </div>
                  <div className="max-h-60 overflow-y-auto">
                    {filteredTz.map((tz) => (
                      <button
                        key={tz}
                        type="button"
                        onClick={() => { setDraft((d) => ({ ...d, timezone: tz })); setTzOpen(false); setTzQuery(""); }}
                        className={clsx("block w-full px-3 py-2 text-left text-sm hover:bg-surface", tz === draft.timezone && "bg-surface-hi")}
                      >
                        {tz}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <label className="block">
              <span className="text-[13px] font-medium text-text">Place</span>
              <input
                value={draft.place}
                onChange={(e) => setDraft((d) => ({ ...d, place: e.target.value }))}
                maxLength={200}
                className={clsx(inputCls, "mt-1")}
                aria-label="Place"
              />
            </label>

            <label className="block">
              <span className="text-[13px] font-medium text-text">Online URL</span>
              <input
                ref={onlineUrlRef}
                value={draft.onlineUrl}
                onChange={(e) => setDraft((d) => ({ ...d, onlineUrl: e.target.value }))}
                className={clsx(inputCls, "mt-1")}
                aria-label="Online URL"
              />
              {errors.onlineUrl && <p className="mt-1 text-sm text-red-400">{errors.onlineUrl}</p>}
            </label>

            <label className="block">
              <span className="flex items-center justify-between text-[13px] font-medium text-text">
                <span>Description</span>
                <span className="text-muted">{draft.description.length} / 500</span>
              </span>
              <textarea
                ref={descRef}
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value.slice(0, 500) }))}
                maxLength={500}
                rows={3}
                className={clsx(inputCls, "mt-1 resize-none")}
                style={{ minHeight: 80 }}
                aria-label="Description"
              />
            </label>

            {errors._form && <p role="alert" className="text-sm text-red-400">{errors._form}</p>}
          </div>
        </div>

        <footer className="fixed bottom-0 left-0 right-0 z-60 flex items-center justify-end gap-2 border-t border-border bg-panel/80 px-4 py-3 backdrop-blur-md md:static md:z-auto">
          <button type="button" onClick={() => router.back()} disabled={save.isPending} className="rounded-[10px] border border-border bg-surface px-4 py-2 text-sm text-muted hover:bg-surface-hi disabled:opacity-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={save.isPending || savingGuard}
            className="inline-flex items-center gap-2 rounded-[10px] bg-[#38c0ff] px-4 py-2 text-sm font-semibold text-[#0B0D0B] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            style={{ minWidth: 120 }}
          >
            {(save.isPending || savingGuard) && (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#0B0D0B]/30 border-t-[#0B0D0B]" aria-hidden="true" />
            )}
            {save.isPending || savingGuard ? "Saving…" : buttonLabel}
          </button>
        </footer>
      </div>
    </OverlayPortal>
  );
}