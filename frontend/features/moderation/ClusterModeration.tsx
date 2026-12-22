"use client";

import React, { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuthState } from "@/lib/auth-state";
import { isPublicAuthRoute } from "@/lib/auth-routes";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Archive, Check, Flag, Plus, RotateCcw, Shield, X } from "lucide-react";
import { api } from "@/lib/api";
import type {
  ClusterLadderAction,
  ClusterLadderStep,
  ClusterModerationAction,
  ClusterRule,
  ClusterRuleCategory,
  ClusterRuleSeverity,
} from "@/lib/api/types";
import { copy } from "@/lib/copy";
import { friendlyErrorMessage, showErrorToast, showInfoToast } from "@/lib/errors";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { Select } from "@/components/ui/dropdown";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { SafeMarkdown, parseInline } from "@/components/ui/SafeMarkdown";

import { Username } from "@/components/ui/Username";

const CATEGORY_LABELS: Record<ClusterRuleCategory, string> = {
  conduct: "Conduct",
  content: "Content",
  promotion: "Promotion",
  safety: "Safety",
  other: "Other",
};

const REASON_LABELS: Record<string, string> = {
  spam: "Spam",
  harassment: "Harassment",
  scam: "Scam or fraud",
  off_topic: "Off-topic",
  inappropriate: "Inappropriate content",
  other: "Other",
};

const field = "min-h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm text-text outline-none focus-visible:border-blue-strong focus-visible:ring-2 focus-visible:ring-blue-strong/30";
const card = "rounded-xl border border-border bg-[#121a16] p-4";
const actionButton = "relative inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-3 text-sm text-text hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38c0ff] disabled:opacity-50";
const primaryButton = "relative inline-flex min-h-11 items-center justify-center rounded-lg bg-lime px-4 text-sm font-semibold text-bg hover:bg-lime-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38c0ff] disabled:opacity-50";

function formatDate(value?: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export function RulesList({ slug, guidelines, description, canManage, onAddGuidelines }: { slug: string; guidelines?: string; description?: string; canManage?: boolean; onAddGuidelines?: () => void; }) {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["cluster-rules", slug],
    queryFn: () => api.listClusterRules(slug),
  });
  const agree = useMutation({
    mutationFn: (version: number) => api.agreeClusterRules(slug, version),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["cluster-rules", slug] }),
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });

  // Parse pasted guidelines into headings, bullet lists and paragraphs.
  const parsed = parseGuidelinesText(guidelines || "");
  const headings = parsed.filter((b) => b.type === "heading");
  const showToc = headings.length >= 3;
  const [activeHeading, setActiveHeading] = useState<string | null>(headings[0]?.id ?? null);

  useEffect(() => {
    if (!showToc) return;
    const elements = headings
      .map((heading) => (heading.id ? document.getElementById(heading.id) : null))
      .filter((element): element is HTMLElement => Boolean(element));
    if (elements.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) setActiveHeading(visible[0].target.id);
      },
      { rootMargin: "-20% 0px -70% 0px", threshold: [0, 1] },
    );
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [guidelines, showToc]);

  if (isLoading) return <div className="space-y-2 p-4"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>;
  if (isError) {
    return (
      <div className="p-4 text-sm text-muted">
        Could not load the rules. <button type="button" className="text-lime underline" onClick={() => void refetch()}>Retry</button>
      </div>
    );
  }
  const rules = data?.items.filter(rule => rule.status === "active") ?? [];
  const hasGuidelines = Boolean(guidelines?.trim());
  const hasRules = rules.length > 0;

  return (
    <div className="mx-auto w-full max-w-[720px] px-4 md:px-6 pb-24">
      <header className="mb-6">
        <h1 className="font-heading text-[28px] font-semibold text-text">Guidelines</h1>
        <p className="mt-1 text-sm text-muted">The rules and expectations for this cluster.</p>
        {description?.trim() && (
          <p className="mt-3 text-sm text-muted">About this cluster: {description}</p>
        )}
      </header>

      {!hasGuidelines && !hasRules ? (
        <div className="py-12 text-center">
          <p className="text-sm text-muted">No guidelines yet</p>
          {canManage && (
            <button type="button" onClick={onAddGuidelines} className="mt-4 rounded-lg bg-[#38c0ff] px-4 py-2 text-sm font-semibold text-[#0B0D0B] hover:bg-[#5ccbff]">
              Add guidelines
            </button>
          )}
        </div>
      ) : (
        <>
          {hasGuidelines && (
            <div className="guidelines-body">
              {parsed.map((block, index) => {
                if (block.type === "heading") {
                  return (
                    <h2 key={index} id={block.id} className="font-heading mt-8 mb-2 text-[20px] font-semibold text-[#F5F7F2] scroll-mt-24">
                      {block.text}
                    </h2>
                  );
                }
                if (block.type === "list") {
                  return (
                    <ul key={index} className="my-3 space-y-2 pl-5">
                      {(block.items ?? []).map((item, itemIndex) => (
                        <li key={itemIndex} className="relative text-[15px] leading-[1.65] text-[#C9D1CC]">
                          <span className="absolute -left-4 top-[9px] h-1.5 w-1.5 rounded-full bg-[#38c0ff]" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  );
                }
                return (
                  <p key={index} className="my-3 text-[15px] leading-[1.65] text-[#C9D1CC]">
                    {parseInline(block.text ?? "")}
                  </p>
                );
              })}
            </div>
          )}

          {data?.agreementRequired && !data.acknowledged && (
            <section className="mt-6 rounded-xl border border-[#38c0ff]/40 bg-[#38c0ff]/[0.06] p-4">
              <p className="text-sm font-medium">Accept the rules to take part in this {copy.unit.name}.</p>
              <button type="button" className="mt-3 rounded-lg bg-[#38c0ff] px-4 py-2 text-sm font-semibold text-[#0B0D0B]" disabled={agree.isPending} onClick={() => agree.mutate(data.rulesVersion)}>
                {agree.isPending ? "Saving…" : `Accept ${copy.unit.rules.toLowerCase()}`}
              </button>
            </section>
          )}

          {hasRules && (
            <ol className="mt-6 space-y-3">
              {rules.map((rule, index) => (
                <li key={rule.id} className="rounded-xl border border-[#222c27] bg-[#121a16] p-4">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#18211c] text-xs font-semibold text-[#38c0ff]">{index + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="min-w-0 break-words text-sm font-semibold text-[#F5F7F2]">{rule.title}</h3>
                        <span className="rounded-full border border-[#222c27] px-2 py-0.5 text-[10px] uppercase tracking-wide text-[#7f8c85]">{CATEGORY_LABELS[rule.category]}</span>
                      </div>
                      {rule.description && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#7f8c85]">{rule.description}</p>}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}

          {!hasRules && canManage && (
            <p className="mt-8 text-sm text-[#7f8c85]">
              <button type="button" onClick={onAddGuidelines} className="text-[#7f8c85] underline hover:text-[#F5F7F2]">Add structured rules</button>
            </p>
          )}
        </>
      )}

      {showToc && (
        <aside className="hidden lg:block fixed right-6 top-32 w-48">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#7f8c85]">On this page</p>
          <ul className="space-y-1">
            {headings.map((heading) => (
              <li key={heading.id}>
                <a
                  href={`#${heading.id}`}
                  onClick={(event) => {
                    const target = heading.id ? document.getElementById(heading.id) : null;
                    if (target) {
                      event.preventDefault();
                      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                      target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
                      history.replaceState(null, "", `#${heading.id}`);
                      setActiveHeading(heading.id ?? null);
                    }
                  }}
                  className={`block text-xs transition-colors ${activeHeading === heading.id ? "font-semibold text-[#38c0ff]" : "text-[#7f8c85] hover:text-[#38c0ff]"}`}
                  aria-current={activeHeading === heading.id ? "true" : undefined}
                >
                  {heading.text}
                </a>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  );
}

function parseGuidelinesText(text: string): Array<{ type: "heading" | "list" | "paragraph"; text?: string; id?: string; items?: React.ReactNode[] }> {
  const lines = text.split(/\r?\n/);
  const blocks: Array<{ type: "heading" | "list" | "paragraph"; text?: string; id?: string; items?: React.ReactNode[] }> = [];
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].trim()) { i += 1; continue; }
    // Bullet list
    if (/^[•\-–—*]\s+/.test(lines[i])) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^[•\-–—*]\s+/.test(lines[i])) {
        const raw = lines[i].replace(/^[•\-–—*]\s+/, "");
        const labelMatch = raw.match(/^([^:]{1,40}):\s+(.*)$/);
        if (labelMatch) {
          items.push(
            <span key={items.length}>
              <strong className="font-semibold text-[#F5F7F2]">{labelMatch[1]}:</strong> {parseInline(labelMatch[2])}
            </span>
          );
        } else {
          items.push(parseInline(raw));
        }
        i += 1;
      }
      blocks.push({ type: "list", items });
      continue;
    }
    // Heading: short line starting number+dot/paren followed by list/blank
    const isShort = lines[i].trim().length < 80;
    const isNumbered = /^\d+[.)]\s+/.test(lines[i].trim());
    const nextIsListOrBlank = i + 1 >= lines.length || !lines[i + 1].trim() || /^[•\-–—*]\s+/.test(lines[i + 1]) || /^\d+[.)]\s+/.test(lines[i + 1].trim());
    if (isShort && isNumbered && nextIsListOrBlank) {
      const textValue = lines[i].trim();
      const id = textValue.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      blocks.push({ type: "heading", text: textValue, id });
      i += 1;
      continue;
    }
    // Paragraph
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^[•\-–—*]\s+/.test(lines[i]) && !(lines[i].trim().length < 80 && /^\d+[.)]\s+/.test(lines[i].trim()))) {
      para.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: "paragraph", text: para.join("\n") });
  }
  return blocks;
}

export function RestrictedComposerBar({ restriction }: {
  restriction: { restriction: "timeout" | "banned"; expiresAt: string | null; reason: string };
}) {
  const until = restriction.expiresAt ? formatDate(restriction.expiresAt) : null;
  return (
    <div className="p-3" role="status" aria-live="polite">
      <div className="rounded-lg border border-border bg-surface px-3 py-2 text-center text-sm text-muted">
        {restriction.restriction === "banned"
          ? `You were banned from this ${copy.unit.name}.`
          : `You can't send messages in this ${copy.unit.name} until ${until}.`}
        {restriction.reason && <span className="mt-1 block text-xs">Reason: {restriction.reason}</span>}
      </div>
    </div>
  );
}

export function ReportDialog({ slug, target, onClose }: {
  slug: string;
  target: { kind: "message" | "user"; targetId: string; label: string };
  onClose: () => void;
}) {
  const [reason, setReason] = useState("spam");
  const [note, setNote] = useState("");
  const [ruleId, setRuleId] = useState("");
  const [squareMode, setSquareMode] = useState(false);
  const rulesQuery = useQuery({ queryKey: ["cluster-rules", slug], queryFn: () => api.listClusterRules(slug) });
  const activeRules = (rulesQuery.data?.items ?? []).filter(rule => rule.status === "active");
  const submit = useMutation({
    mutationFn: async () => squareMode
      ? api.reportToSquare(slug, { reason: REASON_LABELS[reason] ?? reason, note: note.trim() || undefined, targetKind: target.kind, targetId: target.targetId }).then(result => ({ id: result.id, duplicate: false }))
      : api.reportClusterTarget(slug, {
          targetKind: target.kind,
          targetId: target.targetId,
          reason: reason as "spam" | "harassment" | "scam" | "off_topic" | "inappropriate" | "other",
          note: note.trim() || undefined,
          ruleId: ruleId || undefined,
        }),
    onSuccess: (result) => {
      showInfoToast("duplicate" in result && result.duplicate ? "You already reported this." : "Report sent for review.");
      onClose();
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });

  return (
    <OverlayPortal>
      <div className="flex min-h-0 flex-1 items-end justify-center bg-black/55 sm:items-center" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="report-title" className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-[var(--sheet-radius)] border border-[rgba(255,255,255,0.08)] glass-surface pb-[env(safe-area-inset-bottom)] sm:max-w-md sm:rounded-2xl">
          <header className="flex items-center gap-3 border-b border-border px-4 py-3">
            <Flag className="h-4 w-4 shrink-0 text-lime" aria-hidden="true" />
            <h2 id="report-title" className="min-w-0 flex-1 truncate font-heading text-base font-semibold">{squareMode ? "Report to Square" : "Report content"}</h2>
            <button type="button" aria-label="Close" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text"><X className="h-4 w-4" aria-hidden="true" /></button>
          </header>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
            <p className="break-words text-xs text-muted">{target.label}</p>
            <label className="block text-xs font-medium text-muted">Reason
              <Select
                aria-label="Report reason"
                value={reason}
                options={Object.entries(REASON_LABELS).map(([value, label]) => ({ value, label }))}
                onChange={setReason}
                className="mt-1"
              />
            </label>
            {!squareMode && activeRules.length > 0 && (
              <label className="block text-xs font-medium text-muted">Which rule?
                <Select
                  aria-label="Linked rule"
                  value={ruleId}
                  placeholder="No rule"
                  options={[{ value: "", label: "No rule" }, ...activeRules.map(rule => ({ value: rule.id, label: rule.title }))]}
                  onChange={setRuleId}
                  className="mt-1"
                />
              </label>
            )}
            <label className="block text-xs font-medium text-muted">Note (optional)
              <textarea value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} rows={3} className={`${field} mt-1 py-2`} placeholder="Add context for the reviewer" />
            </label>
            <button type="button" onClick={() => setSquareMode((value) => !value)} className="text-left text-xs text-blue underline">
              {squareMode ? "Report to the cluster instead" : "Report to Square instead (fraud, threats, illegal content)"}
            </button>
          </div>
          <footer className="border-t border-border px-4 py-3">
            <button type="button" className={`${primaryButton} w-full`} disabled={submit.isPending} onClick={() => submit.mutate()}>
              {submit.isPending ? "Sending…" : "Send report"}
            </button>
          </footer>
        </section>
      </div>
    </OverlayPortal>
  );
}

function ActionPanel({ slug, reportId, onDone }: { slug: string; reportId: string; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState("24");
  const [pendingAction, setPendingAction] = useState<ClusterModerationAction["action"] | null>(null);
  const act = useMutation({
    mutationFn: (action: ClusterModerationAction["action"]) =>
      api.actOnClusterReport(slug, reportId, {
        action,
        reason: reason.trim() || undefined,
        durationHours: action === "restrict" ? Number(duration) : undefined,
        idempotencyKey: `act:${reportId}:${action}`,
      }),
    onSuccess: () => {
      showInfoToast("Decision saved.");
      setPendingAction(null);
      onDone();
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const needsReason = (action: ClusterModerationAction["action"]) => ["warn", "restrict", "remove", "ban"].includes(action);

  return (
    <section className={card}>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Decision</h3>
      <label className="mt-3 block text-xs font-medium text-muted">Reason (shown to the member)
        <textarea value={reason} maxLength={500} rows={2} onChange={(event) => setReason(event.target.value)} className={`${field} mt-1 py-2`} />
      </label>
      <label className="mt-3 block text-xs font-medium text-muted">Restriction length
        <Select
          aria-label="Restriction length"
          value={duration}
          options={[
            { value: "1", label: "1 hour" },
            { value: "24", label: "24 hours" },
            { value: "168", label: "7 days" },
            { value: "720", label: "30 days" },
            { value: "2160", label: "90 days" },
          ]}
          onChange={setDuration}
          className="mt-1"
        />
      </label>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {(["dismiss", "hide", "warn", "restrict", "remove", "ban"] as const).map(action => (
          <button
            key={action}
            type="button"
            disabled={act.isPending || (needsReason(action) && !reason.trim())}
            onClick={() => {
              if (!needsReason(action) || pendingAction === action) act.mutate(action);
              else setPendingAction(action);
            }}
            className={action === "ban" || action === "remove" ? "relative inline-flex min-h-11 items-center justify-center rounded-lg border border-red-400/40 px-3 text-sm text-red-300 hover:bg-red-400/10 disabled:opacity-50" : actionButton}
          >
            {pendingAction === action ? "Confirm" : action === "hide" ? "Remove message" : action.charAt(0).toUpperCase() + action.slice(1)}
          </button>
        ))}
      </div>
    </section>
  );
}

function CaseView({ slug, reportId, onBack }: { slug: string; reportId: string; onBack: () => void }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["cluster-report", slug, reportId],
    queryFn: () => api.getClusterReport(slug, reportId),
  });
  if (isLoading) return <div className="space-y-2 p-2"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>;
  if (isError || !data) return <p className="p-3 text-sm text-muted">Could not load this case.</p>;
  return (
    <div className="space-y-3">
      <button type="button" onClick={onBack} className="text-xs text-blue underline">Back to reports</button>
      <section className={card}>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="rounded-full border border-border px-2 py-0.5">{REASON_LABELS[data.reason] ?? data.reason}</span>
          <span>{formatDate(data.createdAt)}</span>
          {data.rule && <span>Rule: {data.rule.title} (v{data.rule.version})</span>}
        </div>
        <p className="mt-2 text-sm font-medium">{data.reportedUser ? <Username username={data.reportedUser.username} size={14} /> : "Member"}</p>
        {data.snapshot.text && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-border bg-bg p-3 text-sm">{data.snapshot.text}</p>}
        {data.note && <p className="mt-2 text-xs text-muted">Reporter note: {data.note}</p>}
        {data.reporter && <p className="mt-1 text-xs text-muted">Reporter: <Username username={data.reporter.username} size={12} /></p>}
        {data.context.length > 1 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-xs text-muted">Message context</summary>
            <ul className="mt-2 space-y-1">
              {data.context.map(message => (
                <li key={message.id} className={`rounded px-2 py-1 text-xs ${message.id === data.snapshot.messageId ? "bg-surface text-text" : "text-muted"}`}>
                  <span className="font-medium">{message.authorUsername}: </span>{message.text}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      {data.history.length > 0 && (
        <section className={card}>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Earlier actions</h3>
          <ul className="mt-2 divide-y divide-border text-xs">
            {data.history.map(item => (
              <li key={item.id} className="py-2">
                <span className="font-medium capitalize">{item.action}</span>
                {item.reason && <span className="text-muted"> · {item.reason}</span>}
                <span className="block text-muted">{formatDate(item.createdAt)} by <Username username={item.actorUsername} size={11} /></span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.status === "pending" ? <ActionPanel slug={slug} reportId={reportId} onDone={onBack} /> : <p className="text-xs text-muted">This case is handled.</p>}
    </div>
  );
}

function ReportsTab({ slug }: { slug: string }) {
  const [status, setStatus] = useState<"open" | "handled">("open");
  const [selected, setSelected] = useState<string | null>(null);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["cluster-reports", slug, status],
    queryFn: () => api.listClusterReports(slug, status),
  });
  if (selected) return <CaseView slug={slug} reportId={selected} onBack={() => setSelected(null)} />;
  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-lg border border-border p-0.5">
        {(["open", "handled"] as const).map(value => (
          <button key={value} type="button" onClick={() => setStatus(value)} aria-pressed={status === value} className={`min-h-10 rounded-md px-3 text-xs capitalize ${status === value ? "bg-surface text-text" : "text-muted"}`}>{value}</button>
        ))}
      </div>
      {isLoading && <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>}
      {isError && <p className="text-sm text-muted">Could not load reports.</p>}
      {!isLoading && !isError && (data?.items.length ?? 0) === 0 && <p className="py-6 text-center text-sm text-muted">No {status} reports.</p>}
      <ul className="space-y-2">
        {(data?.items ?? []).map(report => (
          <li key={report.id}>
            <button type="button" onClick={() => setSelected(report.id)} className={`${card} flex w-full items-center gap-3 text-left hover:border-blue-border`}>
              <AlertTriangle className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{report.reportedUsername ? <Username username={report.reportedUsername} size={14} /> : "Member"}</span>
                <span className="mt-0.5 block truncate text-xs text-muted">{report.reasons.map(reason => REASON_LABELS[reason] ?? reason).join(", ")}</span>
              </span>
              <span className="shrink-0 text-xs text-muted">{report.reportCount} report{report.reportCount === 1 ? "" : "s"}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RestrictionsTab({ slug }: { slug: string }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["cluster-restrictions", slug], queryFn: () => api.listClusterRestrictions(slug) });
  const revoke = useMutation({
    mutationFn: ({ userId, kind }: { userId: string; kind: "timeout" | "banned" }) => api.revokeClusterRestriction(slug, userId, kind),
    onSuccess: () => {
      showInfoToast("Restriction lifted.");
      void queryClient.invalidateQueries({ queryKey: ["cluster-restrictions", slug] });
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  if (isLoading) return <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>;
  if (!data?.items.length) return <p className="py-6 text-center text-sm text-muted">No active restrictions.</p>;
  return (
    <ul className="space-y-2">
      {data.items.map(item => (
        <li key={`${item.userId}:${item.restriction}`} className={`${card} flex flex-wrap items-center gap-3`}>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium"><Username username={item.username} size={14} /></p>
            <p className="mt-0.5 text-xs text-muted">
              {item.restriction === "banned" ? "Banned" : `Restricted until ${formatDate(item.expiresAt)}`}
              {item.reason && ` · ${item.reason}`}
            </p>
          </div>
          <button type="button" className={actionButton} disabled={revoke.isPending} onClick={() => revoke.mutate({ userId: item.userId, kind: item.restriction })}>Lift</button>
        </li>
      ))}
    </ul>
  );
}

function HistoryTab({ slug }: { slug: string }) {
  const { data, isLoading } = useQuery({ queryKey: ["cluster-audit", slug], queryFn: () => api.listClusterAudit(slug) });
  if (isLoading) return <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>;
  if (!data?.items.length) return <p className="py-6 text-center text-sm text-muted">No moderation history yet.</p>;
  return (
    <ul className="divide-y divide-border">
      {data.items.map(entry => (
        <li key={entry.id} className="py-2.5 text-sm">
          <p className="break-words font-medium capitalize">{entry.action.replaceAll(".", " ").replaceAll("_", " ")}</p>
          <p className="mt-0.5 text-xs text-muted"><Username username={entry.actorUsername} size={11} /> · {formatDate(entry.createdAt)}</p>
        </li>
      ))}
    </ul>
  );
}

function RulesTab({ slug }: { slug: string }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<ClusterRule | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<ClusterRuleCategory>("conduct");
  const [notify, setNotify] = useState(false);
  const [severity, setSeverity] = useState<ClusterRuleSeverity>("low");
  const [enforcementType, setEnforcementType] = useState<"manual" | "rate" | "repeat" | "links" | "mentions">("manual");
  const [actionMode, setActionMode] = useState<"block" | "flag" | "auto">("flag");
  const [maxCount, setMaxCount] = useState("10");
  const [window, setWindow] = useState("10");
  const [domains, setDomains] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["cluster-rules", slug], queryFn: () => api.listClusterRules(slug) });

  const reset = () => {
    setEditing(null);
    setCreating(false);
    setTitle("");
    setDescription("");
    setCategory("conduct");
    setNotify(false);
    setSeverity("low");
    setEnforcementType("manual");
    setActionMode("flag");
    setMaxCount("10");
    setWindow("10");
    setDomains("");
  };
  const enforcementConfig = enforcementType === "rate"
    ? { max: Number(maxCount) || 10, windowSeconds: Number(window) || 10 }
    : enforcementType === "repeat"
      ? { max: Number(maxCount) || 3, windowMinutes: Number(window) || 10 }
      : enforcementType === "mentions"
        ? { max: Number(maxCount) || 5 }
        : enforcementType === "links"
          ? { mode: "block" as const, domains: domains.split(/[\s,]+/).map(value => value.trim()).filter(Boolean) }
          : {};
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["cluster-rules", slug] });
  };
  const save = useMutation({
    mutationFn: () => editing
      ? api.updateClusterRule(slug, editing.id, { title: title.trim(), description, category, notifyMembers: notify, severity, enforcementType, enforcementConfig, actionMode })
      : api.createClusterRule(slug, { title: title.trim(), description, category, severity, enforcementType, enforcementConfig, actionMode }),
    onSuccess: async () => {
      showInfoToast(editing ? "Rule updated." : "Rule added.");
      reset();
      await refresh();
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const archive = useMutation({
    mutationFn: ({ id, restore }: { id: string; restore: boolean }) => restore ? api.restoreClusterRule(slug, id) : api.archiveClusterRule(slug, id),
    onSuccess: async () => { await refresh(); },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => api.reorderClusterRules(slug, ids),
    onSuccess: async () => { await refresh(); },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const settings = useMutation({
    mutationFn: (required: boolean) => api.updateClusterRulesSettings(slug, required),
    onSuccess: async () => { await refresh(); showInfoToast("Rules setting saved."); },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });

  const active = (data?.items ?? []).filter(rule => rule.status === "active");
  const archived = (data?.items ?? []).filter(rule => rule.status === "archived");

  function move(index: number, direction: -1 | 1) {
    const next = [...active];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    reorder.mutate(next.map(rule => rule.id));
  }

  if (isLoading) return <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>;

  return (
    <div className="space-y-3">
      <section className={card}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Require agreement</p>
            <p className="mt-1 text-xs text-muted">New members accept the current rules before they join.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={data?.agreementRequired ?? false}
            aria-label="Require rules agreement"
            onClick={() => settings.mutate(!(data?.agreementRequired ?? false))}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 ${data?.agreementRequired ? "border-lime bg-lime" : "border-border bg-surface"}`}
          >
            <span className={`h-4 w-4 rounded-full transition-transform duration-150 ${data?.agreementRequired ? "translate-x-5 bg-bg" : "translate-x-1 bg-text"}`} />
          </button>
        </div>
      </section>

      <div className="flex items-center justify-between">
        <p className="text-xs text-muted">{active.length}/20 active</p>
        <button type="button" className={`${actionButton} border-[#38c0ff]`} onClick={() => { reset(); setCreating(true); }}><Plus className="mr-1 h-4 w-4 text-[#38c0ff]" aria-hidden="true" />Add rule</button>
      </div>

      {(creating || editing) && (
        <section className={card}>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{editing ? "Edit rule" : "New rule"}</h3>
          <label className="mt-2 block text-xs text-muted">Title
            <input className={`${field} mt-1`} maxLength={80} value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label className="mt-2 block text-xs text-muted">Description
            <textarea className={`${field} mt-1 py-2`} rows={3} maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <label className="mt-2 block text-xs text-muted">Category
            <Select aria-label="Rule category" value={category} options={Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }))} onChange={(value) => setCategory(value as ClusterRuleCategory)} className="mt-1" />
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="block text-xs text-muted">Severity
              <Select aria-label="Rule severity" value={severity} options={[{ value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }]} onChange={(value) => setSeverity(value as ClusterRuleSeverity)} className="mt-1" />
            </label>
            <label className="block text-xs text-muted">Check
              <Select aria-label="Rule check" value={enforcementType} options={[{ value: "manual", label: "Manual" }, { value: "rate", label: "Message rate" }, { value: "repeat", label: "Repeated message" }, { value: "links", label: "Links" }, { value: "mentions", label: "Mentions" }]} onChange={(value) => setEnforcementType(value as typeof enforcementType)} className="mt-1" />
            </label>
          </div>
          {enforcementType !== "manual" && (
            <label className="mt-2 block text-xs text-muted">When the check fails
              <Select aria-label="Rule action mode" value={actionMode} options={[{ value: "flag", label: "Flag for review" }, { value: "block", label: "Block the message" }, { value: "auto", label: "Apply escalation steps" }]} onChange={(value) => setActionMode(value as typeof actionMode)} className="mt-1" />
            </label>
          )}
          {(enforcementType === "rate" || enforcementType === "repeat" || enforcementType === "mentions") && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="block text-xs text-muted">Max messages
                <input type="number" min={2} max={50} value={maxCount} onChange={(event) => setMaxCount(event.target.value)} className={`${field} mt-1`} />
              </label>
              {enforcementType !== "mentions" && (
                <label className="block text-xs text-muted">{enforcementType === "rate" ? "Seconds" : "Minutes"}
                  <input type="number" min={1} max={300} value={window} onChange={(event) => setWindow(event.target.value)} className={`${field} mt-1`} />
                </label>
              )}
            </div>
          )}
          {enforcementType === "links" && (
            <label className="mt-2 block text-xs text-muted">Blocked domains (comma separated)
              <input value={domains} onChange={(event) => setDomains(event.target.value)} className={`${field} mt-1`} placeholder="example.com, spam.example" />
            </label>
          )}
          {editing && (
            <label className="mt-3 flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={notify} onChange={(event) => setNotify(event.target.checked)} className="h-4 w-4 accent-[#B6FF3B]" />
              Notify members (requires re-acceptance)
            </label>
          )}
          <div className="mt-3 flex gap-2">
            <button type="button" className={primaryButton} disabled={!title.trim() || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save"}</button>
            <button type="button" className={actionButton} onClick={reset}>Cancel</button>
          </div>
        </section>
      )}

      <ul className="space-y-2">
        {active.map((rule, index) => (
          <li key={rule.id} className={`${card} flex items-start gap-2`}>
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-medium">{rule.title}</p>
              <p className="mt-0.5 text-xs text-muted">{CATEGORY_LABELS[rule.category]} · v{rule.version} · {rule.severity}{rule.enforcementType !== "manual" ? ` · ${rule.enforcementType}` : ""}</p>
              {rule.description && <p className="mt-1 break-words text-xs text-muted">{rule.description}</p>}
            </div>
            <div className="flex shrink-0 flex-col gap-1">
              <div className="flex gap-1">
                <button type="button" aria-label={`Move ${rule.title} up`} disabled={index === 0 || reorder.isPending} onClick={() => move(index, -1)} className="flex h-9 w-9 items-center justify-center rounded border border-border text-xs disabled:opacity-40">↑</button>
                <button type="button" aria-label={`Move ${rule.title} down`} disabled={index === active.length - 1 || reorder.isPending} onClick={() => move(index, 1)} className="flex h-9 w-9 items-center justify-center rounded border border-border text-xs disabled:opacity-40">↓</button>
              </div>
              <div className="flex gap-1">
                <button type="button" aria-label={`Edit ${rule.title}`} onClick={() => { reset(); setEditing(rule); setTitle(rule.title); setDescription(rule.description); setCategory(rule.category); setNotify(false); setSeverity(rule.severity); setEnforcementType(rule.enforcementType); setActionMode(rule.actionMode); }} className="flex h-9 w-9 items-center justify-center rounded border border-border">✎</button>
                <button type="button" aria-label={`Archive ${rule.title}`} onClick={() => archive.mutate({ id: rule.id, restore: false })} className="flex h-9 w-9 items-center justify-center rounded border border-border"><Archive className="h-4 w-4" aria-hidden="true" /></button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {archived.length > 0 && (
        <details className="rounded-xl border border-border p-3">
          <summary className="cursor-pointer text-xs text-muted">Archived rules ({archived.length})</summary>
          <ul className="mt-2 divide-y divide-border">
            {archived.map(rule => (
              <li key={rule.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 truncate text-xs text-muted">{rule.title}</span>
                <button type="button" className="flex h-9 items-center gap-1 rounded border border-border px-2 text-xs" onClick={() => archive.mutate({ id: rule.id, restore: true })}><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />Restore</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function OverviewTab({ slug }: { slug: string }) {
  const { data, isLoading } = useQuery({ queryKey: ["cluster-overview", slug], queryFn: () => api.getClusterModerationOverview(slug) });
  if (isLoading) return <div className="grid grid-cols-2 gap-2"><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>;
  if (!data) return <p className="text-sm text-muted">Could not load the overview.</p>;
  const counters = [
    { label: "Open reports", value: data.openReports },
    { label: "Needs review", value: data.pendingReviews },
    { label: "Confirmed (30d)", value: data.confirmedViolations },
    { label: "Restricted now", value: data.activeRestrictions },
    { label: "Open appeals", value: data.openAppeals },
    { label: "Actions (7d)", value: data.recentActions },
  ];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {counters.map(counter => (
          <div key={counter.label} className={card}>
            <p className="text-2xl font-semibold">{counter.value}</p>
            <p className="mt-1 text-xs text-muted">{counter.label}</p>
          </div>
        ))}
      </div>
      <section className={card}>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Latest actions</h3>
        {data.latestActions.length === 0 ? (
          <p className="mt-2 text-xs text-muted">No actions yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border text-xs">
            {data.latestActions.map(item => (
              <li key={item.id} className="py-2">
                <span className="font-medium capitalize">{item.action}</span>
                {item.targetUsername && <> · <Username username={item.targetUsername} size={11} /></>}
                {item.reason && <span className="text-muted"> · {item.reason}</span>}
                <span className="block text-muted">{formatDate(item.createdAt)} by <Username username={item.actorUsername} size={11} /></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ViolationsTab({ slug }: { slug: string }) {
  const [status, setStatus] = useState("");
  const [severity, setSeverity] = useState("");
  const [detection, setDetection] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["cluster-violations", slug, status, severity, detection],
    queryFn: () => api.listClusterViolations(slug, {
      status: status || undefined,
      severity: severity || undefined,
      detection: detection || undefined,
    }),
  });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Select aria-label="Violation status" value={status} placeholder="Any status" options={[
          { value: "", label: "Any status" },
          { value: "suspected", label: "Suspected" },
          { value: "reported", label: "Reported" },
          { value: "confirmed", label: "Confirmed" },
          { value: "dismissed", label: "Dismissed" },
          { value: "reversed", label: "Reversed" },
        ]} onChange={setStatus} />
        <Select aria-label="Severity" value={severity} placeholder="Any severity" options={[
          { value: "", label: "Any severity" },
          { value: "low", label: "Low" },
          { value: "medium", label: "Medium" },
          { value: "high", label: "High" },
        ]} onChange={setSeverity} />
        <Select aria-label="Detection" value={detection} placeholder="Any detection" options={[
          { value: "", label: "Any detection" },
          { value: "manual", label: "Manual" },
          { value: "automatic", label: "Automatic" },
        ]} onChange={setDetection} />
      </div>
      {isLoading && <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>}
      {!isLoading && (data?.items.length ?? 0) === 0 && <p className="py-6 text-center text-sm text-muted">No violations match these filters.</p>}
      <ul className="space-y-2">
        {(data?.items ?? []).map(violation => (
          <li key={violation.id} className={card}>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="rounded-full border border-border px-2 py-0.5 capitalize">{violation.status}</span>
              <span className="rounded-full border border-border px-2 py-0.5 capitalize">{violation.detectionMethod}</span>
              {violation.rule && <span className="capitalize">{violation.rule.severity}</span>}
              <span>{formatDate(violation.createdAt)}</span>
            </div>
            <p className="mt-2 text-sm font-medium"><Username username={violation.member.username} size={14} /></p>
            <p className="mt-1 text-xs text-muted">{violation.rule?.title ?? "No linked rule"}{violation.ruleVersion ? ` · v${violation.ruleVersion}` : ""}</p>
            {violation.appealStatus && <p className="mt-1 text-xs text-blue">Appeal: {violation.appealStatus.replaceAll("_", " ")}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function AppealCaseView({ slug, appealId, onBack }: { slug: string; appealId: string; onBack: () => void }) {
  const queryClient = useQueryClient();
  const [explanation, setExplanation] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["cluster-appeal", slug, appealId], queryFn: () => api.getClusterAppeal(slug, appealId) });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["cluster-appeal", slug, appealId] });
    await queryClient.invalidateQueries({ queryKey: ["cluster-appeals", slug] });
  };
  const claim = useMutation({
    mutationFn: () => api.claimClusterAppeal(slug, appealId),
    onSuccess: async () => { showInfoToast("You claimed this appeal."); await refresh(); },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const decide = useMutation({
    mutationFn: (decision: "accept" | "reject") => api.decideClusterAppeal(slug, appealId, {
      decision,
      explanation: explanation.trim(),
      idempotencyKey: `appeal:${appealId}:${decision}`,
    }),
    onSuccess: async () => { showInfoToast("Decision saved."); await refresh(); },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  if (isLoading) return <div className="space-y-2"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>;
  if (!data) return <p className="p-3 text-sm text-muted">Could not load this appeal.</p>;
  const open = data.status === "submitted" || data.status === "under_review";
  return (
    <div className="space-y-3">
      <button type="button" onClick={onBack} className="text-xs text-blue underline">Back to appeals</button>
      <section className={card}>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="rounded-full border border-border px-2 py-0.5 capitalize">{data.status.replaceAll("_", " ")}</span>
          <span>{formatDate(data.createdAt)}</span>
          <span className="capitalize">{data.action.action}</span>
        </div>
        <p className="mt-2 text-sm font-medium"><Username username={data.member.username} size={14} /></p>
        <p className="mt-2 text-xs text-muted">Original decision: {data.action.reason || "No reason given"} by <Username username={data.action.actorUsername} size={11} /></p>
        <div className="mt-3 rounded-lg border border-border bg-bg p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Appeal reason</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{data.reason}</p>
          {data.supportingText && <p className="mt-2 whitespace-pre-wrap break-words text-xs text-muted">{data.supportingText}</p>}
        </div>
        {data.rule && <p className="mt-2 text-xs text-muted">Rule: {data.rule.title}{data.rule.version ? ` (v${data.rule.version})` : ""}</p>}
        {data.decisionExplanation && <p className="mt-2 text-xs text-muted">Decision: {data.decisionExplanation}</p>}
      </section>
      {open && (
        <section className={card}>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Review</h3>
          {data.reviewBlockedReason && <p className="mt-2 text-xs text-amber-300">{data.reviewBlockedReason}</p>}
          {!data.reviewer && data.canReview && (
            <button type="button" className={`${actionButton} mt-2`} disabled={claim.isPending} onClick={() => claim.mutate()}>
              {claim.isPending ? "Claiming…" : "Claim appeal"}
            </button>
          )}
          <label className="mt-3 block text-xs font-medium text-muted">Explanation (shown to the member, max 300)
            <textarea value={explanation} maxLength={300} rows={3} onChange={(event) => setExplanation(event.target.value)} className={`${field} mt-1 py-2`} />
          </label>
          <div className="mt-3 flex gap-2">
            <button type="button" className={primaryButton} disabled={!data.canReview || !explanation.trim() || decide.isPending} onClick={() => decide.mutate("accept")}>Accept</button>
            <button type="button" className={actionButton} disabled={!data.canReview || !explanation.trim() || decide.isPending} onClick={() => decide.mutate("reject")}>Reject</button>
          </div>
        </section>
      )}
      {data.history.length > 0 && (
        <section className={card}>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Member history</h3>
          <ul className="mt-2 divide-y divide-border text-xs">
            {data.history.map(item => (
              <li key={item.id} className="py-2"><span className="font-medium capitalize">{item.action}</span>{item.reason && <span className="text-muted"> · {item.reason}</span>}<span className="block text-muted">{formatDate(item.createdAt)}</span></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function AppealsTab({ slug }: { slug: string }) {
  const [status, setStatus] = useState<"open" | "decided" | "all">("open");
  const [selected, setSelected] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["cluster-appeals", slug, status],
    queryFn: () => api.listClusterAppeals(slug, status),
  });
  if (selected) return <AppealCaseView slug={slug} appealId={selected} onBack={() => setSelected(null)} />;
  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-lg border border-border p-0.5">
        {(["open", "decided", "all"] as const).map(value => (
          <button key={value} type="button" onClick={() => setStatus(value)} aria-pressed={status === value} className={`min-h-10 rounded-md px-3 text-xs capitalize ${status === value ? "bg-surface text-text" : "text-muted"}`}>{value}</button>
        ))}
      </div>
      {isLoading && <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>}
      {!isLoading && (data?.items.length ?? 0) === 0 && <p className="py-6 text-center text-sm text-muted">No {status === "all" ? "" : status} appeals.</p>}
      <ul className="space-y-2">
        {(data?.items ?? []).map(appeal => (
          <li key={appeal.id}>
            <button type="button" onClick={() => setSelected(appeal.id)} className={`${card} flex w-full items-center gap-3 text-left hover:border-blue-border`}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium"><Username username={appeal.member.username} size={14} /></span>
                <span className="mt-0.5 block truncate text-xs text-muted">{appeal.action.action} · {appeal.reason}</span>
              </span>
              <span className="shrink-0 text-xs capitalize text-muted">{appeal.status.replaceAll("_", " ")}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const LADDER_ACTIONS: ClusterLadderAction[] = ["reminder", "warning", "hide", "restrict", "flag"];

function LadderTab({ slug }: { slug: string }) {
  const queryClient = useQueryClient();
  const [windowDays, setWindowDays] = useState<number | null>(null);
  const [steps, setSteps] = useState<ClusterLadderStep[] | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["cluster-ladder", slug], queryFn: () => api.getClusterLadder(slug) });
  const currentWindow = windowDays ?? data?.windowDays ?? 30;
  const currentSteps = steps ?? data?.steps ?? [];
  const save = useMutation({
    mutationFn: () => api.updateClusterLadder(slug, { windowDays: currentWindow, steps: currentSteps, notifyMembers: true }),
    onSuccess: async () => {
      showInfoToast("Escalation steps saved.");
      setSteps(null);
      setWindowDays(null);
      await queryClient.invalidateQueries({ queryKey: ["cluster-ladder", slug] });
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  if (isLoading) return <div className="space-y-2"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>;
  const update = (index: number, patch: Partial<ClusterLadderStep>) => {
    setSteps(currentSteps.map((step, position) => position === index ? { ...step, ...patch } : step));
  };
  return (
    <div className="space-y-3">
      <section className={card}>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">How warnings escalate</h3>
        <p className="mt-1 text-xs text-muted">The steps apply to confirmed violations in this time window. Automatic actions never go beyond a 24-hour restriction.</p>
        <label className="mt-3 block text-xs font-medium text-muted">Window (days, 7–90)
          <input type="number" min={7} max={90} value={currentWindow} onChange={(event) => setWindowDays(Number(event.target.value))} className={`${field} mt-1`} />
        </label>
      </section>
      <ul className="space-y-2">
        {currentSteps.map((step, index) => (
          <li key={index} className={card}>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs text-muted">After
                <input type="number" min={1} max={50} value={step.count} onChange={(event) => update(index, { count: Number(event.target.value) })} className={`${field} mt-1`} />
              </label>
              <label className="block text-xs text-muted">Action
                <Select aria-label="Step action" value={step.action} options={LADDER_ACTIONS.map(action => ({ value: action, label: action }))} onChange={(value) => update(index, { action: value as ClusterLadderAction })} className="mt-1" />
              </label>
            </div>
            {step.action === "restrict" && (
              <label className="mt-2 block text-xs text-muted">Hours (1–720)
                <input type="number" min={1} max={720} value={step.durationHours ?? 24} onChange={(event) => update(index, { durationHours: Number(event.target.value) })} className={`${field} mt-1`} />
              </label>
            )}
            <label className="mt-2 block text-xs text-muted">Message (optional)
              <input maxLength={200} value={step.message ?? ""} onChange={(event) => update(index, { message: event.target.value })} className={`${field} mt-1`} />
            </label>
            <button type="button" className="mt-2 text-xs text-red-300 underline" onClick={() => setSteps(currentSteps.filter((_, position) => position !== index))}>Remove step</button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${actionButton} border-[#38c0ff]`} disabled={currentSteps.length >= 5} onClick={() => setSteps([...currentSteps, { count: (currentSteps.at(-1)?.count ?? 0) + 1, action: "flag" }])}><Plus className="mr-1 h-4 w-4 text-[#38c0ff]" aria-hidden="true" />Add step</button>
        <button type="button" className={primaryButton} disabled={save.isPending || currentSteps.length === 0} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save steps"}</button>
      </div>
    </div>
  );
}

export function ClusterModerationModal({ slug, onClose }: { slug: string; onClose: () => void }) {
  const [tab, setTab] = useState<"overview" | "reports" | "violations" | "appeals" | "restrictions" | "history" | "rules" | "ladder">("overview");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const tabs = useMemo(() => [
    { id: "overview" as const, label: "Overview" },
    { id: "reports" as const, label: "Reports" },
    { id: "violations" as const, label: "Violations" },
    { id: "appeals" as const, label: "Appeals" },
    { id: "restrictions" as const, label: "Restrictions" },
    { id: "history" as const, label: "History" },
    { id: "rules" as const, label: "Rules" },
    { id: "ladder" as const, label: "Steps" },
  ], []);
  return (
    <OverlayPortal>
      <div className="flex min-h-0 flex-1 items-stretch justify-center bg-black/55" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="moderation-title" className="flex min-h-0 w-full flex-col overflow-hidden glass-surface md:my-auto md:h-[min(90dvh,820px)] md:max-w-2xl md:rounded-2xl md:border md:border-[rgba(255,255,255,0.08)]">
          <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
            <Shield className="h-4 w-4 shrink-0 text-lime" aria-hidden="true" />
            <h2 id="moderation-title" className="min-w-0 flex-1 truncate font-heading text-base font-semibold">Moderation</h2>
            <button type="button" aria-label="Close moderation" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text"><X className="h-4 w-4" aria-hidden="true" /></button>
          </header>
          <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-2 py-1" aria-label="Moderation sections">
            {tabs.map(item => (
              <button key={item.id} type="button" onClick={() => setTab(item.id)} aria-current={tab === item.id ? "page" : undefined} className={`min-h-11 shrink-0 rounded-lg px-3 text-sm ${tab === item.id ? "bg-surface text-text" : "text-muted hover:text-text"}`}>{item.label}</button>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {tab === "overview" && <OverviewTab slug={slug} />}
            {tab === "reports" && <ReportsTab slug={slug} />}
            {tab === "violations" && <ViolationsTab slug={slug} />}
            {tab === "appeals" && <AppealsTab slug={slug} />}
            {tab === "restrictions" && <RestrictionsTab slug={slug} />}
            {tab === "history" && <HistoryTab slug={slug} />}
            {tab === "rules" && <RulesTab slug={slug} />}
            {tab === "ladder" && <LadderTab slug={slug} />}
          </div>
        </section>
      </div>
    </OverlayPortal>
  );
}

export function ClusterNoticeToasts() {
  const pathname = usePathname();
  const authState = useAuthState();
  useEffect(() => {
    if (authState !== "authenticated") return;
    if (isPublicAuthRoute(pathname)) return;
    let cancelled = false;
    const seen = new Set<string>();
    async function poll() {
      try {
        const result = await api.listNotices();
        if (cancelled) return;
        for (const notice of result.items) {
          if (notice.readAt || seen.has(notice.id)) continue;
          seen.add(notice.id);
          const actionId = typeof notice.data?.actionId === "string" ? notice.data.actionId : null;
          const appealHint = actionId ? ` Appeal: /appeal/${actionId}` : "";
          showInfoToast(`${notice.title}${notice.body ? ` — ${notice.body}` : ""}${appealHint}`);
          void api.readNotice(notice.id).catch(() => undefined);
        }
      } catch {
        // Notices are best-effort and never block the app.
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), 60_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [authState, pathname]);
  return null;
}

export function ReportButton({ onClick, label = "Report" }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="relative flex min-h-9 items-center gap-1 rounded border border-border bg-bg px-2 py-1 text-xs text-muted hover:text-text before:absolute before:-inset-1 before:content-['']">
      <Flag className="h-3.5 w-3.5" aria-hidden="true" />{label}
    </button>
  );
}

export function RuleCategoryChip({ category }: { category: ClusterRuleCategory }) {
  return <span className="rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted"><Check className="mr-1 inline h-3 w-3" aria-hidden="true" />{CATEGORY_LABELS[category]}</span>;
}
