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
import { Download, Plus, Share, Smartphone, X } from 'lucide-react';
import { AuthBackdrop } from './AuthBackdrop';
import authStyles from './AuthBackdrop.module.css';

type Mode = 'login' | 'signup';
type Step = 'email' | 'no-account' | 'setup';
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};
type InstallPromptWindow = Window & {
  __squareInstallPrompt?: InstallPromptEvent | null;
};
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
  const router = useRouter();
  const setupFlow = useRef<FlowState | null>(null);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installSheetOpen, setInstallSheetOpen] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [installDismissed, setInstallDismissed] = useState(false);
  const [installComplete, setInstallComplete] = useState(false);

  useEffect(() => {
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
        }
      }
      if (
        !stored?.ticket ||
        stored.mode !== 'signup' ||
        !stored.ticketExpiresAt ||
        stored.ticketExpiresAt <= Date.now()
      ) {
        router.replace('/signup?google_error=failed');
        return;
      }
      setFlow(stored);
      setStep('setup');
    } else {
      setFlow({ mode });
      setStep('email');
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('google_error') === 'no_account' && mode === 'login') {
      setFlow({ mode });
      setStep('no-account');
    } else if (params.has('google_error')) {
      setToast(GOOGLE_ERROR);
    }
  }, [initialStep, mode, router]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const ua = navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    const inApp = /Instagram|FBAN|FBAV|WhatsApp|Messenger/i.test(ua);
    setIsStandalone(standalone);
    setIsIos(ios);
    setIsAndroid(android);
    setIsInAppBrowser(inApp);
    if (standalone) {
      try {
        localStorage.setItem('square:pwa-installed', '1');
      } catch {
        setInstallComplete(true);
      }
      setInstallComplete(true);
      return;
    }

    try {
      const dismissedUntil = Number(localStorage.getItem('square:pwa-install-dismissed-until') || 0);
      setInstallDismissed(dismissedUntil > Date.now());
      setInstallComplete(localStorage.getItem('square:pwa-installed') === '1');
    } catch {
      setInstallDismissed(false);
    }

    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as InstallPromptEvent;
      (window as InstallPromptWindow).__squareInstallPrompt = promptEvent;
      setInstallPrompt(promptEvent);
    };
    const syncInstallPrompt = () => {
      const promptEvent = (window as InstallPromptWindow).__squareInstallPrompt;
      if (promptEvent) setInstallPrompt(promptEvent);
    };
    const onAppInstalled = () => {
      setInstallPrompt(null);
      (window as InstallPromptWindow).__squareInstallPrompt = null;
      setInstallComplete(true);
      try {
        localStorage.setItem('square:pwa-installed', '1');
      } catch {
        setInstallComplete(true);
      }
    };
    syncInstallPrompt();
    window.addEventListener('beforeinstallprompt', captureInstallPrompt);
    window.addEventListener('square:install-prompt-available', syncInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', captureInstallPrompt);
      window.removeEventListener('square:install-prompt-available', syncInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const installAvailable = (step === 'email' || step === 'no-account') &&
    !isStandalone &&
    !installComplete &&
    !installDismissed &&
    Boolean(installPrompt || isIos);

  const installSquare = async () => {
    if (installPrompt) {
      try {
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        setInstallPrompt(null);
        (window as InstallPromptWindow).__squareInstallPrompt = null;
        if (choice.outcome === 'accepted') {
          setInstallComplete(true);
          try {
            localStorage.setItem('square:pwa-installed', '1');
          } catch {
            setInstallComplete(true);
          }
        } else {
          setInstallDismissed(true);
          try {
            localStorage.setItem('square:pwa-install-dismissed-until', String(Date.now() + 7 * 24 * 60 * 60 * 1000));
          } catch {
            setInstallDismissed(true);
          }
        }
      } catch {
        setToast("Square could not start the install prompt. Please try again.");
      }
      return;
    }
    setInstallSheetOpen(true);
  };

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
      if (result.kind === 'unknown') {
        setFlow({ mode: 'login' });
        setStep('no-account');
        return;
      }
      if (mode === 'login') {
        setFlow({ mode: 'login' });
        setStep('no-account');
      } else {
        router.replace(
          `/signup/setup#${new URLSearchParams({ signupTicket: result.signupTicket }).toString()}`
        );
      }
    } catch {
      setToast(GOOGLE_ERROR);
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
        <div className="relative z-10 max-w-md">
          <div className="mb-6 flex items-center gap-2">
            <Image
              src="/logo-mark.png"
              alt="Square"
              width={36}
              height={36}
              className="rounded-lg"
            />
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
              <Image
                src="/logo-mark.png"
                alt="Square"
                width={32}
                height={32}
                className="rounded-lg"
              />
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
          {step === 'email' && <GoogleStep mode={mode} onContinue={() => void beginSignIn()} />}
          {step === 'no-account' && (
            <section className="space-y-4" aria-live="polite">
              <div>
                <h2 className="font-heading text-2xl font-semibold">
                  No account found for this email
                </h2>
                <p className="text-muted mt-1 text-sm">
                  Create an account to join your campus on Square.
                </p>
              </div>
              <Button className="min-h-11 w-full" onClick={() => router.replace('/signup')}>
                Create account
              </Button>
            </section>
          )}
          {step === 'setup' && flow.ticket && (
            <SetupStep
              ticket={flow.ticket}
              ticketExpiresAt={flow.ticketExpiresAt!}
              suggestedSchoolId={flow.suggestedSchoolId}
              suggestedSchoolName={flow.suggestedSchoolName}
              onDone={async (userId) => {
                try {
                  if (mockAuthEnabled) await establishMockSession(userId);
                  router.replace('/home');
                } catch {
                  setToast(GENERIC_ERROR);
                }
              }}
              onExpired={() => {
                setupFlow.current = null;
                router.replace('/signup?google_error=failed');
              }}
            />
          )}
          {(step === 'email' || step === 'no-account') && (
            <p className="text-muted mt-6 text-center text-sm">
              {mode === 'login' ? (
                <>
                  New to Square?{' '}
                  <Link href="/signup" className="text-text underline">
                    Sign up
                  </Link>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <Link href="/login" className="text-text underline">
                    Log in
                  </Link>
                </>
              )}
            </p>
          )}
        </div>
      </div>
      {installAvailable && (
        <button
          type="button"
          onClick={() => void installSquare()}
          className={`install-square-button flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-bg-2 px-4 text-sm font-medium text-text shadow-lg hover:bg-surface-hi ${
            isAndroid ? 'install-square-button-android' : ''
          }`}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Install Square
        </button>
      )}
      {installSheetOpen && (
        <div
          className="install-sheet-overlay fixed inset-0 z-[130] flex items-end justify-center bg-black/65 p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:items-center"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setInstallSheetOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-square-title"
            className="w-full max-w-md rounded-t-[24px] border border-border bg-bg-2 p-5 shadow-2xl sm:rounded-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 id="install-square-title" className="font-heading text-lg font-semibold">Install Square</h2>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => setInstallSheetOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {isInAppBrowser ? (
              <p className="mb-4 rounded-lg border border-blue-border bg-blue-soft p-3 text-sm text-text">
                Open this page in {isIos ? 'Safari' : 'Chrome'} to install Square.
              </p>
            ) : null}
            {isIos && !isInAppBrowser ? (
              <p className="mb-4 text-sm text-muted">Open this page in Safari to add Square to your Home Screen.</p>
            ) : null}
            {isIos ? (
              <ol className="space-y-3">
                <InstallStep icon={<Share className="h-4 w-4" aria-hidden="true" />}>
                  Tap <strong>Share</strong> in Safari.
                </InstallStep>
                <InstallStep icon={<Plus className="h-4 w-4" aria-hidden="true" />}>
                  Tap <strong>Add to Home Screen</strong>.
                </InstallStep>
                <InstallStep icon={<Smartphone className="h-4 w-4" aria-hidden="true" />}>
                  Tap <strong>Add</strong> to finish.
                </InstallStep>
              </ol>
            ) : isInAppBrowser ? (
              <p className="text-sm text-muted">In Chrome, open the browser menu and choose Install app or Add to Home screen.</p>
            ) : null}
            <button
              type="button"
              onClick={() => setInstallSheetOpen(false)}
              className="mt-5 min-h-11 w-full rounded-lg border border-border bg-surface px-4 text-sm font-medium text-text hover:bg-surface-hi"
            >
              Got it
            </button>
          </section>
        </div>
      )}
    </div>
  );
}

function InstallStep({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 text-sm text-muted">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-blue">
        {icon}
      </span>
      <span>{children}</span>
    </li>
  );
}

function GoogleStep({ mode, onContinue }: { mode: Mode; onContinue: () => void }) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-heading text-2xl font-semibold">
          {mode === 'login' ? 'Welcome back' : 'Create your account'}
        </h2>
        <p className="text-muted mt-1 text-sm">
          {mode === 'login' ? 'Log in with your Google account' : 'Join your campus on Square'}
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
  const [showSchools, setShowSchools] = useState(false);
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
        <Input
          id="auth-school"
          value={schoolQuery}
          onChange={(event) => {
            setSchoolQuery(event.target.value);
            setSchoolId('');
            setShowSchools(true);
          }}
          onFocus={() => setShowSchools(true)}
          placeholder="Type to search institutions"
          autoComplete="organization"
          role="combobox"
          aria-expanded={showSchools}
          aria-controls="school-options"
        />
        {showSchools && schools.length > 0 && (
          <div
            id="school-options"
            role="listbox"
            className="bg-surface absolute z-10 mt-1 max-h-48 w-full overflow-auto rounded-lg border"
          >
            {schools.map((school) => (
              <button
                type="button"
                role="option"
                aria-selected={school.id === schoolId}
                key={school.id}
                className="hover:bg-surface-hi min-h-11 w-full px-3 py-2 text-left text-sm"
                onClick={() => {
                  setSchoolId(school.id);
                  setSchoolQuery(school.name);
                  setShowSchools(false);
                }}
              >
                <span className="block">{school.name}</span>
                <span className="text-muted block text-xs capitalize">
                  {school.ownership} · {school.institutionType.replaceAll('_', ' ')}
                </span>
              </button>
            ))}
          </div>
        )}
        {showSchools &&
          schoolQuery.trim().length >= 2 &&
          !schoolsLoading &&
          schools.length === 0 && (
            <p className="text-muted mt-1 text-xs" role="status">
              No matching institutions found.
            </p>
          )}
        {schoolsLoading && (
          <p className="text-muted mt-1 text-xs" role="status">
            Searching institutions…
          </p>
        )}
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
