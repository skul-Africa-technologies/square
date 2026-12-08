"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatUsername, type Asset, type Community, type CommunityMember } from "@square/shared";
import { api } from "@/lib/api";
import { showErrorToast, showInfoToast, friendlyErrorMessage } from "@/lib/errors";
import { CommunityPhotoPreview } from "@/components/communities/CommunityPhotoPreview";
import { Username } from "@/components/ui/Username";
import { HexBadge } from "@/components/ui/redesign";
import { Select } from "@/components/ui/dropdown";

type SettingsForm = {
  name: string;
  blurb: string;
  description: string;
  guidelines: string;
  isPublic: boolean;
  joinPolicy: "open" | "request" | "invite-only";
};

const fieldClass = "mt-1 h-10 w-full rounded-lg border border-border bg-bg-2 px-3 text-sm text-text outline-none focus:border-blue";
const textAreaClass = "mt-1 w-full resize-y rounded-lg border border-border bg-bg-2 px-3 py-2 text-sm text-text outline-none focus:border-blue";

export function CommunitySettingsModal({ community, onClose }: {
  community: Community;
  onClose: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const dialogRef = useRef<HTMLDivElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [portalReady, setPortalReady] = useState(false);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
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
  const isOwner = community.role === "owner";
  const handlersRef = useRef({ onClose, previewFile });
  handlersRef.current = { onClose, previewFile };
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

  useEffect(() => setPortalReady(true), []);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusFirst = window.setTimeout(() => dialogRef.current?.querySelector<HTMLElement>("button")?.focus(), 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !handlersRef.current.previewFile) {
        event.preventDefault();
        handlersRef.current.onClose();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current || handlersRef.current.previewFile) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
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
      window.clearTimeout(focusFirst);
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, []);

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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["community", community.slug] }),
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
        queryClient.invalidateQueries({ queryKey: ["my-communities"] }),
      ]);
      showInfoToast("Community settings saved");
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
    mutationFn: (memberId: string) => api.removeCommunityMember(community.slug, memberId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["members", community.id] }),
        queryClient.invalidateQueries({ queryKey: ["community", community.slug] }),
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
      await queryClient.invalidateQueries({ queryKey: ["communities"] });
      showInfoToast("Ownership transferred");
      onClose();
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const removeCommunity = useMutation({
    mutationFn: () => api.deleteCommunity(community.slug),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["communities"] });
      showInfoToast("Community deletion scheduled");
      onClose();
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

  function updateForm<K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  if (!portalReady) return null;

  return createPortal((
    <>
      <div
        className="fixed inset-0 z-[55] flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="community-settings-title"
        onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
      >
        <div ref={dialogRef} className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-[var(--sheet-radius)] border border-border bg-bg-2 p-4 sm:rounded-2xl sm:p-6">
          <div className="mb-5 flex items-center gap-3">
            <HexBadge label={community.name} initials={community.avatar} imageSrc={community.iconThumbUrl || community.iconUrl} size={40} />
            <div className="min-w-0 flex-1">
              <h2 id="community-settings-title" className="font-heading truncate text-lg font-semibold">Community settings</h2>
              <p className="truncate text-xs text-muted">{community.name}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close settings" className="rounded-lg p-2 text-muted hover:bg-surface hover:text-text">×</button>
          </div>

          <section className="rounded-xl border border-border p-4">
            <h3 className="text-sm font-semibold">Overview</h3>
            <div className="mt-3 flex items-center gap-3">
              <HexBadge label={community.name} initials={community.avatar} imageSrc={community.iconThumbUrl || community.iconUrl} size={64} />
              <div>
                <p className="text-sm font-medium">Community photo</p>
                <p className="mt-1 text-xs text-muted">Square PNG, JPG, or WebP; 256–2048px and up to 2 MB.</p>
                <button type="button" onClick={() => photoInput.current?.click()} className="mt-2 rounded-lg border border-border px-3 py-1.5 text-xs text-text hover:bg-surface">Change photo</button>
                <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose community photo" onChange={(event) => { setPreviewFile(event.target.files?.[0] ?? null); event.target.value = ""; }} />
              </div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-muted">Name<input className={fieldClass} maxLength={60} value={form.name} onChange={(event) => updateForm("name", event.target.value)} /></label>
              <label className="text-xs text-muted">Short description<input className={fieldClass} maxLength={200} value={form.blurb} onChange={(event) => updateForm("blurb", event.target.value)} /></label>
            </div>
            <label className="mt-3 block text-xs text-muted">Description (300 characters maximum)<textarea className={textAreaClass} rows={3} maxLength={300} value={form.description} onChange={(event) => updateForm("description", event.target.value)} /></label>
            <label className="mt-3 block text-xs text-muted">Guidelines<textarea className={textAreaClass} rows={4} maxLength={2000} value={form.guidelines} onChange={(event) => updateForm("guidelines", event.target.value)} /></label>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-xs text-muted">
                <input type="checkbox" checked={form.isPublic} onChange={(event) => updateForm("isPublic", event.target.checked)} />
                Public community
              </label>
              <label className="text-xs text-muted">Join policy
                <Select
                  aria-label="Join policy"
                  value={form.joinPolicy}
                  options={[
                    { value: "open", label: "Anyone can join" },
                    { value: "request", label: "Request to join" },
                    { value: "invite-only", label: "Invite only" },
                  ]}
                  onChange={(value) => {
                    if (value === "open" || value === "request" || value === "invite-only") {
                      updateForm("joinPolicy", value);
                    }
                  }}
                  className={fieldClass}
                />
              </label>
            </div>
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={() => save.mutate()} disabled={save.isPending || !form.name.trim()} className="rounded-lg bg-lime px-4 py-2 text-sm font-semibold text-bg hover:bg-lime-hover disabled:opacity-50">{save.isPending ? "Saving…" : "Save settings"}</button>
            </div>
          </section>

          <section className="mt-4 rounded-xl border border-border p-4">
            <div className="flex items-center justify-between gap-3">
              <div><h3 className="text-sm font-semibold">Invites</h3><p className="mt-1 text-xs text-muted">Reset the invite link to invalidate older links.</p></div>
              <button type="button" onClick={() => makeInvite.mutate()} disabled={makeInvite.isPending} className="shrink-0 rounded-lg border border-border px-3 py-2 text-xs text-text hover:bg-surface disabled:opacity-50">{makeInvite.isPending ? "Resetting…" : "Reset invite link"}</button>
            </div>
            {newInviteLink && <p className="mt-3 break-all rounded-lg bg-surface p-2 text-xs text-muted" role="status">{newInviteLink}</p>}
            {invitesQuery.isError && <p role="alert" className="mt-3 text-xs text-red-300">Could not load active invites.</p>}
            <ul className="mt-3 divide-y divide-border">
              {(invitesQuery.data?.items ?? []).map((invite) => (
                <li key={invite.id} className="flex items-center gap-3 py-2 text-xs">
                  <span className="min-w-0 flex-1 truncate text-muted">Expires {new Date(invite.expiresAt).toLocaleDateString()} · {invite.uses} uses</span>
                  <button type="button" onClick={() => revokeInvite.mutate(invite.id)} disabled={revokeInvite.isPending} className="rounded px-2 py-1 text-red-300 hover:bg-red-400/10">Revoke</button>
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-4 rounded-xl border border-border p-4">
            <h3 className="text-sm font-semibold">Members</h3>
            {membersQuery.isError && <p role="alert" className="mt-3 text-xs text-red-300">Could not load community members.</p>}
            <ul className="mt-2 divide-y divide-border">
              {members.map((member) => (
                <li key={member.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm"><Username username={member.username} size={14} /><span className="ml-2 text-xs capitalize text-muted">{member.role}</span></span>
                  {isOwner && member.role !== "owner" && (
                    <button type="button" onClick={() => updateMember.mutate({ member, role: member.role === "admin" ? "member" : "admin" })} disabled={updateMember.isPending} className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-text hover:bg-surface">
                      {member.role === "admin" ? "Remove admin" : "Make admin"}
                    </button>
                  )}
                  {member.role !== "owner" && (isOwner || (community.role === "admin" && member.role === "member")) && (
                    <button type="button" onClick={() => removeMember.mutate(member.id)} disabled={removeMember.isPending} className="rounded-lg px-2.5 py-1.5 text-xs text-red-300 hover:bg-red-400/10">Remove</button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-4 rounded-xl border border-border p-4">
            <h3 className="text-sm font-semibold">Custom assets</h3>
            {detailQuery.isError && <p role="alert" className="mt-3 text-xs text-red-300">Could not load community assets.</p>}
            <ul className="mt-2 divide-y divide-border">
              {(detailQuery.data?.assets ?? []).filter((asset) => !asset.isDefault).map((asset) => {
                const name = assetNames[asset.id] ?? asset.name;
                const membersCanPost = assetMemberPosting[asset.id] ?? asset.permissions.canPost.includes("member");
                return (
                  <li key={asset.id} className="flex flex-wrap items-center gap-3 py-3">
                    <label className="min-w-[160px] flex-1 text-xs text-muted">Name
                      <input className={fieldClass} value={name} maxLength={24} onChange={(event) => setAssetNames((current) => ({ ...current, [asset.id]: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") }))} />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-muted">
                      <input type="checkbox" checked={membersCanPost} onChange={(event) => setAssetMemberPosting((current) => ({ ...current, [asset.id]: event.target.checked }))} />
                      Members can post
                    </label>
                    <button type="button" onClick={() => updateAsset.mutate({ asset, name, membersCanPost })} disabled={updateAsset.isPending || name.length < 2} className="rounded-lg border border-border px-3 py-2 text-xs text-text hover:bg-surface disabled:opacity-50">Save</button>
                  </li>
                );
              })}
            </ul>
            {(detailQuery.data?.assets ?? []).filter((asset) => !asset.isDefault).length === 0 && (
              <p className="mt-2 text-xs text-muted">No custom assets yet. Add one from the community asset list.</p>
            )}
          </section>

          {isOwner && (
            <section className="mt-4 rounded-xl border border-border p-4">
              <h3 className="text-sm font-semibold">Ownership and deletion</h3>
              <label className="mt-3 block text-xs text-muted">Transfer ownership to
                <Select
                  aria-label="Transfer ownership to"
                  value={nextOwnerId}
                  placeholder="Choose a community member"
                  options={members
                    .filter((member) => member.role !== "owner")
                    .map((member) => ({ value: member.id, label: formatUsername(member.username) }))}
                  onChange={setNextOwnerId}
                  className={fieldClass}
                />
              </label>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => transfer.mutate()} disabled={!nextOwnerId || transfer.isPending} className="rounded-lg border border-border px-3 py-2 text-xs text-text hover:bg-surface disabled:opacity-50">{transfer.isPending ? "Transferring…" : "Transfer ownership"}</button>
                <button type="button" onClick={() => setConfirmDelete(true)} className="rounded-lg border border-red-400/40 px-3 py-2 text-xs text-red-300 hover:bg-red-400/10">Delete community</button>
              </div>
            </section>
          )}

          <div className="mt-5 flex justify-end">
            <button type="button" onClick={onClose} className="rounded-lg border border-border px-4 py-2 text-sm text-muted hover:bg-surface">Close</button>
          </div>
        </div>
      </div>

      {previewFile && (
        <CommunityPhotoPreview
          file={previewFile}
          communityName={community.name}
          onCancel={() => setPreviewFile(null)}
          onChooseAnother={() => photoInput.current?.click()}
          onReplace={setPreviewFile}
          onUsePhoto={uploadPhoto}
        />
      )}
      {confirmDelete && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmDelete(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="delete-community-title" className="w-full max-w-[480px] rounded-t-[var(--sheet-radius)] border border-border bg-bg-2 p-5 sm:rounded-2xl">
            <h2 id="delete-community-title" className="font-heading text-base font-semibold">Delete {community.name}?</h2>
            <p className="mt-2 text-sm text-muted">The community will be hidden immediately and permanently deleted after seven days.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-lg border border-border px-3 py-2 text-sm text-muted hover:bg-surface">Cancel</button>
              <button type="button" onClick={() => removeCommunity.mutate()} disabled={removeCommunity.isPending} className="rounded-lg bg-red-500 px-3 py-2 text-sm font-semibold text-white hover:bg-red-400 disabled:opacity-50">{removeCommunity.isPending ? "Deleting…" : "Delete community"}</button>
            </div>
          </section>
        </div>
      )}
    </>
  ), document.body);
}
