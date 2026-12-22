'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Controller, useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { copy } from '@/lib/copy';
import { setCommunityMembership } from '@/lib/community-membership';
import { formatUsername, getInitials } from '@square/shared';
import type { Community, User, UserSettings } from '@square/shared';
import { useBack } from '@/lib/navigation';
import { useRouter } from 'next/navigation';
import { RobotAvatar, ClusterIcon } from '@/components/ui/redesign';
import { Username } from '@/components/ui/Username';
import { BackButton } from '@/components/ui/back-button';
import { showErrorToast, showInfoToast, friendlyErrorMessage } from '@/lib/errors';
import { AvatarPicker } from '@/components/avatar/AvatarPicker';
import { usePwa } from '@/components/pwa/PwaManager';
import { Select } from '@/components/ui/dropdown';
import { CommunitySettingsModal } from '@/components/communities/CommunitySettingsModal';
import { OverlayPortal } from '@/components/ui/OverlayPortal';
import { recordAuthReason } from '@/lib/auth-reason';

const RED = '#F87171';

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const p = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (name) {
    case 'user':
      return (
        <svg {...p}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4 3.5-6 8-6s8 2 8 6" />
        </svg>
      );
    case 'edit':
      return (
        <svg {...p}>
          <path d="M4 20l1-4 11-11 3 3-11 11z" />
        </svg>
      );
    case 'image':
      return (
        <svg {...p}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="9" cy="10" r="2" />
          <path d="m4 18 5-5 4 4 3-3 4 4" />
        </svg>
      );
    case 'trophy':
      return (
        <svg {...p}>
          <path d="M8 4h8v4a4 4 0 0 1-8 0zM8 5H4v2a4 4 0 0 0 4 4M16 5h4v2a4 4 0 0 1-4 4M12 12v4M8 20h8" />
        </svg>
      );
    case 'users':
      return (
        <svg {...p}>
          <circle cx="9" cy="8" r="3" />
          <path d="M3 20c0-3.5 2.5-5 6-5s6 1.5 6 5" />
          <circle cx="17" cy="9" r="2.5" />
          <path d="M16 15c3 0 5 1.5 5 5" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...p}>
          <path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z" />
        </svg>
      );
    case 'bell':
      return (
        <svg {...p}>
          <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6M10 19a2 2 0 0 0 4 0" />
        </svg>
      );
    case 'palette':
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="9" cy="9" r="1" />
          <circle cx="15" cy="9" r="1" />
          <circle cx="9" cy="15" r="1" />
        </svg>
      );
    case 'lock':
      return (
        <svg {...p}>
          <rect x="5" y="10" width="14" height="10" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </svg>
      );
    case 'help':
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17h.01" />
        </svg>
      );
    case 'logout':
      return (
        <svg {...p}>
          <path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9" />
        </svg>
      );
    case 'trash':
      return (
        <svg {...p}>
          <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
        </svg>
      );
    case 'chevron':
      return (
        <svg {...p}>
          <path d="m9 6 6 6-6 6" />
        </svg>
      );
    case 'back':
      return (
        <svg {...p}>
          <path d="m14 6-6 6 6 6" />
        </svg>
      );
    default:
      return null;
  }
}

function useReauthenticationNotice() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const outcome = url.searchParams.get('reauth');
    if (outcome === 'complete') {
      showInfoToast('Identity verified. Try your action again.');
    } else if (outcome === 'failed') {
      showErrorToast('Google verification did not complete. Try again.');
    } else {
      return;
    }
    url.searchParams.delete('reauth');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }, []);
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="text-muted px-4 pb-2 text-[12px] font-bold uppercase tracking-wide">
        {label}
      </h2>
      <div className="overflow-hidden rounded-2xl border border-[#222c27] bg-[#121a16]">
        {children}
      </div>
    </section>
  );
}

function Row({
  icon,
  label,
  value,
  href,
  onClick,
  danger,
  active,
  chevron = true,
}: {
  icon: string;
  label: string;
  value?: React.ReactNode;
  href?: string;
  onClick?: () => void;
  danger?: boolean;
  active?: boolean;
  chevron?: boolean;
}) {
  const inner = (
    <>
      <span
        className="flex h-5 w-5 shrink-0 items-center justify-center"
        style={{ color: danger ? RED : active ? 'var(--blue-strong)' : 'var(--muted)' }}
      >
        <Icon name={icon} />
      </span>
      <span
        className="min-w-0 flex-1 truncate text-[15px] font-medium"
        style={{ color: danger ? RED : 'var(--text)' }}
      >
        {label}
      </span>
      {value != null && (
        <span className="text-muted max-w-[45%] shrink-0 truncate text-[14px]">{value}</span>
      )}
      {chevron && (
        <span className="text-muted shrink-0">
          <Icon name="chevron" size={16} />
        </span>
      )}
    </>
  );
  const cls =
    'flex h-14 w-full items-center gap-3 px-4 text-left transition-colors hover:bg-[#18211c] md:h-[60px] md:cursor-pointer md:focus-visible:outline-none md:focus-visible:ring-2 md:focus-visible:ring-blue';
  return href ? (
    <Link href={href} onClick={onClick} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative h-6 w-11 shrink-0 rounded-full transition-colors"
      style={{
        background: checked ? 'var(--blue-strong)' : '#18211c',
        boxShadow: 'inset 0 0 0 1px #222c27',
      }}
    >
      <span
        className="absolute top-0.5 h-5 w-5 rounded-full transition-transform"
        style={{ left: 2, transform: checked ? 'translateX(20px)' : 'translateX(0)', background: checked ? '#0B0D0B' : '#7f8c85' }}
      />
    </button>
  );
}

function Field({
  label,
  children,
  error,
}: {
  label: string;
  children: React.ReactNode;
  error?: string;
}) {
  return (
    <label className="block px-4 py-3">
      <span className="text-muted mb-1 block text-[13px] font-semibold">{label}</span>
      {children}
      {error && (
        <span className="mt-1 block text-[13px]" style={{ color: RED }}>
          {error}
        </span>
      )}
    </label>
  );
}

const inputCls =
  'h-12 w-full rounded-xl border border-[#222c27] bg-[#0b0f0d] px-3 text-[15px] text-text outline-none focus:border-blue focus:ring-2 focus:ring-blue';

function SaveBar({
  dirty,
  saving,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  if (!dirty) return null;
  return (
    <div className="sticky bottom-0 z-panels mt-4 border-t border-[#222c27] bg-[#0f1512] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="inline-flex items-center font-bold disabled:opacity-40"
          style={{
            clipPath:
              'polygon(8px 0,calc(100% - 8px) 0,100% 8px,100% calc(100% - 8px),calc(100% - 8px) 100%,8px 100%,0 calc(100% - 8px),0 8px)',
            background: '#38c0ff',
            color: '#0B0D0B',
            fontSize: 13,
            padding: '10px 16px',
          }}
        >
          {saving ? 'Saving…' : 'Save changes'}
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="text-muted hover:text-text rounded-lg px-3 py-2 text-[13px]"
        >
          Discard
        </button>
      </div>
    </div>
  );
}

function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <OverlayPortal>
      <div
        className="flex min-h-0 flex-1 items-end justify-center bg-black/60 p-0 md:items-center md:p-4"
        role="presentation"
        onMouseDown={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className="w-full rounded-t-2xl border border-[rgba(255,255,255,0.08)] glass-surface p-4 md:max-w-md md:rounded-2xl"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <h2 className="mb-2 text-[17px] font-bold">{title}</h2>
          {children}
        </div>
      </div>
    </OverlayPortal>
  );
}

const NAV: {
  label: string;
  groups: { label: string; rows: { icon: string; label: string; href: string }[] }[];
} = {
  label: 'Settings',
  groups: [
    {
      label: 'Account',
      rows: [
        { icon: 'user', label: 'Personal info', href: '/settings/personal-info' },
        { icon: 'edit', label: 'Edit profile', href: '/settings/profile' },
        { icon: 'image', label: 'Avatar', href: '/settings/avatar' },
        { icon: 'trophy', label: 'Rank & reputation', href: '/profile/rank' },
      ],
    },
    {
      label: copy.unit.titlePlural,
      rows: [{ icon: 'users', label: `Your ${copy.unit.plural}`, href: '/settings/communities' }],
    },
    {
      label: 'Privacy & safety',
      rows: [
        { icon: 'shield', label: 'Who can message me', href: '/settings/privacy' },
        { icon: 'lock', label: 'Blocked users', href: '/settings/blocked' },
      ],
    },
    {
      label: 'Notifications',
      rows: [{ icon: 'bell', label: 'Notifications', href: '/settings/notifications' }],
    },
    {
      label: 'Appearance',
      rows: [{ icon: 'palette', label: 'Appearance', href: '/settings/appearance' }],
    },
    {
      label: 'Security',
      rows: [{ icon: 'lock', label: 'Devices and sessions', href: '/settings/security' }],
    },
    {
      label: 'Help & about',
      rows: [{ icon: 'help', label: 'Help and feedback', href: '/settings/help' }],
    },
  ],
};

function useAccount() {
  const { data: me } = useQuery({ queryKey: ['me'], queryFn: () => api.me() });
  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.getSettings(),
    });
  const { data: blocked } = useQuery({ queryKey: ['blocked'], queryFn: () => api.listBlocked() });
  const { data: rank } = useQuery({
    queryKey: ['rank-key', 'me'],
    queryFn: async () => (await api.getMyRank()).rank,
    });
  return { me, settings, blocked, rank };
}

function AccountCard({ me }: { me?: User }) {
  return (
    <Link
      href="/profile"
      className="flex items-center gap-3 rounded-2xl border border-[#222c27] bg-[#121a16] p-3"
    >
      <RobotAvatar
        id={me?.id || 'u1'}
        avatar={me?.avatar}
        size={56}
        online={me?.presence === 'online'}
      />
      <span className="min-w-0 flex-1">
        {me ? (
          <span className="block truncate text-[16px] font-bold">
            {me.displayName || <Username user={me} size={16} />}
          </span>
        ) : (
          <span
            aria-label="Loading display name"
            className="block h-4 w-28 animate-pulse rounded bg-[#18211c]"
          />
        )}
        <span className="block min-w-0 truncate text-[13px]">
          {me ? <Username user={me} size={13} /> : ''}
        </span>
      </span>
      <span className="text-blue shrink-0 text-[13px] font-medium">View profile</span>
    </Link>
  );
}

export function SettingsHub() {
  useReauthenticationNotice();
  const back = useBack('/home');
  const { me, settings, blocked, rank } = useAccount();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const qc = useQueryClient();

  useEffect(() => {
    if (!window.matchMedia('(min-width: 768px)').matches) return;
    const saved = window.sessionStorage.getItem('square:settings-scroll-top');
    if (saved !== null) {
      const scrollTop = Number(saved);
      if (Number.isFinite(scrollTop))
        requestAnimationFrame(() => {
          if (scrollRef.current) scrollRef.current.scrollTop = scrollTop;
        });
      window.sessionStorage.removeItem('square:settings-scroll-top');
    }
  }, []);

  const rememberScroll = () => {
    if (window.matchMedia('(min-width: 768px)').matches) {
      window.sessionStorage.setItem(
        'square:settings-scroll-top',
        String(scrollRef.current?.scrollTop ?? 0)
      );
    }
  };

  const logout = useMutation({
    mutationFn: () => api.logout(),
    onSuccess: async () => {
      recordAuthReason('manual_logout');
      qc.clear();
      window.location.replace('/login');
    },
  });
  const del = useMutation({
    mutationFn: (u: string) => api.deleteAccount(u),
    onSuccess: () => {
      qc.clear();
      window.location.replace('/login');
    },
  });

  return (
    <div
      ref={scrollRef}
      className="h-full overflow-y-auto pb-[calc(24px+env(safe-area-inset-bottom))] md:h-[calc(100dvh-2px)] md:min-h-0"
    >
      <div className="mx-auto w-full md:max-w-[880px] md:px-8">
        <header className="sticky top-0 z-sticky flex h-14 items-center gap-2 border-b border-[#222c27] bg-[#0f1512] px-2 md:rounded-2xl md:px-0">
          <button
            type="button"
            onClick={back}
            aria-label="Back"
            className="text-muted flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#18211c] md:hidden"
          >
            <Icon name="back" size={18} />
          </button>
          <BackButton fallback="/home" className="hidden md:flex" />
          <h1 className="text-[17px] font-bold md:text-[22px]">Settings</h1>
        </header>
        <div className="px-3 pt-3 md:px-0 md:pt-4">
          <AccountCard me={me} />
        </div>
        <div className="px-3 md:px-0 md:pb-10">
          {NAV.groups.map((g) => (
            <Group key={g.label} label={g.label}>
              {g.rows.map((r, i) => (
                <div key={r.href} className={i ? 'border-t border-[#222c27]' : ''}>
                  <Row
                    icon={r.icon}
                    label={r.label}
                    href={r.href}
                    onClick={rememberScroll}
                    value={
                      r.label === 'Rank & reputation' && rank
                        ? rank
                        : r.label === 'Blocked users'
                          ? `${blocked?.length || 0} blocked`
                          : r.label === 'Who can message me'
                            ? settings?.dmPolicy === 'everyone'
                              ? 'Everyone'
                              : settings?.dmPolicy === 'none'
                                ? 'No one'
                                : `Everyone in my ${copy.unit.plural}`
                            : undefined
                    }
                  />
                </div>
              ))}
            </Group>
          ))}
          <Group label="Session">
            <Row
              icon="logout"
              label="Log out"
              chevron={false}
              onClick={() => setLogoutOpen(true)}
            />
            <div className="border-t border-[#222c27]">
              <Row
                icon="trash"
                label="Delete account"
                danger
                chevron={false}
                onClick={() => setDeleteOpen(true)}
              />
            </div>
          </Group>
        </div>
      </div>
      {logoutOpen && (
        <Dialog title="Log out of Square?" onClose={() => setLogoutOpen(false)}>
          <p className="text-muted text-[13px]">
            You will need your Google account to sign in again.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLogoutOpen(false)}
              className="text-muted rounded-lg px-3 py-2 text-[13px]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => logout.mutate()}
              className="rounded-lg bg-[#F87171] px-3 py-2 text-[13px] font-semibold text-[#0a0e0c]"
            >
              Log out
            </button>
          </div>
        </Dialog>
      )}
      {deleteOpen && (
        <Dialog title="Delete account" onClose={() => setDeleteOpen(false)}>
          <p className="text-muted text-[13px]">
            This soft-deletes your account with a 7-day grace period. Type <b>#{me?.username}</b> to
            confirm.
          </p>
          <input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder={formatUsername(me?.username || '')}
            className={inputCls + ' mt-3'}
          />
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              className="text-muted rounded-lg px-3 py-2 text-[13px]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={confirm.replace(/^#/, '').toLowerCase() !== me?.username.toLowerCase()}
              onClick={() => del.mutate(confirm)}
              className="rounded-lg bg-[#F87171] px-3 py-2 text-[13px] font-semibold text-[#0a0e0c] disabled:opacity-40"
            >
              Delete
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export function SettingsSubPage({ title, children }: { title: string; children: React.ReactNode }) {
  useReauthenticationNotice();
  const back = useBack('/settings');
  return (
    <div className="flex h-full min-h-0 md:h-[calc(100dvh-2px)] md:overflow-hidden">
      <div className="min-w-0 flex-1 overflow-y-auto">
        <header className="sticky top-0 z-sticky border-b border-[#222c27] bg-[#0f1512] md:rounded-2xl">
          <div className="mx-auto flex h-14 w-full items-center gap-2 px-2 md:max-w-[880px] md:px-8">
            <button
              type="button"
              onClick={back}
              aria-label="Back"
              className="text-muted flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#18211c] md:hidden"
            >
              <Icon name="back" size={18} />
            </button>
            <BackButton fallback="/settings" className="hidden md:flex" />
            <h1 className="text-[17px] font-bold md:text-[22px]">{title}</h1>
          </div>
        </header>
        <div className="mx-auto w-full max-w-[640px] px-4 py-4 md:max-w-[880px] md:px-8">
          {children}
        </div>
      </div>
    </div>
  );
}

export function PersonalInfoPage() {
  const { me } = useAccount();
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings() });
  const update = useMutation({
    mutationFn: (v: Partial<UserSettings>) => api.updateSettings(v),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      showInfoToast('Saved');
    },
  });
  return (
    <SettingsSubPage title="Personal info">
      <Group label="Account">
        <Field label="Email">
          <div>
            <span className={inputCls + ' text-muted flex items-center'}>
              {me?.email || 'Not set'}
            </span>
            <span className="text-muted mt-1 block text-[13px]">Signed in with Google</span>
          </div>
        </Field>
        <div className="border-t border-[#222c27]">
          <Field label="Username">
            <span className={inputCls + ' text-muted flex items-center'}>
              {formatUsername(me?.username || '')}
            </span>
          </Field>
        </div>
        <div className="border-t border-[#222c27]">
          <Field label="School">
            <span className={inputCls + ' text-muted flex items-center'}>
              {me?.schoolName || 'Not set'}
            </span>
          </Field>
        </div>
      </Group>
      <Group label="Birthday">
        <Field label="Birthday (month and day)">
          <input className={inputCls} placeholder="MM / DD" />
        </Field>
        <div className="flex items-center gap-3 border-t border-[#222c27] px-4 py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px]">Show my birthday to people in my {copy.unit.plural}</span>
            <span className="text-muted block text-[13px]">
              Your date of birth is never exposed.
            </span>
          </span>
          <Toggle
            label="Show birthday"
            checked={settings.data?.showBirthday || false}
            onChange={(v) => update.mutate({ showBirthday: v })}
          />
        </div>
      </Group>
    </SettingsSubPage>
  );
}

export function EditProfilePage() {
  const { me } = useAccount();
  const qc = useQueryClient();
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { isDirty },
  } = useForm<{ displayName: string; bio: string }>({
    defaultValues: { displayName: me?.displayName || '', bio: me?.bio || '' },
  });
  useEffect(() => {
    reset({ displayName: me?.displayName || '', bio: me?.bio || '' });
  }, [me, reset]);
  const bio = watch('bio') || '';
  const save = useMutation({
    mutationFn: (v: { displayName: string; bio: string }) => api.updateMe(v),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['me'] });
      showInfoToast('Saved');
      reset();
    },
  });
  return (
    <SettingsSubPage title="Edit profile">
      <form onSubmit={handleSubmit((v) => save.mutate(v))}>
        <Group label="Profile">
          <Field label="Display name">
            <input {...register('displayName')} className={inputCls} />
          </Field>
          <div className="border-t border-[#222c27]">
            <Field label={`Bio (${bio.length}/160)`}>
              <textarea
                {...register('bio')}
                maxLength={160}
                className={inputCls + ' h-24 py-2'}
              />
            </Field>
          </div>
        </Group>
        <SaveBar
          dirty={isDirty}
          saving={save.isPending}
          onSave={handleSubmit((v) => save.mutate(v))}
          onDiscard={() => reset()}
        />
      </form>
    </SettingsSubPage>
  );
}

export function AvatarPage() {
  const { me } = useAccount();
  const qc = useQueryClient();
  const [open, setOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const choose = async (avatarId: string) => {
    setSaving(true);
    setError('');
    try {
      await api.setAvatar({ avatarId });
      await qc.invalidateQueries({ queryKey: ['me'] });
      showInfoToast('Avatar saved');
      setOpen(false);
    } catch (reason) {
      setError(friendlyErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  };
  return (
    <SettingsSubPage title="Avatar">
      <Group label="Current avatar">
        <div className="flex justify-center py-4">
          <RobotAvatar
            id={me?.id || 'u1'}
            avatar={me?.avatar}
            size={120}
            online={me?.presence === 'online'}
          />
        </div>
      </Group>
      <div className="p-3">
        <button type="button" onClick={() => setOpen(true)} className="h-11 w-full rounded-lg border border-[#222c27] bg-[#18211c] text-sm font-semibold text-[#38c0ff]">
          Change avatar
        </button>
      </div>
      <AvatarPicker
        open={open}
        onClose={() => setOpen(false)}
        onChoose={choose}
        rankKey={me?.rank}
        username={me?.username}
        saving={saving}
        error={error}
      />
    </SettingsSubPage>
  );
}

export function CommunitiesPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const { data: communities } = useQuery({
    queryKey: ['communities'],
    queryFn: () => api.myCommunities(),
  });
  const [leave, setLeave] = useState<Community | null>(null);
  const [manage, setManage] = useState<Community | null>(null);
  const mutate = useMutation({
    mutationFn: (community: Community) => api.leaveCommunity(community.id),
    onSuccess: async (_data, community) => {
      setCommunityMembership(qc, { slug: community.slug, id: community.id }, { status: 'not-member' });
      setLeave(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['communities'] }),
        qc.invalidateQueries({ queryKey: ['my-communities'] }),
        qc.invalidateQueries({ queryKey: ['community', community.slug] }),
        qc.invalidateQueries({ queryKey: ['explore-communities'] }),
      ]);
      showInfoToast(`Left ${copy.unit.name}`);
    },
  });
  const notify = useMutation({
    mutationFn: (v: { id: string; value: 'all' | 'mentions' | 'muted' }) =>
      api.setCommunityNotification(v.id, v.value),
    onSuccess: () => showInfoToast('Saved'),
  });
  const [allPrefs, setAllPrefs] = useState<Record<string, boolean>>({});
  const notifyAll = useMutation({
    mutationFn: (v: { id: string; value: boolean }) => api.setCommunityAllNotification(v.id, v.value),
    onSuccess: (_data, variables) => { setAllPrefs((current) => ({ ...current, [variables.id]: variables.value })); showInfoToast('Saved'); },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  return (
    <SettingsSubPage title={`Your ${copy.unit.plural}`}>
      <Group label="Joined">
        {(communities || []).length === 0 && (
          <p className="text-muted p-4 text-[13px]">No {copy.unit.plural} yet.</p>
        )}
        {(communities || []).map((c, i) => (
          <div key={c.id} className={i ? 'border-t border-[#222c27]' : ''}>
            <div className="flex items-center gap-3 p-3">
              <ClusterIcon label={c.name} initials={c.avatar || getInitials(c.name)} imageSrc={c.iconThumbUrl || c.iconUrl} size={40} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{c.name}</span>
                <span className="text-muted block text-[13px]">{c.role || 'member'}</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
              {(c.role === 'owner' || c.role === 'admin') && (
                <button
                  type="button"
                  onClick={() => router.push(`/c/${c.slug}/settings`)}
                  className="rounded-lg border border-[#222c27] px-3 py-1.5 text-[13px] text-text hover:bg-surface"
                >
                  Manage
                </button>
              )}
              <Select
                aria-label={`Notifications for ${c.name}`}
                defaultValue="all"
                options={[
                  { value: 'all', label: 'All activity' },
                  { value: 'mentions', label: 'Mentions only' },
                  { value: 'muted', label: 'Muted' },
                ]}
                onChange={(value) =>
                  notify.mutate({ id: c.id, value: value as 'all' | 'mentions' | 'muted' })
                }
                className="h-9 min-h-9 w-auto text-[13px]"
              />
              <label className="flex items-center gap-2 text-[13px] text-muted">
                <button
                  type="button"
                  role="switch"
                  aria-checked={allPrefs[c.id] ?? c.notifyAll ?? true}
                  aria-label={`Notify me for @all in ${c.name}`}
                  onClick={() => notifyAll.mutate({ id: c.id, value: !(allPrefs[c.id] ?? c.notifyAll ?? true) })}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-150 ${(allPrefs[c.id] ?? c.notifyAll ?? true) ? 'border-lime bg-lime' : 'border-[#222c27] bg-surface'}`}
                >
                  <span className={`h-3.5 w-3.5 rounded-full bg-text transition-transform duration-150 ${(allPrefs[c.id] ?? c.notifyAll ?? true) ? 'translate-x-4 bg-bg' : 'translate-x-0.5'}`} />
                </button>
                Notify me for @all
              </label>
              <button
                type="button"
                disabled={c.role === 'owner'}
                title={
                  c.role === 'owner'
                    ? 'Owners cannot leave until ownership is transferred'
                    : undefined
                }
                onClick={() => setLeave(c)}
                className="ml-auto rounded-lg border border-[#222c27] px-3 py-1.5 text-[13px] text-[#F87171] disabled:opacity-40"
              >
                Leave
              </button>
            </div>
          </div>
        ))}
      </Group>
      {leave && (
        <Dialog title={`Leave ${leave.name}?`} onClose={() => setLeave(null)}>
          <p className="text-muted text-[13px]">You will stop seeing this {copy.unit.name}.</p>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLeave(null)}
              className="text-muted rounded-lg px-3 py-2 text-[13px]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => mutate.mutate(leave)}
              className="rounded-lg bg-[#F87171] px-3 py-2 text-[13px] font-semibold text-[#0a0e0c]"
            >
              Leave
            </button>
          </div>
        </Dialog>
      )}
    </SettingsSubPage>
  );
}

export function PrivacyPage() {
  const qc = useQueryClient();
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings() });
  const update = useMutation({
    mutationFn: (v: {
      dmPolicy?: 'communities' | 'everyone' | 'none';
      showOnline?: boolean;
      discoverable?: boolean;
    }) => api.updateSettings(v),
    onMutate: async (changes) => {
      await qc.cancelQueries({ queryKey: ['settings'] });
      const previous = qc.getQueryData<UserSettings>(['settings']);
      if (previous) qc.setQueryData<UserSettings>(['settings'], { ...previous, ...changes });
      return { previous };
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['settings'] });
      showInfoToast('Saved');
    },
    onError: (error, _changes, context) => {
      if (context?.previous) qc.setQueryData(['settings'], context.previous);
      showErrorToast(friendlyErrorMessage(error));
    },
  });
  const options: { value: 'communities' | 'everyone' | 'none'; label: string }[] = [
    { value: 'communities', label: `Everyone in my ${copy.unit.plural}` },
    { value: 'everyone', label: 'Everyone' },
    { value: 'none', label: 'No one' },
  ];
  return (
    <SettingsSubPage title="Who can message me">
      <Group label="Direct messages">
        {options.map((o, i) => (
          <div key={o.value} className={i ? 'border-t border-[#222c27]' : ''}>
            <button
              type="button"
              onClick={() => update.mutate({ dmPolicy: o.value })}
              className="flex h-14 w-full items-center gap-3 px-4 text-left"
            >
              <span
                className="h-4 w-4 rounded-full border"
                style={{
                  borderColor: settings?.dmPolicy === o.value ? 'var(--blue-strong)' : '#222c27',
                  background: settings?.dmPolicy === o.value ? 'var(--blue-strong)' : 'transparent',
                }}
              />
              <span className="text-[15px]">{o.label}</span>
            </button>
          </div>
        ))}
      </Group>
      <Group label="Presence">
        <div className="flex items-center gap-3 px-4 py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px]">Show when I'm online</span>
            <span className="text-muted block text-[13px]">People can see your online dot.</span>
          </span>
          <Toggle
            label="Show online"
            checked={settings?.showOnline ?? true}
            onChange={(v) => update.mutate({ showOnline: v })}
          />
        </div>
      </Group>
      <Group label="Discoverability">
        <div className="flex items-center gap-3 px-4 py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px]">Show me in search</span>
            <span className="text-muted block text-[13px]">
              People can find you in search and suggestions.
            </span>
          </span>
          <Toggle
            label="Show me in search"
            checked={settings?.discoverable ?? true}
            onChange={(v) => update.mutate({ discoverable: v })}
          />
        </div>
      </Group>
    </SettingsSubPage>
  );
}

export function BlockedPage() {
  const qc = useQueryClient();
  const { data: blocked } = useQuery({ queryKey: ['blocked'], queryFn: () => api.listBlocked() });
  const unblock = useMutation({
    mutationFn: (u: string) => api.unblockUser(u),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['blocked'] });
      showInfoToast('Unblocked');
    },
  });
  return (
    <SettingsSubPage title="Blocked users">
      <Group label="Blocked">
        {(blocked || []).length === 0 && (
          <p className="text-muted p-4 text-[13px]">No blocked users.</p>
        )}
        {(blocked || []).map((u, i) => (
          <div
            key={u.id}
            className={
              i
                ? 'flex items-center gap-3 border-t border-[#222c27] p-3'
                : 'flex items-center gap-3 p-3'
            }
          >
            <RobotAvatar id={u.id} size={40} />
            <span className="min-w-0 flex-1 truncate text-[15px]">
              <Username username={u.username} rank={u.rank} size={15} />
            </span>
            <button
              type="button"
              onClick={() => unblock.mutate(u.username)}
              className="border-blue text-blue h-8 rounded-full border px-3 text-[13px]"
            >
              Unblock
            </button>
          </div>
        ))}
      </Group>
    </SettingsSubPage>
  );
}

export function NotificationsPage() {
  const qc = useQueryClient();
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings() });
  const update = useMutation({
    mutationFn: (v: Partial<UserSettings>) => api.updateSettings(v),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['settings'] });
      showInfoToast('Saved');
    },
  });
  const rows: { key: keyof import('@square/shared').NotificationSettings; label: string }[] = [
    { key: 'directMessages', label: 'Direct messages' },
    { key: 'mentions', label: 'Mentions' },
    { key: 'replies', label: 'Replies' },
    { key: 'eventReminders', label: 'Event reminders' },
    { key: 'communityAnnouncements', label: `${copy.unit.title} announcements` },
    { key: 'birthdays', label: `Birthdays in my ${copy.unit.plural}` },
    { key: 'reactions', label: 'Reactions' },
  ];
  return (
    <SettingsSubPage title="Notifications">
      <Group label="Notify me about">
        {rows.map((r, i) => (
          <div
            key={r.key}
            className={
              i
                ? 'flex items-center gap-3 border-t border-[#222c27] px-4 py-3'
                : 'flex items-center gap-3 px-4 py-3'
            }
          >
            <span className="min-w-0 flex-1 text-[15px]">{r.label}</span>
            <Toggle
              label={r.label}
              checked={settings?.notifications[r.key] ?? false}
              onChange={(v) =>
                update.mutate({
                  notifications: {
                    ...(settings?.notifications as import('@square/shared').NotificationSettings),
                    [r.key]: v,
                  },
                })
              }
            />
          </div>
        ))}
      </Group>
      <Group label="Delivery">
        <div className="flex items-center gap-3 px-4 py-3">
          <span className="flex-1 text-[15px]">In-app</span>
          <Toggle
            label="In-app"
            checked={settings?.notifications.inApp ?? true}
            onChange={(v) =>
              update.mutate({
                notifications: {
                  ...(settings?.notifications as import('@square/shared').NotificationSettings),
                  inApp: v,
                },
              })
            }
          />
        </div>
        <div className="flex items-center gap-3 border-t border-[#222c27] px-4 py-3">
          <span className="flex-1 text-[15px]">Email</span>
          <Toggle
            label="Email"
            checked={settings?.notifications.email ?? true}
            onChange={(v) =>
              update.mutate({
                notifications: {
                  ...(settings?.notifications as import('@square/shared').NotificationSettings),
                  email: v,
                },
              })
            }
          />
        </div>
      </Group>
    </SettingsSubPage>
  );
}

export function AppearancePage() {
  const [reduce, setReduce] = useState('system');
  const [text, setText] = useState('default');
  useEffect(() => {
    try {
      setReduce(localStorage.getItem('square:reduce-motion') || 'system');
      setText(localStorage.getItem('square:text-size') || 'default');
    } catch {}
  }, []);
  const apply = (r: string, t: string) => {
    setReduce(r);
    setText(t);
    try {
      localStorage.setItem('square:reduce-motion', r);
      localStorage.setItem('square:text-size', t);
    } catch {}
    document.documentElement.dataset.reduceMotion = r;
    document.documentElement.style.fontSize =
      t === 'small' ? '14px' : t === 'large' ? '18px' : '16px';
  };
  return (
    <SettingsSubPage title="Appearance">
      <Group label="Motion">
        <Field label="Reduce motion">
          <Select
            aria-label="Reduce motion"
            value={reduce}
            options={[
              { value: 'system', label: 'System' },
              { value: 'on', label: 'On' },
              { value: 'off', label: 'Off' },
            ]}
            onChange={(value) => apply(value, text)}
            className={inputCls}
          />
        </Field>
      </Group>
      <Group label="Text size">
        <Field label="Text size">
          <Select
            aria-label="Text size"
            value={text}
            options={[
              { value: 'small', label: 'Small' },
              { value: 'default', label: 'Default' },
              { value: 'large', label: 'Large' },
            ]}
            onChange={(value) => apply(reduce, value)}
            className={inputCls}
          />
        </Field>
      </Group>
    </SettingsSubPage>
  );
}

export function SecurityPage() {
  const qc = useQueryClient();
  const { data: sessions } = useQuery({
    queryKey: ['sessions'],
    queryFn: () => api.listSessionDevices(),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.revokeSession(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['sessions'] });
      showInfoToast('Revoked');
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const logoutCurrent = useMutation({
    mutationFn: () => api.logout(),
    onSuccess: () => {
      recordAuthReason('manual_logout');
      qc.clear();
      window.location.replace('/login');
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  const logoutOthers = useMutation({
    mutationFn: () => api.logoutOtherSessions(),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['sessions'] });
      showInfoToast('Other devices signed out');
    },
    onError: (error) => showErrorToast(friendlyErrorMessage(error)),
  });
  return (
    <SettingsSubPage title="Devices and sessions">
      <Group label="Active sessions">
        {(sessions || []).length === 0 && (
          <p className="text-muted p-4 text-[13px]">No sessions.</p>
        )}
        {(sessions || []).map((s, i) => (
          <div key={s.id} className={i ? 'border-t border-[#222c27] p-3' : 'p-3'}>
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px]">
                  {s.device} · {s.browser}
                </span>
                <span className="text-muted block text-[13px]">
                  {s.current ? 'This device' : `Last active ${s.lastUsedAt || s.createdAt}`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => s.current ? logoutCurrent.mutate() : revoke.mutate(s.id)}
                disabled={logoutCurrent.isPending || revoke.isPending}
                className="rounded-lg border border-[#222c27] px-3 py-1.5 text-[13px] text-[#F87171] disabled:opacity-50"
              >
                Log out
              </button>
            </div>
          </div>
        ))}
      </Group>
      <Group label="Sign-in">
        <p className="text-muted p-4 text-[13px]">Sign-in is with Google. There is no password.</p>
        <div className="border-t border-[#222c27] p-3">
          <button
            type="button"
            onClick={() => logoutOthers.mutate()}
            disabled={logoutOthers.isPending}
            className="rounded-lg border border-[#222c27] px-3 py-2 text-[13px] text-[#F87171]"
          >
            Log out of all other devices
          </button>
        </div>
      </Group>
    </SettingsSubPage>
  );
}

export function HelpPage() {
  const { appVersion, updateDeferred, updateError, checking, checkForUpdates } = usePwa();
  const { register, handleSubmit, reset, control } = useForm<{
    category: 'bug' | 'idea' | 'other';
    message: string;
  }>({ defaultValues: { category: 'bug' } });
  const send = useMutation({
    mutationFn: (v: { category: 'bug' | 'idea' | 'other'; message: string }) => api.sendFeedback(v),
    onSuccess: () => {
      reset();
      showInfoToast('Thanks — feedback sent');
    },
  });
  return (
    <SettingsSubPage title="Help and feedback">
      <form onSubmit={handleSubmit((v) => send.mutate(v))}>
        <Group label="Report a problem">
          <Field label="Category">
            <Controller
              name="category"
              control={control}
              render={({ field }) => (
                <Select
                  aria-label="Feedback category"
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  options={[
                    { value: 'bug', label: 'Bug' },
                    { value: 'idea', label: 'Idea' },
                    { value: 'other', label: 'Other' },
                  ]}
                  className={inputCls}
                />
              )}
            />
          </Field>
          <div className="border-t border-[#222c27]">
            <Field label="Message">
              <textarea {...register('message')} className={inputCls + ' h-24 py-2'} />
            </Field>
          </div>
          <div className="border-t border-[#222c27] p-3">
            <button
              type="submit"
              className="rounded-lg bg-[#38c0ff] px-3 py-2 text-[13px] font-semibold text-[#0B0D0B] hover:bg-[#5ccbff]"
            >
              Send
            </button>
          </div>
        </Group>
      </form>
      <Group label="Legal">
        <Link href="/terms" className="flex h-14 items-center px-4 text-[15px]">
          Terms
        </Link>
        <div className="border-t border-[#222c27]">
          <Link href="/privacy" className="flex h-14 items-center px-4 text-[15px]">
            Privacy Policy
          </Link>
        </div>
      </Group>
      <Group label="About">
        <div className="flex min-h-14 items-center justify-between gap-3 p-4 text-[13px]">
          <span className="flex items-center gap-2 text-muted">
            Square {String(appVersion ?? '').split('+')[1] || 'dev'}
            {updateDeferred && (
              <span className="h-2 w-2 rounded-full bg-lime" title="Update available" aria-label="Update available" />
            )}
          </span>
          <button
            type="button"
            onClick={() => void checkForUpdates()}
            disabled={checking}
            className="shrink-0 rounded-lg border border-[#222c27] bg-[#101410] px-3 py-2 text-[13px] text-text hover:bg-[#18211c] disabled:opacity-50"
          >
            {checking ? 'Checking...' : 'Check for updates'}
          </button>
        </div>
        {updateError && <p className="px-4 pb-3 text-[13px] text-red-400" role="alert">{updateError}</p>}
      </Group>
    </SettingsSubPage>
  );
}
