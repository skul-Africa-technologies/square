"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Ellipsis, LockKeyhole, Volume2, VolumeX } from "lucide-react";
import { ADD_ASSET_ROLES, type Asset, type AssetPermissions, type Role } from "@square/shared";
import { api } from "@/lib/api";
import clsx from "clsx";
import { Menu } from "@/components/ui/dropdown";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { AssetIconPicker } from "./AssetKindIcon";
import { effectiveAssetIcon } from "@square/shared";

const mutedStorageKey = "square:muted-assets";

function canManage(role: Role | null): boolean {
  return role !== null && (ADD_ASSET_ROLES as readonly Role[]).includes(role);
}

function readMutedAssets(): string[] {
  try {
    const stored = localStorage.getItem(mutedStorageKey);
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    return Array.isArray(parsed) && parsed.every((id) => typeof id === "string") ? parsed : [];
  } catch {
    return [];
  }
}

export function AssetRowActions({ asset, communitySlug, role, className, children }: {
  asset: Asset;
  communitySlug: string;
  role: Role | null;
  className?: string;
  children?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const [muted, setMuted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<AssetPermissions>(asset.permissions);
  const [iconValue, setIconValue] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const touchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPress = useRef(false);
  const removable = canManage(role) && !asset.isDefault;
  const canEditPermissions = role === "owner";
  const canManageAsset = canManage(role);

  useEffect(() => {
    setMuted(readMutedAssets().includes(asset.id));
  }, [asset.id]);

  useEffect(() => () => {
    if (touchTimer.current) clearTimeout(touchTimer.current);
  }, []);

  const remove = useMutation({
    mutationFn: () => api.deleteAsset(asset.id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["community", communitySlug] }),
        queryClient.invalidateQueries({ queryKey: ["community-assets", communitySlug] }),
      ]);
      setConfirming(false);
      setOpen(false);
    },
  });
  const edit = useMutation({
    mutationFn: async () => {
      const currentIcon = effectiveAssetIcon(asset);
      const iconChanged = (iconValue ?? undefined) !== (currentIcon ?? undefined);
      if (iconChanged) await api.updateCommunityAsset(asset.id, { icon: iconValue });
      if (JSON.stringify(permissions) !== JSON.stringify(asset.permissions)) { await api.updateAssetPermissions(asset.id, permissions); }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["community", communitySlug] });
      setEditing(false);
    },
  });

  const toggleMute = () => {
    try {
      const next = new Set(readMutedAssets());
      if (next.has(asset.id)) next.delete(asset.id);
      else next.add(asset.id);
      localStorage.setItem(mutedStorageKey, JSON.stringify([...next]));
      setMuted(next.has(asset.id));
      return true;
    } catch {
      setActionError("Could not save this asset's mute setting.");
      return false;
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/c/${communitySlug}/${asset.slug}`);
      setCopied(true);
      return true;
    } catch {
      setActionError("Could not copy the asset link.");
      return false;
    }
  };

  const togglePermission = (field: keyof AssetPermissions, targetRole: Role, checked: boolean) => {
    setPermissions((current) => {
      const updated = { ...current, [field]: checked
        ? [...new Set([...current[field], targetRole])]
        : current[field].filter((value) => value !== targetRole) };
      if (field === "canRead" && !checked) {
        updated.canPost = updated.canPost.filter((value) => value !== targetRole);
        updated.canPin = updated.canPin.filter((value) => value !== targetRole);
      }
      return updated;
    });
  };

  return (
    <div
      ref={rootRef}
      className={clsx("group relative", className)}
      onContextMenu={(event) => { if (canManageAsset) { event.preventDefault(); anchorRef.current = rootRef.current; setOpen(true); } }}
      onTouchStart={() => {
        if (!canManageAsset) return;
        if (touchTimer.current) clearTimeout(touchTimer.current);
        longPress.current = false;
        touchTimer.current = setTimeout(() => { longPress.current = true; anchorRef.current = rootRef.current; setOpen(true); }, 500);
      }}
      onTouchEnd={(event) => {
        if (touchTimer.current) clearTimeout(touchTimer.current);
        touchTimer.current = null;
        if (longPress.current) event.preventDefault();
      }}
      onTouchMove={() => {
        if (touchTimer.current) clearTimeout(touchTimer.current);
        touchTimer.current = null;
      }}
      onTouchCancel={() => {
        if (touchTimer.current) clearTimeout(touchTimer.current);
        touchTimer.current = null;
      }}
      onClickCapture={(event) => {
        if (longPress.current) {
          event.preventDefault();
          event.stopPropagation();
          longPress.current = false;
        }
      }}
    >
      {children}
      {canManageAsset && (
        <Menu
          ariaLabel={`Asset actions for # ${asset.name}`}
          open={open}
          onOpenChange={setOpen}
          anchorRef={anchorRef}
          align="end"
          minWidth={176}
          trigger={(triggerProps) => (
            <button
              type="button"
              aria-label={`Asset options # ${asset.name}`}
              aria-haspopup={triggerProps.hasPopup}
              aria-expanded={triggerProps.open}
              aria-controls={triggerProps.open ? triggerProps.controls : undefined}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                anchorRef.current = event.currentTarget;
                triggerProps.onClick();
              }}
              onKeyDown={triggerProps.onKeyDown}
              className="absolute right-1 top-1/2 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:bg-surface-hi hover:text-text focus-visible:opacity-100 md:flex md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
            >
              <Ellipsis className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        >
          {(closeMenu) => (
            <>
              <button type="button" role="menuitem" onClick={() => { if (toggleMute()) closeMenu(); }} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-muted hover:bg-surface hover:text-text md:min-h-10">
                {muted ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                {muted ? "Unmute" : "Mute"}
              </button>
              <button type="button" role="menuitem" onClick={() => { void copyLink().then((success) => { if (success) closeMenu(); }); }} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-muted hover:bg-surface hover:text-text md:min-h-10">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? "Link copied" : "Copy link"}
              </button>
              {canManageAsset && (
                <button type="button" role="menuitem" onClick={() => { setPermissions(asset.permissions); setIconValue(effectiveAssetIcon(asset) ?? null); setEditing(true); closeMenu(); }} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-muted hover:bg-surface hover:text-text md:min-h-10">
                  <LockKeyhole className="h-4 w-4" />
                  Edit asset
                </button>
              )}
              {removable && (
                <button type="button" role="menuitem" onClick={() => { setConfirming(true); closeMenu(); }} className="flex min-h-11 w-full items-center rounded-lg px-2 text-left text-sm text-red-300 hover:bg-red-400/10 md:min-h-10">
                  Remove asset
                </button>
              )}
              {actionError && <p role="alert" className="px-2 py-1 text-[11px] text-red-300">{actionError}</p>}
            </>
          )}
        </Menu>
      )}
      {confirming && (
        <OverlayPortal>
          <div className="flex min-h-0 flex-1 items-end justify-center bg-black/65 p-0 sm:items-center sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirming(false); }}>
            <section role="dialog" aria-modal="true" aria-labelledby={`remove-asset-${asset.id}`} className="w-full max-w-[480px] rounded-t-[var(--sheet-radius)] border border-[rgba(255,255,255,0.08)] glass-surface p-5 sm:rounded-2xl">
              <h2 id={`remove-asset-${asset.id}`} className="font-heading text-base font-semibold">Remove # {asset.name}?</h2>
              <p className="mt-2 text-sm text-muted">Its content will be deleted.</p>
              {remove.isError && <p role="alert" className="mt-3 text-xs text-red-300">Could not remove the asset. Try again.</p>}
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setConfirming(false)} className="rounded-lg border border-border px-3 py-2 text-sm text-muted hover:bg-surface">Cancel</button>
                <button type="button" onClick={() => remove.mutate()} disabled={remove.isPending} className="rounded-lg bg-red-500 px-3 py-2 text-sm font-semibold text-white hover:bg-red-400 disabled:opacity-50">{remove.isPending ? "Removing…" : "Remove asset"}</button>
              </div>
            </section>
          </div>
        </OverlayPortal>
      )}
      {editing && (
        <OverlayPortal>
          <div className="flex min-h-0 flex-1 items-end justify-center bg-black/65 p-0 sm:items-center sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditing(false); }}>
            <section role="dialog" aria-modal="true" aria-labelledby={`edit-asset-${asset.id}`} className="w-full max-w-[480px] rounded-t-[var(--sheet-radius)] border border-[rgba(255,255,255,0.08)] glass-surface p-5 sm:rounded-2xl">
              <h2 id={`edit-asset-${asset.id}`} className="font-heading text-base font-semibold">Edit {asset.name}</h2>
            <div className="mt-4 space-y-3">
              {canManageAsset && (
                <div className="rounded-lg border border-border p-3">
                  <AssetIconPicker value={iconValue} onChange={setIconValue} />
                </div>
              )}
              {canEditPermissions && (["canRead", "canPost", "canPin"] as const).map((field) => (
                <fieldset key={field} className="rounded-lg border border-border p-3">
                  <legend className="px-1 text-xs font-semibold text-muted">{field === "canRead" ? "Can read" : field === "canPost" ? "Can post" : "Can pin"}</legend>
                  <div className="mt-1 flex flex-wrap gap-3">
                    {(["owner", "admin", "member"] as const).map((targetRole) => (
                      <label key={targetRole} className="flex items-center gap-1.5 text-xs capitalize text-muted">
                        <input
                          type="checkbox"
                          checked={permissions[field].includes(targetRole)}
                          disabled={field !== "canRead" && !permissions.canRead.includes(targetRole)}
                          onChange={(event) => togglePermission(field, targetRole, event.target.checked)}
                        />
                        {targetRole}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
            {edit.isError && <p role="alert" className="mt-3 text-xs text-red-300">Could not save changes.</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-border px-3 py-2 text-sm text-muted hover:bg-surface">Cancel</button>
              <button type="button" onClick={() => edit.mutate()} disabled={edit.isPending} className="rounded-lg bg-lime px-3 py-2 text-sm font-semibold text-bg hover:bg-lime-hover disabled:opacity-50">{edit.isPending ? "Saving…" : "Save changes"}</button>
            </div>
            </section>
          </div>
        </OverlayPortal>
      )}
    </div>
  );
}
