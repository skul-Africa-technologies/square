'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { establishMockSession } from '@/lib/session';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { validateUsername, toDisplayUsername } from '@square/shared';
import type { AuthUser, School } from '@square/shared';
import { appConfig } from '@/lib/config';
import { copy } from '@/lib/copy';
import { ClientApiError } from '@/lib/api/errors';
import { AvatarPicker } from '@/components/avatar/AvatarPicker';
import { AuthBackdrop } from './AuthBackdrop';
import authStyles from './AuthBackdrop.module.css';
import { InstallButton } from '@/components/pwa/InstallProvider';
import { Logo } from '@/components/brand/Logo';
import { Select } from '@/components/ui/dropdown';

type Mode = 'login' | 'signup';
type Step = 'email' | 'no-account' | 'setup';
type FlowState = {
  mode: Mode;
  ticket?: string;
  ticketExpiresAt?: number;
  suggestedSchoolId?: string;
  suggestedSchoolName?: string;
};
const GENERIC_ERROR = "We couldn't complete that request. Please try again.";
const GOOGLE_ERROR = "Google sign-in couldn't be completed. Please try again.";
const mockAuthEnabled =
  process.env.NODE_ENV !== 'production' && appConfig.mockFeatureFlags.auth;

function errorMessage(error: unknown): string {
  const code = error instanceof ClientApiError ? error.code.toUpperCase() : '';
  if (code === 'SIGNUP_TICKET_INVALID' || code === 'TICKET_EXPIRED')
    return 'Your sign-in expired. Please continue with Google again.';
  if (code === 'USERNAME_TAKEN') return 'That username is already taken.';
  if (code === 'INVALID_USERNAME') return 'Choose a valid username.';
  if (code === 'AGE_NOT_ALLOWED' || code === 'INVALID_SIGNUP')
    return "You can't create an account with those details.";
  return GENERIC_ERROR;
}

function isAllowedAge(value: string) {
  const birth = new Date(`${value}T00:00:00`);
  if (Number.isNaN(birth.getTime()) || birth > new Date()) return false;
  const cutoff = new Date();
  cutoff.setFullYear(cutoff.getFullYear() - 16);
  return birth <= cutoff;
}

export function LoginFlow({
  mode = 'login',
  initialStep = 'email',
}: {
  mode?: Mode;
  initialStep?: Step;
}) {
  const [step, setStep] = useState<Step>(initialStep);
  const [flow, setFlow] = useState<FlowState>({ mode });
  const [toast, setToast] = useState('');
  const [inAppBrowser, setInAppBrowser] = useState(false);
  const REDIRECT_TRACER = process.env.NEXT_PUBLIC_AUTH_REDIRECT_TRACER === '1';
  const logRedirect = (reason: string, route: string) => {
    if (REDIRECT_TRACER) console.info('[auth-redirect]', reason, route);
  };

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_AUTH_RELOAD_TRACER !== '1') return;
    const log = (reason: string) => console.info('[auth-reload-tracer]', reason);
    const onBeforeUnload = () => log('beforeunload');
    window.addEventListener('beforeunload', onBeforeUnload);
    const onPop = () => log(`popstate ${window.location.href}`);
    window.addEventListener('popstate', onPop);
    const onHash = () => log(`hashchange ${window.location.href}`);
    window.addEventListener('hashchange', onHash);
    const onPageShow = () => log(`pageshow ${window.location.href}`);
    window.addEventListener('pageshow', onPageShow);
    const sw = navigator.serviceWorker;
    const onControllerChange = () => log('sw:controllerchange');
    const onSwMessage = (event: MessageEvent) => log(`sw:message ${String(event.data?.type ?? event.data)}`);
    sw?.addEventListener('controllerchange', onControllerChange);
    sw?.addEventListener('message', onSwMessage);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('pageshow', onPageShow);
      sw?.removeEventListener('controllerchange', onControllerChange);
      sw?.removeEventListener('message', onSwMessage);
    };
  }, []);
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_AUTH_RELOAD_TRACER !== '1') return;
    console.info('[auth-reload-tracer] navigation', window.location.href);
  }, [step, flow.ticket]);
  const router = useRouter();
  const setupFlow = useRef<FlowState | null>(null);
  const signingInRef = useRef(false);

  useEffect(() => {
    const ua = navigator.userAgent || '';
    const inApp = /FBAN|FBAV|Instagram|WhatsApp|TikTok|Snapchat|Telegram|LinkedInApp/i.test(ua);
    setInAppBrowser(inApp);
    if (initialStep === 'setup') {
      let stored = setupFlow.current;
      if (!stored) {
        const fragment = new URLSearchParams(window.location.hash.slice(1));
        const signupTicket = fragment.get('signupTicket');
        if (signupTicket) {
          stored = {
            mode: 'signup',
            ticket: signupTicket,
            ticketExpiresAt: Date.now() + 15 * 60 * 1000,
            suggestedSchoolId: fragment.get('schoolId') || undefined,
            suggestedSchoolName: fragment.get('schoolName') || undefined,
          };
          window.history.replaceState(
            null,
            '',
            `${window.location.pathname}${window.location.search}`
          );
          setupFlow.current = stored;
          try { sessionStorage.setItem('square:signup-setup-flow', JSON.stringify(stored)); } catch {}
        } else {
          try {
            const raw = sessionStorage.getItem('square:signup-setup-flow');
            if (raw) {
              const parsed = JSON.parse(raw) as FlowState;
              if (parsed?.ticket && parsed.ticketExpiresAt && parsed.ticketExpiresAt > Date.now()) {
                stored = parsed;
                setupFlow.current = stored;
              }
            }
          } catch {}
        }
      }
      if (
        !stored?.ticket ||
        stored.mode !== 'signup' ||
        !stored.ticketExpiresAt ||
        stored.ticketExpiresAt <= Date.now()
      ) {
        logRedirect('setup-missing-or-expired-ticket', '/signup?error=failed');
        router.replace('/signup?error=failed');
        return;
      }
      setFlow(stored);
      setStep('setup');
    } else {
      setFlow({ mode });
      setStep('email');
    }

    const params = new URLSearchParams(window.location.search);
    const error = params.get('error') ?? params.get('google_error');
    if (error === 'no_account' && mode === 'login') {
      setFlow({ mode });
      setStep('no-account');
    } else if (error) {
      setToast(GOOGLE_ERROR);
    }
  }, [initialStep, mode, router]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const finishSignIn = async (user?: AuthUser) => {
    if (mockAuthEnabled) {
      if (!user) throw new Error('Mock authentication response did not include a user');
      await establishMockSession(user.id);
    }
    let destination = '/home';
    if (mode === 'login') {
      try {
        const next = new URLSearchParams(window.location.search).get('next');
        if (next?.startsWith('/') && !next.startsWith('//') && !next.includes('\\')) {
          const parsed = new URL(next, window.location.origin);
          if (parsed.origin === window.location.origin)
            destination = `${parsed.pathname}${parsed.search}${parsed.hash}`;
        }
      } catch {
        destination = '/home';
      }
    }
    router.replace(destination);
  };

  const beginSignIn = async () => {
    if (signingInRef.current) return;
    signingInRef.current = true;
    try {
    if (!mockAuthEnabled) {
      const url = `/api/auth/google/start?mode=${mode}`;
      const headers = new Headers({
        'X-Client-Version': process.env.NEXT_PUBLIC_APP_VERSION || '1.0.0',
      });
      if (
        window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true
      ) {
        headers.set('X-Square-Installed', '1');
      }
      try {
        const response = await fetch(url, {
          cache: 'no-store',
          credentials: 'include',
          headers,
          redirect: 'manual',
        });
        if (response.type === 'opaqueredirect') {
          window.location.assign(url);
          return;
        }
        if (response.status === 426) {
          window.dispatchEvent(new Event('square:client-upgrade-required'));
          return;
        }
        const destination = response.headers.get('location');
        if (response.status >= 300 && response.status < 400 && destination) {
          window.location.assign(destination);
          return;
        }
        if (response.status >= 300 && response.status < 400) {
          window.location.assign(url);
          return;
        }
        throw new Error(`Google sign-in returned ${response.status}`);
      } catch {
        setToast(GOOGLE_ERROR);
      }
      return;
    }
    try {
      const { mockGoogleSignIn } = await import('@/lib/api/mock');
      const result = await mockGoogleSignIn(mode);
      if (result.kind === 'existing') {
        await finishSignIn(result.user);
        return;
      }

      router.replace(
        `/signup/setup#${new URLSearchParams({ signupTicket: result.signupTicket }).toString()}`
      );
    } catch {
      setToast(GOOGLE_ERROR);
    }
  } finally {
    signingInRef.current = false;
  }
  };

  return (
    <div className={`${authStyles.shell} grid min-h-[100dvh] lg:grid-cols-2`}>
      {initialStep !== 'setup' && <AuthBackdrop />}
      <div className="bg-bg-2 relative hidden flex-col justify-end overflow-hidden border-r p-10 lg:flex">
        <Image
          src="/hero-mascot.jpg"
          alt="Square mascot"
          fill
          className="object-cover opacity-80"
          priority
          sizes="50vw"
        />
        <div className="from-bg via-bg/40 absolute inset-0 bg-gradient-to-t to-transparent" />
        <div className="relative z-component max-w-md">
          <div className="mb-6 flex items-center gap-2">
            <Logo size={36} />
            <span className="font-heading text-xl font-semibold">Square</span>
          </div>
          <h1 className="font-heading text-4xl font-semibold leading-tight">
            {copy.login.heroTitle}
          </h1>
          <p className="text-muted mt-3">{copy.login.heroSubtitle}</p>
        </div>
      </div>
      <div
        className={`flex min-h-[100dvh] items-center justify-center p-6 lg:p-12 ${
          initialStep !== 'setup' ? authStyles.mobileContent : ''
        }`}
      >
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <div className="mb-4 flex items-center gap-2">
              <Logo size={32} />
              <span className="font-heading text-lg font-semibold">Square</span>
            </div>
            <h1 className="font-heading text-3xl font-semibold">{copy.login.heroTitle}</h1>
            <p className="text-muted mt-2 text-sm">{copy.login.heroSubtitle}</p>
          </div>
          {toast && (
            <p
              className="border-lime/40 bg-surface mb-4 rounded-lg border px-3 py-2 text-sm"
              role="status"
            >
              {toast}
            </p>
          )}
          {step === 'email' &&
            (inAppBrowser ? (
              <InAppBrowserNotice />
            ) : (
              <GoogleStep mode={mode} onContinue={() => void beginSignIn()} />
            ))}
          {step === 'setup' && flow.ticket && (
            <SetupStep
              ticket={flow.ticket}
              ticketExpiresAt={flow.ticketExpiresAt!}
              suggestedSchoolId={flow.suggestedSchoolId}
              suggestedSchoolName={flow.suggestedSchoolName}
              onDone={async (userId) => {
                try {
                  if (mockAuthEnabled) await establishMockSession(userId);
                  try { sessionStorage.removeItem('square:signup-setup-flow'); sessionStorage.removeItem('square:signup-setup-draft'); } catch {}
                  let destination = '/home';
                  try {
                    const next = new URLSearchParams(window.location.search).get('next');
                    if (next?.startsWith('/') && !next.startsWith('//') && !next.includes('\\')) {
                      const parsed = new URL(next, window.location.origin);
                      if (parsed.origin === window.location.origin)
                        destination = `${parsed.pathname}${parsed.search}${parsed.hash}`;
                    }
                  } catch {}
                  router.replace(destination);
                } catch {
                  setToast(GENERIC_ERROR);
                }
              }}
              onExpired={() => {
                setupFlow.current = null;
                try { sessionStorage.removeItem('square:signup-setup-flow'); sessionStorage.removeItem('square:signup-setup-draft'); } catch {}
                logRedirect('setup-ticket-expired', '/signup?error=failed');
                router.replace('/signup?error=failed');
              }}
            />
          )}
          {(step === 'email' || step === 'no-account') && mode !== 'login' && (
            <p className="text-muted mt-6 text-center text-sm">
              <>
                Already have an account?{' '}
                <Link href="/login" className="text-text underline">
                  Log in
                </Link>
              </>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function InAppBrowserNotice() {
  const [copied, setCopied] = useState(false);
  const link = typeof window !== 'undefined' ? window.location.href : '';
  const isAndroid = /Android/i.test(typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section className="space-y-4" aria-live="polite">
      <div>
        <h2 className="font-heading text-2xl font-semibold">Open Square in your browser</h2>
        <p className="text-muted mt-1 text-sm">
          Google sign-in doesn't work inside this app. Open Square in Chrome or Safari to continue.
        </p>
      </div>
      <Button type="button" className="min-h-11 w-full gap-2" onClick={copyLink}>
        {copied ? 'Copied' : 'Copy link'}
      </Button>
      <p className="text-muted text-xs">
        Tap the menu (three dots), then choose Open in browser.
      </p>
      {isAndroid && (
        <a
          href={`intent:${link}#Intent;scheme=https;package=com.android.chrome;end`}
          className="text-text underline text-sm"
        >
          Open in Chrome
        </a>
      )}
    </section>
  );
}

function GoogleStep({ mode, onContinue }: { mode: Mode; onContinue: () => void }) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-heading text-2xl font-semibold">
          {mode === 'login' ? 'Welcome to Square' : 'Create your account'}
        </h2>
        <p className="text-muted mt-1 text-sm">
          {mode === 'login' ? 'Continue with your Google account' : 'Join your campus on Square'}
        </p>
      </div>
      <Button
        type="button"
        aria-label="Continue with Google"
        className="min-h-11 w-full gap-2"
        onClick={onContinue}
      >
        <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5">
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.73 9.5 24 9.5Z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94a11.05 11.05 0 0 1-4.8 7.24l7.73 6C44.38 38.05 46.98 31.9 46.98 24.55Z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.55 2.56 10.78l7.97-6.19Z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.73-6c-2.15 1.45-4.9 2.3-8.17 2.3-6.27 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"
          />
        </svg>
        Continue with Google
      </Button>
      <InstallButton />
    </section>
  );
}

function SetupStep({
  ticket,
  ticketExpiresAt,
  suggestedSchoolId,
  suggestedSchoolName,
  onDone,
  onExpired,
}: {
  ticket: string;
  ticketExpiresAt: number;
  suggestedSchoolId?: string;
  suggestedSchoolName?: string;
  onDone: (userId: string) => void;
  onExpired: () => void;
}) {
  const [username, setUsername] = useState('');
  const [schoolId, setSchoolId] = useState(suggestedSchoolId || '');
  const [schoolQuery, setSchoolQuery] = useState(suggestedSchoolName || '');
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolsLoading, setSchoolsLoading] = useState(false);
  const [educationStatus, setEducationStatus] = useState<'student' | 'alumni'>('student');
  const [dob, setDob] = useState('');
  const [availability, setAvailability] = useState<
    'idle' | 'checking' | 'free' | 'taken' | 'invalid' | 'error'
  >('idle');
  const [availabilityMessage, setAvailabilityMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const completed = useRef(false);
  const [avatarId, setAvatarId] = useState('');
  const DRAFT_KEY = 'square:signup-setup-draft';
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Partial<{
        username: string; schoolId: string; schoolQuery: string;
        educationStatus: 'student' | 'alumni'; dob: string; avatarId: string;
      }>;
      if (d.username) setUsername(d.username);
      if (d.schoolId) setSchoolId(d.schoolId);
      if (d.schoolQuery) setSchoolQuery(d.schoolQuery);
      if (d.educationStatus) setEducationStatus(d.educationStatus);
      if (d.dob) setDob(d.dob);
      if (d.avatarId) setAvatarId(d.avatarId);
    } catch {}
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ username, schoolId, schoolQuery, educationStatus, dob, avatarId }));
    } catch {}
  }, [username, schoolId, schoolQuery, educationStatus, dob, avatarId]);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);

  useEffect(() => {
    if (!completed.current && ticketExpiresAt <= Date.now()) onExpired();
  }, [onExpired, ticketExpiresAt]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        if (!completed.current) onExpired();
      },
      Math.max(0, ticketExpiresAt - Date.now())
    );
    return () => window.clearTimeout(timer);
  }, [onExpired, ticketExpiresAt]);

  useEffect(() => {
    const search = schoolQuery.trim();
    if (search.length < 2) {
      setSchools([]);
      setSchoolsLoading(false);
      return;
    }

    let active = true;
    setSchoolsLoading(true);
    const timer = window.setTimeout(() => {
      api
        .listSchools(search)
        .then((result) => {
          if (active) setSchools(result);
        })
        .catch(() => {
          if (active) setError("Institutions couldn't be loaded. Please try again.");
        })
        .finally(() => {
          if (active) setSchoolsLoading(false);
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [schoolQuery]);

  useEffect(() => {
    if (!username) {
      setAvailability('idle');
      setAvailabilityMessage('');
      return;
    }
    const valid = validateUsername(username);
    if (!valid.ok) {
      setAvailability('invalid');
      setAvailabilityMessage(valid.reason);
      return;
    }
    setAvailability('checking');
    setAvailabilityMessage('Checking availability...');
    const timer = window.setTimeout(async () => {
      try {
        const result = await api.usernameAvailable(valid.stored);
        setAvailability(result.available ? 'free' : 'taken');
        setAvailabilityMessage(
          result.available
            ? `${toDisplayUsername(valid.stored)} is available`
            : `${toDisplayUsername(valid.stored)} is taken`
        );
      } catch {
        setAvailability('error');
        setAvailabilityMessage("Couldn't check username availability. Try again.");
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [username]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const valid = validateUsername(username);
    if (!valid.ok) {
      setError(valid.reason);
      return;
    }
    if (availability !== 'free') {
      setError(
        availability === 'taken'
          ? 'That username is already taken.'
          : 'Choose an available username.'
      );
      return;
    }
    if (!schoolId) {
      setError('Select an institution from the search suggestions.');
      return;
    }
    if (!dob || !isAllowedAge(dob)) {
      setError("You can't create an account with those details.");
      return;
    }
    if (!avatarId) {
      setAvatarPickerOpen(true);
      setError('Pick an avatar to continue.');
      return;
    }
    setLoading(true);
    try {
      const result = await api.signup({
        signupTicket: ticket,
        username: valid.stored,
        schoolId,
        educationStatus,
        dateOfBirth: dob,
        avatarId,
      });
      completed.current = true;
      await onDone(result.user.id);
    } catch (reason) {
      if (
        reason instanceof ClientApiError &&
        ['TICKET_EXPIRED', 'SIGNUP_TICKET_INVALID'].includes(reason.code.toUpperCase())
      )
        onExpired();
      else setError(errorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
    <form className="space-y-4" onSubmit={submit}>
      <div>
        <p className="text-lime mb-1 text-xs">Step 3 of 3</p>
        <h2 className="font-heading text-2xl font-semibold">Set up your profile</h2>
      </div>
      <div>
        <label htmlFor="auth-username" className="mb-1 block text-sm">
          Username
        </label>
        <div className="bg-bg-2 focus-within:border-blue-strong flex min-h-11 items-center rounded-lg border px-3">
          <span className="text-muted mr-1" aria-hidden="true">
            #
          </span>
          <input
            id="auth-username"
            value={username.replace(/^#/, '')}
            onChange={(event) => setUsername(event.target.value)}
            className="w-full bg-transparent py-2.5 text-sm outline-none"
            placeholder="your-name"
            autoComplete="username"
          />
        </div>
        <p
          className={`mt-1 min-h-4 text-xs ${availability === 'free' ? 'text-lime' : availability === 'taken' || availability === 'invalid' || availability === 'error' ? 'text-red-400' : 'text-muted'}`}
          aria-live="polite"
        >
          {availabilityMessage}
        </p>
      </div>
      <div className="relative">
        <label htmlFor="auth-school" className="mb-1 block text-sm">
          School or institution
        </label>
        <Select
          id="auth-school"
          aria-label="School or institution"
          value={schoolId}
          selectedLabel={suggestedSchoolName}
          placeholder="Type to search institutions"
          options={schools.map((school) => ({
            value: school.id,
            label: school.name,
            description: `${school.ownership} · ${school.institutionType.replaceAll('_', ' ')}`,
          }))}
          searchable
          searchValue={schoolId ? '' : schoolQuery}
          onSearchChange={(query) => {
            setSchoolQuery(query);
            setSchoolId('');
          }}
          loading={schoolsLoading}
          loadingMessage="Searching institutions…"
          emptyMessage={schoolQuery.trim().length >= 2 ? "No matching institutions found." : "Type at least two characters to search."}
          onChange={(id) => {
            const school = schools.find((option) => option.id === id);
            if (!school) return;
            setSchoolId(school.id);
            setSchoolQuery(school.name);
          }}
        />
      </div>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm">Education status</legend>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input
            type="radio"
            name="education-status"
            value="student"
            checked={educationStatus === 'student'}
            onChange={() => setEducationStatus('student')}
          />
          Current student
        </label>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input
            type="radio"
            name="education-status"
            value="alumni"
            checked={educationStatus === 'alumni'}
            onChange={() => setEducationStatus('alumni')}
          />
          Alumni
        </label>
      </fieldset>
      <div>
        <label htmlFor="auth-dob" className="mb-1 block text-sm">
          Date of birth <span className="text-muted">(private)</span>
        </label>
        <Input
          id="auth-dob"
          type="date"
          value={dob}
          onChange={(event) => setDob(event.target.value)}
        />
      </div>
      {error && (
        <p className="text-sm text-red-400" role="alert" aria-live="polite">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={() => setAvatarPickerOpen(true)}
        className="h-11 w-full rounded-lg border border-[#222c27] bg-[#121a16] text-sm font-semibold"
      >
        {avatarId ? 'Change chosen avatar' : 'Choose your avatar'}
      </button>
      <Button
        type="submit"
        className="min-h-11 w-full"
        disabled={loading || availability === 'checking'}
      >
        {loading ? 'Creating account...' : 'Create account'}
      </Button>
    </form>
    <AvatarPicker
      open={avatarPickerOpen}
      onClose={() => setAvatarPickerOpen(false)}
      onChoose={async (id) => {
        setAvatarId(id);
        setAvatarPickerOpen(false);
        setError(null);
      }}
      rankKey="nobis"
      username={username || 'your-name'}
      firstSignup
    />
    </>
  );
}
