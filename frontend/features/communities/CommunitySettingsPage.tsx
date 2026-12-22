"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatUsername, getInitials, type Asset, type Community, type CommunityMember } from "@square/shared";
import { api } from "@/lib/api";
import { copy } from "@/lib/copy";
import { setCommunityMembership } from "@/lib/community-membership";
import { showErrorToast, showInfoToast, friendlyErrorMessage } from "@/lib/errors";
import { CommunityPhotoPreview } from "@/components/communities/CommunityPhotoPreview";
import { Username } from "@/components/ui/Username";
import { Avatar, ClusterIcon } from "@/components/ui/redesign";
import { Select } from "@/components/ui/dropdown";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { ClusterModerationModal } from "@/features/moderation/ClusterModeration";
import { Shield } from "lucide-react";

type SettingsForm = {
  name: string;
  blurb: string;
  description: string;
  guidelines: string;
  isPublic: boolean;
  joinPolicy: "open" | "request" | "invite-only";
};

const fieldClass = "mt-1 h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm text-text outline-none focus:border-blue-strong focus:ring-2 focus:ring-blue-strong/20";
const textAreaClass = "mt-1 min-h-20 w-full resize-none overflow-hidden rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text outline-none focus:border-blue-strong focus:ring-2 focus:ring-blue-strong/20";
const cardClass = "border-b border-[#222c27] py-4";
const labelClass = "block text-xs font-medium text-muted";

function GrowingTextarea({
  label,
  value,
  maxLength,
  onChange,
}: {
  label: string;
  value: string;
  maxLength: number;
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);

  return (
    <label className={labelClass}>
      <span className="flex items-center justify-between gap-2">
        <span>{label}</span>
        <span className="font-normal text-muted">{value.length}/{maxLength}</span>
      </span>
      <textarea
        ref={ref}
        className={textAreaClass}
        rows={1}
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[26px] w-[44px] shrink-0 items-center rounded-full border transition-colors duration-[180ms] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38c0ff] ${checked ? "border-[#38c0ff] bg-[#38c0ff]" : "border-[#222c27] bg-[#222c27]"}`}
    >
      <span className={`h-[18px] w-[18px] rounded-full transition-transform duration-[180ms] ${checked ? "translate-x-[20px] bg-[#0B0D0B]" : "translate-x-[4px] bg-[#7f8c85]"}`} />
    </button>
  );
}

function ArrowLeft() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /><path d="M9 12h12" /></svg>;
}

export function CommunitySettingsPage({ community, section, onClose }: {
  community: Community;
  section?: string;
  onClose?: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api.me() });
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [lastSavedBy, setLastSavedBy] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [previewKind, setPreviewKind] = useState<"icon" | "banner">("icon");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [leaveAfterDiscard, setLeaveAfterDiscard] = useState(false);
  const [typedCommunityName, setTypedCommunityName] = useState("");
  const [settingsPage, setSettingsPage] = useState<"settings" | "members">("settings");
  const [moderationOpen, setModerationOpen] = useState(false);
  const [nextOwnerId, setNextOwnerId] = useState("");
  const [newInviteLink, setNewInviteLink] = useState("");
  const [assetNames, setAssetNames] = useState<Record<string, string>>({});
  const [assetMemberPosting, setAssetMemberPosting] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<SettingsForm>({
    name: community.name,
    blurb: community.blurb,
    description: community.description ?? "",
    guidelines: community.guidelines ?? "",
    isPublic: community.isPublic,
    joinPolicy: community.joinPolicy ?? "open",
  });
  const [savedForm, setSavedForm] = useState(form);
  const isOwner = community.role === "owner";
  const dirty = (
    form.name !== savedForm.name ||
    form.blurb !== savedForm.blurb ||
    form.description !== savedForm.description ||
    form.guidelines !== savedForm.guidelines ||
    form.isPublic !== savedForm.isPublic ||
    form.joinPolicy !== savedForm.joinPolicy
  );
  const handlersRef = useRef({
    onClose,
    previewFile,
    confirmDelete,
    confirmDiscard,
    requestLeave: () => {},
  });
  const membersQuery = useQuery({
    queryKey: ["members", community.id],
    queryFn: () => api.listCommunityMembers(community.id),
  });
  const detailQuery = useQuery({
    queryKey: ["community", community.slug],
    queryFn: () => api.getCommunity(community.slug),
  });
  const invitesQuery = useQuery({
    queryKey: ["community-invites", community.id],
    queryFn: () => api.listCommunityInvites(community.id),
  });
  const members = useMemo(() => {
    const data = membersQuery.data;
    return data ? [...data.owners, ...data.admins, ...data.online, ...data.offline] : [];
  }, [membersQuery.data]);

  function requestLeave() {
    if (dirty) {
      setLeaveAfterDiscard(true);
      setConfirmDiscard(true);
      return;
    }
    onClose?.();
  }
  handlersRef.current = { onClose, previewFile, confirmDelete, confirmDiscard, requestLeave };

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => dialogRef.current?.querySelector<HTMLElement>("button")?.focus(), 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !handlersRef.current.previewFile) {
        event.preventDefault();
        if (handlersRef.current.confirmDelete) {
          setConfirmDelete(false);
          return;
        }
        if (handlersRef.current.confirmDiscard) {
          setConfirmDiscard(false);
          return;
        }
        handlersRef.current.requestLeave();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current || handlersRef.current.previewFile || handlersRef.current.confirmDelete || handlersRef.current.confirmDiscard) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [dirty]);

  const cardSettings = useMutation({
    mutationFn: (patch: { allowMemberCards?: boolean; allowMemberAll?: boolean }) => api.updateCommunity(community.slug, patch),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["community", community.slug] }),
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
        queryClient.invalidateQueries({ queryKey: ["my-communities"] }),
      ]);
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const save = useMutation({
    mutationFn: () => api.updateCommunity(community.slug, {
      name: form.name.trim(),
      blurb: form.blurb,
      description: form.description,
      guidelines: form.guidelines,
      isPublic: form.isPublic,
      joinPolicy: form.joinPolicy,
    }),
    onSuccess: async () => {
      const nextSavedForm = { ...form, name: form.name.trim() };
      setForm(nextSavedForm);
      setSavedForm(nextSavedForm);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["community", community.slug] }),
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
        queryClient.invalidateQueries({ queryKey: ["my-communities"] }),
        queryClient.invalidateQueries({ queryKey: ["explore-communities"] }),
      ]);
      setLastSavedAt(new Date().toISOString());
      setLastSavedBy(me?.displayName || me?.username || "you");
      showInfoToast(`${copy.unit.settings} saved`);
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const updateMember = useMutation({
    mutationFn: ({ member, role }: { member: CommunityMember; role: "admin" | "member" }) =>
      api.updateCommunityMember(community.slug, member.id, { role }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["members", community.id] });
      showInfoToast("Member role updated");
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const removeMember = useMutation({
    mutationFn: (member: CommunityMember) => api.removeCommunityMember(community.slug, member.id),
    onSuccess: async (_data, member) => {
      const me = queryClient.getQueryData<{ id?: string }>(["me"]);
      if (me?.id && me.id === member.id) {
        setCommunityMembership(queryClient, { slug: community.slug, id: community.id, community }, { status: "not-member" });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["members", community.id] }),
        queryClient.invalidateQueries({ queryKey: ["community", community.slug] }),
        queryClient.invalidateQueries({ queryKey: ["my-communities"] }),
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
        queryClient.invalidateQueries({ queryKey: ["explore-communities"] }),
      ]);
      showInfoToast("Member removed");
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const makeInvite = useMutation({
    mutationFn: () => api.createCommunityInvite(community.slug),
    onSuccess: async (invite) => {
      const link = `${window.location.origin}/invite/${invite.code}`;
      setNewInviteLink(link);
      try {
        await navigator.clipboard.writeText(link);
        showInfoToast("Invite link copied");
      } catch {
        showErrorToast("Invite created, but the link could not be copied.");
      }
      await queryClient.invalidateQueries({ queryKey: ["community-invites", community.id] });
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const revokeInvite = useMutation({
    mutationFn: (inviteId: string) => api.revokeCommunityInvite(community.slug, inviteId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["community-invites", community.id] }),
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const updateAsset = useMutation({
    mutationFn: ({ asset, name, membersCanPost }: {
      asset: Asset;
      name: string;
      membersCanPost: boolean;
    }) => api.updateCommunityAsset(asset.id, {
      name,
      permissions: {
        ...asset.permissions,
        canPost: membersCanPost
          ? [...new Set([...asset.permissions.canPost, "member" as const])]
          : asset.permissions.canPost.filter((role) => role !== "member"),
      },
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["community", community.slug] });
      showInfoToast("Asset settings saved");
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const transfer = useMutation({
    mutationFn: () => api.transferCommunityOwnership(community.slug, nextOwnerId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
        queryClient.invalidateQueries({ queryKey: ["my-communities"] }),
        queryClient.invalidateQueries({ queryKey: ["community", community.slug] }),
      ]);
      showInfoToast("Ownership transferred");
      onClose?.();
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const removeCommunity = useMutation({
    mutationFn: () => api.deleteCommunity(community.slug),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["communities"] });
      showInfoToast(`${copy.unit.title} deletion scheduled`);
      onClose?.();
      router.push("/settings/communities");
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });

  async function uploadPhoto(file: File, onProgress: (percent: number) => void) {
    const result = await api.uploadCommunityImage(community.id, "icon", file, onProgress);
    if (result.kind !== "icon") throw new Error("The server returned an invalid icon response.");
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["community", community.slug] }),
      queryClient.invalidateQueries({ queryKey: ["communities"] }),
      queryClient.invalidateQueries({ queryKey: ["my-communities"] }),
    ]);
  }

  async function uploadBanner(file: File, onProgress: (percent: number) => void) {
    const result = await api.uploadCommunityImage(community.id, "banner", file, onProgress);
    if (result.kind !== "banner") throw new Error("The server returned an invalid banner response.");
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["community", community.slug] }),
      queryClient.invalidateQueries({ queryKey: ["communities"] }),
      queryClient.invalidateQueries({ queryKey: ["my-communities"] }),
      queryClient.invalidateQueries({ queryKey: ["explore-communities"] }),
    ]);
  }

  async function removeBanner() {
    try {
      await api.updateCommunity(community.slug, { removeBanner: true });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["community", community.slug] }),
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
        queryClient.invalidateQueries({ queryKey: ["my-communities"] }),
        queryClient.invalidateQueries({ queryKey: ["explore-communities"] }),
      ]);
      showInfoToast("Banner removed");
    } catch (error) {
      showErrorToast(friendlyErrorMessage(error));
    }
  }

  function updateForm<K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function copyInviteLink() {
    if (!newInviteLink) return;
    try {
      await navigator.clipboard.writeText(newInviteLink);
      showInfoToast("Invite link copied");
    } catch {
      showErrorToast("Could not copy the invite link.");
    }
  }

  const customAssets = (detailQuery.data?.assets ?? []).filter((asset) => !asset.isDefault);
  const title = settingsPage === "settings" ? copy.unit.settings : "Members & roles";

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div
          ref={dialogRef}
          className="flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-bg"
        >
          <header className="sticky top-0 z-sticky flex shrink-0 items-center gap-3 border-b border-border bg-bg-2 px-4 py-2 md:px-6">
            <button type="button" onClick={settingsPage === "members" ? () => setSettingsPage("settings") : requestLeave} aria-label={settingsPage === "members" ? `Back to ${copy.unit.settings.toLowerCase()}` : "Back"} className="flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text">
              <ArrowLeft />
            </button>
            <div className="min-w-0 flex-1">
              <h2 id="community-settings-title" className="font-heading text-base font-semibold">{title}</h2>
              <p className="truncate text-xs text-muted">{community.name}</p>
            </div>
            <span className="hidden text-xs text-muted sm:block">{dirty ? "Unsaved changes" : "Saved"}</span>
          </header>

          <main className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 md:px-6">
            {settingsPage === "settings" ? (
              <>
                <section aria-labelledby="community-profile-title" className={cardClass}>
                  <h3 id="community-profile-title" className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Profile</h3>
                  <div className="flex items-center gap-3">
                    <ClusterIcon label={community.name} initials={community.avatar} imageSrc={community.iconThumbUrl || community.iconUrl} size={64} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-text">{form.name || community.name}</p>
                      <p className="mt-1 line-clamp-2 text-xs text-muted">{form.blurb || "No short description yet."}</p>
                    </div>
                    <button type="button" onClick={() => photoInput.current?.click()} className="shrink-0 rounded-lg bg-[#18211c] border border-[#222c27] px-3 py-1.5 text-xs font-medium text-[#F5F7F2] hover:bg-[#222c27]">Change</button>
                    <input
                      ref={photoInput}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      aria-label={`Choose ${copy.unit.name} photo`}
                      onChange={(event) => { setPreviewKind("icon"); setPreviewFile(event.target.files?.[0] ?? null); event.target.value = ""; }}
                    />
                  </div>
                  <p className="mt-3 text-xs text-muted">PNG, JPG, or WebP. At least 256px on the shortest side. Up to 5 MB.</p>

                  <div className="mt-4">
                    <p className="mb-2 text-xs font-medium text-muted">Cover banner</p>
                    <div className="relative overflow-hidden rounded-xl border border-dashed border-[#222c27] bg-[#121a16]" style={{ aspectRatio: "3 / 1" }}>
                      {community.bannerUrl ? (
                        <img src={community.bannerUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <button type="button" onClick={() => bannerInput.current?.click()} className="flex h-full w-full flex-col items-center justify-center gap-1 text-[#7f8c85]">
                          <span className="text-2xl">+</span>
                          <span className="text-[11px]">Add a banner</span>
                        </button>
                      )}
                      {community.bannerUrl && (
                        <div className="absolute bottom-2 right-2 flex gap-2">
                          <button type="button" onClick={() => bannerInput.current?.click()} className="rounded-lg bg-[#18211c] px-3 py-1 text-xs text-[#F5F7F2] hover:bg-[#222c27]">Change</button>
                          <button type="button" onClick={() => void removeBanner()} className="rounded-lg bg-[#FF5C6C]/15 px-3 py-1 text-xs text-[#FF5C6C] hover:bg-[#FF5C6C]/25">Remove</button>
                        </div>
                      )}
                    </div>
                    <p className="mt-2 text-xs text-muted">JPG, PNG or WebP, up to 4 MB. Shown at the top of your cluster page.</p>
                    <input
                      ref={bannerInput}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      aria-label={`Choose ${copy.unit.name} banner`}
                      onChange={async (event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (!file) return;
                        if (!file.type.startsWith("image/")) { showErrorToast("Unsupported image type."); return; }
                        if (file.size > 4 * 1024 * 1024) { showErrorToast("Image too large (max 4 MB)."); return; }
                        try { await uploadBanner(file, () => {}); showInfoToast("Banner updated"); } catch (e) { showErrorToast(friendlyErrorMessage(e)); }
                      }}
                    />
                  </div>
                </section>

                <section aria-labelledby="community-about-title" className={cardClass}>
                  <h3 id="community-about-title" className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">About</h3>
                  <div className="space-y-3">
                    <label className={labelClass}>Name
                      <input className={fieldClass} maxLength={60} value={form.name} onChange={(event) => updateForm("name", event.target.value)} />
                    </label>
                    <label className={labelClass}>Short description
                      <input className={fieldClass} maxLength={200} value={form.blurb} onChange={(event) => updateForm("blurb", event.target.value)} />
                    </label>
                    <p className="text-xs font-medium text-muted">{savedForm.description?.trim() ? "Edit description" : "Add description"}</p>
                  {savedForm.description?.trim() && (
                    <div className="mt-2 rounded-lg border border-border bg-bg px-3 py-2 text-sm text-muted">{savedForm.description}</div>
                  )}
                  <GrowingTextarea label="Description" value={form.description} maxLength={300} onChange={(value) => updateForm("description", value)} />
                  {lastSavedAt && savedForm.description?.trim() && (
                    <p className="mt-2 text-xs text-muted">Last updated {new Date(lastSavedAt).toLocaleDateString()} by {lastSavedBy}</p>
                  )}
                  </div>
                </section>

                <section aria-labelledby="community-rules-title" className={cardClass}>
                  <h3 id="community-rules-title" className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Rules</h3>
                  <p className="text-xs font-medium text-muted">{savedForm.guidelines?.trim() ? "Edit guidelines" : "Add guidelines"}</p>
                  {savedForm.guidelines?.trim() && (
                    <div className="mt-2 rounded-lg border border-border bg-bg px-3 py-2 text-sm text-muted whitespace-pre-wrap">{savedForm.guidelines}</div>
                  )}
                  <GrowingTextarea label="Guidelines" value={form.guidelines} maxLength={5000} onChange={(value) => updateForm("guidelines", value)} />
                  {lastSavedAt && savedForm.guidelines?.trim() && (
                    <p className="mt-2 text-xs text-muted">Last updated {new Date(lastSavedAt).toLocaleDateString()} by {lastSavedBy}</p>
                  )}
                </section>

                <button type="button" onClick={() => setModerationOpen(true)} className={`${cardClass} flex w-full items-center gap-3 text-left hover:border-blue-border`}>
                  <Shield className="h-5 w-5 shrink-0 text-lime" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-text">Moderation</span>
                    <span className="mt-1 block text-xs text-muted">Reports, restrictions, history and structured rules.</span>
                  </span>
                  <span aria-hidden="true" className="text-lg text-muted">›</span>
                </button>

                <section aria-labelledby="community-privacy-title" className={cardClass}>
                  <h3 id="community-privacy-title" className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Privacy</h3>
                  <div className="flex items-center justify-between gap-4 border-b border-border/70 pb-3">
                    <div>
                      <p className="text-sm font-medium text-text">{copy.unit.publicLabel}</p>
                      <p className="mt-1 text-xs text-muted">Public {copy.unit.plural} are discoverable; private {copy.unit.plural} are invite link only.</p>
                    </div>
                    <Toggle checked={form.isPublic} onChange={(value) => updateForm("isPublic", value)} label={copy.unit.publicLabel} />
                  </div>
                  <label className={`${labelClass} mt-3 block`}>Join policy
                    <Select
                      aria-label="Join policy"
                      value={form.joinPolicy}
                      options={[
                        { value: "open", label: "Anyone can join" },
                        { value: "request", label: "Request to join" },
                        { value: "invite-only", label: "Invite only" },
                      ]}
                      onChange={(value) => {
                        if (value === "open" || value === "request" || value === "invite-only") updateForm("joinPolicy", value);
                      }}
                      className={fieldClass}
                    />
                  </label>
                </section>

                <section aria-labelledby="community-cards-title" className={cardClass}>
                  <h3 id="community-cards-title" className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Notification cards</h3>
                  <div className="flex items-center justify-between gap-4 border-b border-border/70 pb-3">
                    <div>
                      <p className="text-sm font-medium text-text">Let members create cards</p>
                      <p className="mt-1 text-xs text-muted">Owner and admins can always create them</p>
                    </div>
                    <Toggle checked={detailQuery.data?.community?.allowMemberCards ?? community.allowMemberCards ?? true} onChange={(value) => cardSettings.mutate({ allowMemberCards: value })} label="Let members create cards" />
                  </div>
                  <p className="mt-3 text-xs text-muted">{(detailQuery.data?.community?.allowMemberCards ?? community.allowMemberCards ?? true) ? "Members can create cards in any asset where they can send messages. #general is open to everyone. Admin-only assets stay admin-only." : "Only the owner and admins can create notification cards. Members still send normal messages."}</p>
                  <div className="mt-3 rounded-lg border border-border/70 bg-bg px-3 py-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">What a member sees in the plus menu</p>
                    <p className="mt-1.5 flex items-center justify-between text-sm text-text"><span>Notification card</span><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${(detailQuery.data?.community?.allowMemberCards ?? community.allowMemberCards ?? true) ? "bg-lime/15 text-lime" : "bg-surface text-muted"}`}>{(detailQuery.data?.community?.allowMemberCards ?? community.allowMemberCards ?? true) ? "Available" : "Hidden"}</span></p>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-4 border-t border-border/70 pt-3">
                    <div>
                      <p className="text-sm font-medium text-text">Let members use @all</p>
                      <p className="mt-1 text-xs text-muted">Members can notify everyone in this {copy.unit.name} with @all. Owner and admins can always use it.</p>
                    </div>
                    <Toggle checked={detailQuery.data?.community?.allowMemberAll ?? community.allowMemberAll ?? true} onChange={(value) => cardSettings.mutate({ allowMemberAll: value })} label="Let members use @all" />
                  </div>
                  <p className="mt-3 text-xs text-muted">{(detailQuery.data?.community?.allowMemberAll ?? community.allowMemberAll ?? true) ? "Members can use @all in messages and cards, within the hourly and daily limits." : "Only the owner and admins can use @all. Members can still type @all; it is sent as plain text."}</p>
                </section>

                <section aria-labelledby="community-invites-title" className={cardClass}>
                  <h3 id="community-invites-title" className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Invite link</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 flex-1 truncate rounded-lg border border-border bg-bg px-3 py-2.5 text-xs text-muted" title={newInviteLink}>
                      {newInviteLink || "Create or reset a link to show it here."}
                    </p>
                    <button type="button" onClick={() => void copyInviteLink()} disabled={!newInviteLink} className="rounded-lg border border-border px-3 py-2 text-xs text-text hover:bg-surface disabled:opacity-50">Copy</button>
                    <button type="button" onClick={() => makeInvite.mutate()} disabled={makeInvite.isPending} className="rounded-lg border border-border px-3 py-2 text-xs text-text hover:bg-surface disabled:opacity-50">{makeInvite.isPending ? "Resetting…" : "Reset link"}</button>
                  </div>
                  {invitesQuery.isError && !invitesQuery.data && <p role="alert" className="mt-2 text-xs text-red-300">Could not load active invites.</p>}
                  {(invitesQuery.data?.items.length ?? 0) > 0 && (
                    <details className="group mt-3 border-t border-border/70 pt-2">
                      <summary className="cursor-pointer list-none text-xs text-muted">Active links ({invitesQuery.data?.items.length ?? 0})</summary>
                      <ul className="mt-2 divide-y divide-border">
                        {(invitesQuery.data?.items ?? []).map((invite) => (
                          <li key={invite.id} className="flex items-center gap-3 py-2 text-xs">
                            <span className="min-w-0 flex-1 truncate text-muted">Expires {new Date(invite.expiresAt).toLocaleDateString()} · {invite.uses} uses</span>
                            <button type="button" onClick={() => revokeInvite.mutate(invite.id)} disabled={revokeInvite.isPending} className="rounded px-2 py-1 text-red-300 hover:bg-red-400/10">Revoke</button>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </section>

                <button type="button" onClick={() => setSettingsPage("members")} className={`${cardClass} flex w-full items-center gap-3 text-left hover:border-blue-border`}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold uppercase tracking-wide text-muted">Admins</span>
                    <span className="mt-1 block text-sm font-medium text-text">Members and roles</span>
                    <span className="mt-1 block text-xs text-muted">{copy.unit.permissions}</span>
                  </span>
                  <span aria-hidden="true" className="text-lg text-muted">›</span>
                </button>

                {isOwner && (
                  <section aria-labelledby="community-danger-title" className="rounded-xl border border-red-400/40 bg-red-400/[0.03] p-4">
                    <h3 id="community-danger-title" className="text-xs font-semibold uppercase tracking-wide text-red-300">Danger zone</h3>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-text">{copy.unit.deleteLabel}</p>
                        <p className="mt-1 text-xs text-muted">Deletion is scheduled and the {copy.unit.name} is hidden immediately.</p>
                      </div>
                      <button type="button" onClick={() => { setTypedCommunityName(""); setConfirmDelete(true); }} className="rounded-lg border border-red-400/50 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-400/10">{copy.unit.deleteLabel}</button>
                    </div>
                  </section>
                )}
              </>
            ) : (
              <>
                <section aria-labelledby="community-members-title" className={cardClass}>
                  <h3 id="community-members-title" className="text-xs font-semibold uppercase tracking-wide text-muted">Members & roles</h3>
                  {membersQuery.isError && !membersQuery.data && <p role="alert" className="mt-3 text-xs text-red-300">Could not load {copy.unit.name} members.</p>}
                  <ul className="mt-2 divide-y divide-border">
                    {members.map((member) => (
                      <li key={member.id} className="flex flex-wrap items-center gap-3 py-2.5">
                        <span className="relative shrink-0">
                          {member.avatar ? <Avatar avatar={member.avatar} size={28} imageSize="small" alt={`${member.username} avatar`} shape="circle" /> : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-hi text-[10px] font-semibold">{getInitials(member.username)}</span>}
                        </span>
                        <span className="min-w-0 flex-1 text-sm"><Username username={member.username} size={14} /><span className="ml-2 text-xs capitalize text-muted">{member.role}</span></span>
                        {isOwner && member.role !== "owner" && (
                          <button type="button" onClick={() => updateMember.mutate({ member, role: member.role === "admin" ? "member" : "admin" })} disabled={updateMember.isPending} className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-text hover:bg-surface">
                            {member.role === "admin" ? "Remove admin" : "Make admin"}
                          </button>
                        )}
                        {member.role !== "owner" && (isOwner || (community.role === "admin" && member.role === "member")) && (
                          <button type="button" onClick={() => removeMember.mutate(member)} disabled={removeMember.isPending} className="rounded-lg px-2.5 py-1.5 text-xs text-red-300 hover:bg-red-400/10">Remove</button>
                        )}
                      </li>
                    ))}
                    {members.length === 0 && !membersQuery.isLoading && <li className="py-3 text-xs text-muted">No members found.</li>}
                  </ul>
                </section>

                <section aria-labelledby="community-assets-title" className={cardClass}>
                  <h3 id="community-assets-title" className="text-xs font-semibold uppercase tracking-wide text-muted">Custom assets</h3>
                  {detailQuery.isError && !detailQuery.data && <p role="alert" className="mt-3 text-xs text-red-300">Could not load {copy.unit.name} assets.</p>}
                  <ul className="mt-2 divide-y divide-border">
                    {customAssets.map((asset) => {
                      const name = assetNames[asset.id] ?? asset.name;
                      const membersCanPost = assetMemberPosting[asset.id] ?? asset.permissions.canPost.includes("member");
                      return (
                        <li key={asset.id} className="flex flex-wrap items-center gap-3 py-3">
                          <label className="min-w-[160px] flex-1 text-xs text-muted">Name
                            <input className={fieldClass} value={name} maxLength={24} onChange={(event) => setAssetNames((current) => ({ ...current, [asset.id]: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") }))} />
                          </label>
                          <div className="flex items-center gap-2 text-xs text-muted">
                            <span>Members can post</span>
                            <Toggle checked={membersCanPost} onChange={(value) => setAssetMemberPosting((current) => ({ ...current, [asset.id]: value }))} label={`Members can post ${asset.name}`} />
                          </div>
                          <button type="button" onClick={() => updateAsset.mutate({ asset, name, membersCanPost })} disabled={updateAsset.isPending || name.length < 2} className="rounded-lg border border-border px-3 py-2 text-xs text-text hover:bg-surface disabled:opacity-50">Save</button>
                        </li>
                      );
                    })}
                  </ul>
                  {customAssets.length === 0 && <p className="mt-2 text-xs text-muted">No custom assets yet. Add one from the {copy.unit.name} asset list.</p>}
                </section>

                {isOwner && (
                  <section aria-labelledby="community-transfer-title" className={cardClass}>
                    <h3 id="community-transfer-title" className="text-xs font-semibold uppercase tracking-wide text-muted">Ownership</h3>
                    <label className={`${labelClass} mt-3 block`}>Transfer ownership to
                      <Select
                        aria-label="Transfer ownership to"
                        value={nextOwnerId}
                        placeholder={`Choose a ${copy.unit.name} member`}
                        options={members.filter((member) => member.role !== "owner").map((member) => ({ value: member.id, label: formatUsername(member.username) }))}
                        onChange={setNextOwnerId}
                        className={fieldClass}
                      />
                    </label>
                    <button type="button" onClick={() => transfer.mutate()} disabled={!nextOwnerId || transfer.isPending} className="mt-3 rounded-lg border border-border px-3 py-2 text-xs text-text hover:bg-surface disabled:opacity-50">{transfer.isPending ? "Transferring…" : "Transfer ownership"}</button>
                  </section>
                )}
              </>
            )}
          </main>

          {dirty && (
            <footer className="sticky bottom-0 z-sticky flex shrink-0 items-center justify-between gap-3 border-t border-border bg-panel px-4 py-3 md:px-6">
              <button type="button" onClick={() => { setLeaveAfterDiscard(false); setConfirmDiscard(true); }} disabled={save.isPending} className="rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface disabled:opacity-40">Discard</button>
              <button type="button" onClick={() => save.mutate()} disabled={save.isPending || !form.name.trim()} className="rounded-lg bg-[#38c0ff] px-4 py-2 text-sm font-semibold text-[#0B0D0B] hover:bg-[#5ccbff] disabled:cursor-not-allowed disabled:opacity-50">
                {save.isPending ? "Saving…" : "Save changes"}
              </button>
            </footer>
          )}
        </div>
      </div>

      {moderationOpen && (
        <ClusterModerationModal slug={community.slug} onClose={() => setModerationOpen(false)} />
      )}

      {previewFile && (
        <CommunityPhotoPreview
          file={previewFile}
          communityName={community.name}
          onCancel={() => setPreviewFile(null)}
          onChooseAnother={() => photoInput.current?.click()}
          onReplace={setPreviewFile}
          onUsePhoto={previewKind === "banner" ? uploadBanner : uploadPhoto}
        />
      )}

      {confirmDelete && (
        <OverlayPortal>
          <div className="flex min-h-0 flex-1 items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="delete-community-title">
            <section className="w-full max-w-[480px] rounded-2xl border border-red-400/40 glass-surface p-5">
              <h2 id="delete-community-title" className="font-heading text-base font-semibold">Delete {community.name}?</h2>
              <p className="mt-2 text-sm text-muted">The {copy.unit.name} will be hidden immediately and permanently deleted after seven days. Type the {copy.unit.name} name to continue.</p>
              <label className={`${labelClass} mt-4 block`}>{copy.unit.nameLabel}
                <input className={fieldClass} value={typedCommunityName} onChange={(event) => setTypedCommunityName(event.target.value)} autoComplete="off" />
              </label>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-lg border border-border px-3 py-2 text-sm text-muted hover:bg-surface">Cancel</button>
                <button type="button" onClick={() => removeCommunity.mutate()} disabled={typedCommunityName !== community.name || removeCommunity.isPending} className="rounded-lg bg-red-500 px-3 py-2 text-sm font-semibold text-white hover:bg-red-400 disabled:cursor-not-allowed disabled:opacity-50">{removeCommunity.isPending ? "Deleting…" : copy.unit.deleteLabel}</button>
              </div>
            </section>
          </div>
        </OverlayPortal>
      )}

      {confirmDiscard && (
        <OverlayPortal>
          <div className="flex min-h-0 flex-1 items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="discard-community-title">
            <section className="w-full max-w-[440px] rounded-2xl border border-[rgba(255,255,255,0.08)] glass-surface p-5">
              <h2 id="discard-community-title" className="font-heading text-base font-semibold">Discard unsaved changes?</h2>
              <p className="mt-2 text-sm text-muted">Your {copy.unit.name} settings changes will be lost.</p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setConfirmDiscard(false)} className="rounded-lg border border-border px-3 py-2 text-sm text-muted hover:bg-surface">Keep editing</button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDiscard(false);
                    setForm(savedForm);
                    if (leaveAfterDiscard) onClose?.();
                    else setSettingsPage("settings");
                  }}
                  className="rounded-lg bg-[#38c0ff] px-3 py-2 text-sm font-semibold text-[#0B0D0B] hover:bg-[#5ccbff]"
                >
                  {leaveAfterDiscard ? "Discard and leave" : "Discard changes"}
                </button>
              </div>
            </section>
          </div>
        </OverlayPortal>
      )}
    </div>
  );
}
