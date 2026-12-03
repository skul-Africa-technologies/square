"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Username } from "@/components/ui/Username";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { validateUpload } from "@/lib/upload";

export function SettingsView() {
  const [displayName, setDisplayName] = useState("Amaka Eze");
  const [bio, setBio] = useState("Building campus products.");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const qc = useQueryClient();
  const { data: blocked } = useQuery({ queryKey: ["blocked"], queryFn: () => api.listBlocked() }); // PROPOSED
  const unblock = useMutation({ mutationFn: (u: string) => api.unblockUser(u), onSuccess: () => qc.invalidateQueries({ queryKey: ["blocked"] }) }); // PROPOSED
  const save = async () => {
    setSaving(true); setMsg("");
    try { await api.updateMe({ displayName, bio }); setMsg("Saved"); }
    catch { setMsg("Could not save. Try again."); }
    finally { setSaving(false); }
  };
  return (
    <div className="p-4 lg:p-6 max-w-2xl mx-auto space-y-6">
      <h1 className="font-heading text-2xl font-semibold">Settings</h1>
      <section className="rounded-xl border bg-surface p-4 space-y-4">
        <h2 className="font-heading font-semibold">Profile</h2>
        <div>
          <label className="text-sm mb-1 block">Display name</label>
          <Input value={displayName} onChange={e => setDisplayName(e.target.value)} autoComplete="name" />
        </div>
        <div>
          <label className="text-sm mb-1 block">Bio</label>
          <Input value={bio} onChange={e => setBio(e.target.value)} />
        </div>
        <div className="flex items-center gap-3">
          <Button onClick={save} disabled={saving}>{saving ? "Saving..." : "Save changes"}</Button>
          {msg && <span className="text-sm text-muted">{msg}</span>}
        </div>
      </section>
      <section className="rounded-xl border bg-surface p-4 space-y-3">
        <h2 className="font-heading font-semibold">Avatar</h2>
        <p className="text-sm text-muted">Choose from the Square avatar library.</p>
        <a href="/settings/avatar" className="inline-flex items-center rounded-lg border bg-bg-2 px-3 py-2 text-sm cursor-pointer hover:bg-surface-hi">
          Change avatar
        </a>
      </section>
      <section className="rounded-xl border bg-surface p-4 space-y-3">
        <h2 className="font-heading font-semibold">Blocked users</h2>
        {(blocked || []).length === 0 && <p className="text-sm text-muted">No blocked users.</p>}
        <div className="space-y-2">
          {(blocked || []).map(u => (
            <div key={u.id} className="flex items-center justify-between rounded-lg border bg-bg-2 p-2">
              <span className="text-sm"><Username username={u.username} rank={u.rank} size={14} /></span>
              <Button size="sm" variant="secondary" onClick={() => unblock.mutate(u.username)} disabled={unblock.isPending}>Unblock</Button>
            </div>
          ))}
        </div>
      </section>
      <section className="rounded-xl border bg-surface p-4">
        <h2 className="font-heading font-semibold mb-1">Wallet</h2>
        <p className="text-sm text-muted">Coming later</p>
      </section>
    </div>
  );
}
