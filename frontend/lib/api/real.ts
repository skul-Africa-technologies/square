import type { ApiError, MentionScope, ReactionScope } from '@square/shared';
import type { ApiClient, UploadSignRequest } from './types';
import { ClientApiError } from './errors';
import { appConfig } from '../config';
import { recordAuthReason } from '../auth-reason';
import { CSRF_HEADER, getCsrfToken } from '../csrf';
import {
  authGoogleStartQuerySchema,
  authGoogleCallbackQuerySchema,
  clientVersionSchema,
  dmConversationsResponseSchema,
  dmStartRequestSchema,
  dmStartResponseSchema,
  presenceHeartbeatRequestSchema,
  authRequestCodeRequestSchema,
  authRequestCodeResponseSchema,
  authSessionSchema,
  authSignupRequestSchema,
  authSignupResponseSchema,
  apiOkResponseSchema,
  authVerifyCodeRequestSchema,
  authVerifyCodeResponseSchema,
  emailChangeStartSchema,
  emailChangeVerifySchema,
  mentionRecordSchema,
  mentionScopeSchema,
  mentionSeenRequestSchema,
  mentionableMembersPageSchema,
  mentionableQuerySchema,
  normalizeReactionEmoji,
  reactionPathSchema,
  reactionMeBodySchema,
  reactionSummaryResponseSchema,
  reactionStreamEventSchema,
  reactionUsersPageSchema,
  reactionUsersQuerySchema,
  schoolSchema,
  schoolSearchQuerySchema,
  userSchema,
  userUpdateSchema,
  userSettingsSchema,
  sessionDeviceSchema,
  usernameAvailableQuerySchema,
  usernameAvailableResponseSchema,
  unreadSummarySchema,
  userSettingsUpdateSchema,
  uploadSignRequestSchema,
  uploadSignResponseSchema,
  dmMessageQuerySchema,
  dmMessageSchema,
  dmMessagesPageSchema,
  searchPageSchema,
  searchQuerySchema,
  searchSuggestedSchema,
  upcomingEventsPageSchema,
  upcomingEventsQuerySchema,
  newSchoolPageSchema,
  newSchoolQuerySchema,
  feedbackRequestSchema,
  communityNotificationSchema,
  communityMembersSchema,
  communityInviteListSchema,
  communityInviteCreateResponseSchema,
  communityInvitePreviewSchema,
  deleteCommunityResponseSchema,
  discoverResponseSchema,
  assetSchema,
  createCommunityRequestSchema,
  setAvatarRequestSchema,
  setAvatarResponseSchema,
  communityImageResponseSchema,
  updateAssetPermissionsRequestSchema,
  updateCommunityRequestSchema,
  updateCommunityMemberRequestSchema,
  transferCommunityOwnershipRequestSchema,
  createCommunityInviteRequestSchema,
  addCommunityAssetRequestSchema,
  updateCommunityAssetRequestSchema,
  stagedAttachmentResponseSchema,
  clusterAllPreferenceRequestSchema,
} from '@square/shared';
import {
  normalizeCommunityDetail,
  normalizeCommunityList,
  normalizeExploreCommunityPage,
  normalizePostList,
} from './community-normalizer';

declare global {
  interface Window {
    __squareRedirectToLogin?: () => void;
  }
}

let refreshInFlight: Promise<boolean> | undefined;

const REFRESH_STATE_KEY = 'square.auth.refresh-state.v1';
const REFRESH_LOCK_KEY = 'square.auth.refresh-lock.v1';
const REFRESH_CHANNEL_NAME = 'square.auth.refresh.v1';
const ACCESS_REFRESH_LEAD_MS = 3 * 60 * 1000;
const REFRESH_RETRY_ATTEMPTS = 4;
const REFRESH_RETRY_DELAYS_MS = [1_000, 3_000, 7_000] as const;
let refreshAt = 0;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let refreshLifecycleInstalled = false;
let refreshChannel: BroadcastChannel | undefined;

function readRefreshState(): string {
  try {
    return window.localStorage.getItem(REFRESH_STATE_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeRefreshState(outcome: 'success' | 'expired'): void {
  const state = JSON.stringify({ id: `${Date.now()}-${Math.random()}`, outcome });
  try {
    window.localStorage.setItem(REFRESH_STATE_KEY, state);
  } catch {
    // The in-tab promise and BroadcastChannel still coordinate without storage.
  }
  try {
    refreshChannel ??= new BroadcastChannel(REFRESH_CHANNEL_NAME);
    refreshChannel.postMessage({ type: 'state', state });
  } catch {
    // Storage remains the cross-tab source of truth when BroadcastChannel is unavailable.
  }
}

function changedRefreshStateResult(state: string): boolean {
  try {
    return JSON.parse(state).outcome === 'success';
  } catch {
    return false;
  }
}

function isPublicAuthRoutePath(pathname: string): boolean {
  return pathname === '/login' || pathname === '/signup' || pathname.startsWith('/signup/');
}

function redirectToLogin(reason?: 'no_refresh_cookie' | 'refresh_rejected' | 'refresh_revoked'): void {
  if (typeof window === 'undefined') return;
  const pathname = typeof window.location?.pathname === 'string' ? window.location.pathname : '';
  if (isPublicAuthRoutePath(pathname)) return;
  try {
    const key = 'square.auth.redirect-at.v1';
    const now = Date.now();
    const last = Number(window.sessionStorage?.getItem(key) || 0);
    if (Number.isFinite(last) && now - last < 30_000) return;
    window.sessionStorage?.setItem(key, String(now));
  } catch {
    // Storage may be blocked; still attempt one redirect.
  }
  if (reason) recordAuthReason(reason);
  if (typeof window.__squareRedirectToLogin === 'function') {
    window.__squareRedirectToLogin();
    return;
  }
  if (typeof window.location?.replace === 'function') {
    window.location.replace('/login');
  }
}

function scheduleRefreshAt(timestamp: number): void {
  if (typeof window === 'undefined') return;
  refreshAt = timestamp;
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    void refreshSession(readRefreshState())
      .then((refreshed) => {
        if (!refreshed) redirectToLogin();
      })
      .catch(() => scheduleRefreshAt(Date.now() + 30_000));
  }, Math.max(0, timestamp - Date.now()));
}

function refreshIfDue(): void {
  if (!refreshAt || Date.now() < refreshAt) return;
  void refreshSession(readRefreshState())
    .then((refreshed) => {
      if (!refreshed) redirectToLogin();
    })
    .catch(() => scheduleRefreshAt(Date.now() + 30_000));
}

function installRefreshLifecycle(): boolean {
  if (typeof window === 'undefined') return false;
  if (refreshLifecycleInstalled) return true;
  if (typeof window.addEventListener !== 'function') return false;
  refreshLifecycleInstalled = true;
  window.addEventListener('focus', refreshIfDue);
  window.addEventListener('online', refreshIfDue);
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshIfDue();
    });
  }
  return true;
}

function requestHeaders(init?: RequestInit) {
  const method = (init?.method || 'GET').toUpperCase();
  const headers = new Headers(init?.headers);
  headers.set('X-Client-Version', process.env.NEXT_PUBLIC_APP_VERSION || '1.0.0');
  if (
    typeof window !== 'undefined' &&
    ((typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches) ||
      (typeof navigator !== 'undefined' &&
        (navigator as Navigator & { standalone?: boolean }).standalone === true))
  ) {
    headers.set('X-Square-Installed', '1');
  }
  if (init?.body != null && !headers.has('Content-Type'))
    headers.set('Content-Type', 'application/json');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = getCsrfToken();
    if (csrf) headers.set(CSRF_HEADER, csrf);
  }
  return { method, headers };
}

const configuredRequestTimeout = Number(process.env.NEXT_PUBLIC_REQUEST_TIMEOUT_MS);
const REQUEST_TIMEOUT_MS = Number.isFinite(configuredRequestTimeout) && configuredRequestTimeout > 0
  ? Math.min(configuredRequestTimeout, 10_000)
  : 10_000;
const MAX_GET_RETRIES = 3;
const inFlightGetRequests = new Map<string, Promise<unknown>>();

const retryDelay = (attempt: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, 250 * 2 ** attempt);
  });

function refreshRetryDelay(attempt: number, response?: Response): Promise<void> {
  const retryAfter = Number(response?.headers.get('retry-after'));
  const delayMs = Number.isFinite(retryAfter) && retryAfter > 0
    ? Math.max(REFRESH_RETRY_DELAYS_MS[attempt] ?? 7_000, retryAfter * 1_000)
    : REFRESH_RETRY_DELAYS_MS[attempt] ?? 7_000;
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

function retryAfterSeconds(response: Response): number | undefined {
  const retryAfter = Number(response.headers.get('retry-after'));
  return Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined;
}

function waitForRefreshLock(channel?: BroadcastChannel): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      channel?.removeEventListener('message', finish);
      resolve();
    };
    const timer: ReturnType<typeof setTimeout> = setTimeout(finish, 100);
    channel?.addEventListener('message', finish, { once: true });
  });
}

async function refreshWithFallbackLock(
  observedState: string,
  refreshUnderLock: () => Promise<boolean>
): Promise<boolean> {
  if (typeof window === 'undefined') return refreshUnderLock();

  let storage: Storage;
  try {
    storage = window.localStorage;
    if (
      typeof storage.getItem !== 'function' ||
      typeof storage.setItem !== 'function' ||
      typeof storage.removeItem !== 'function'
    ) {
      return refreshUnderLock();
    }
  } catch {
    return refreshUnderLock();
  }

  try {
    refreshChannel ??= new BroadcastChannel(REFRESH_CHANNEL_NAME);
  } catch {
    refreshChannel = undefined;
  }

  const owner = `${Date.now()}-${Math.random()}`;
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const currentState = readRefreshState();
    if (currentState !== observedState) return changedRefreshStateResult(currentState);

    let lock: { owner: string; expiresAt: number } | undefined;
    let currentLock: string | null;
    try {
      currentLock = storage.getItem(REFRESH_LOCK_KEY);
      lock = currentLock
        ? JSON.parse(currentLock) as { owner: string; expiresAt: number }
        : undefined;
    } catch {
      return refreshUnderLock();
    }
    if (!lock || lock.expiresAt <= Date.now()) {
      try {
        storage.setItem(
          REFRESH_LOCK_KEY,
          JSON.stringify({ owner, expiresAt: Date.now() + 60_000 })
        );
      } catch {
        return refreshUnderLock();
      }
      await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 50));
      let acquired: string | null;
      try {
        acquired = storage.getItem(REFRESH_LOCK_KEY);
      } catch {
        return refreshUnderLock();
      }
      let acquiredOwner: string | undefined;
      try {
        acquiredOwner = acquired
          ? (JSON.parse(acquired) as { owner?: string }).owner
          : undefined;
      } catch {
        acquiredOwner = undefined;
      }
      if (acquiredOwner === owner) {
        refreshChannel?.postMessage({ type: 'refreshing', owner });
        try {
          return await refreshUnderLock();
        } finally {
          try {
            const current = storage.getItem(REFRESH_LOCK_KEY);
            if (current && (JSON.parse(current) as { owner?: string }).owner === owner) {
              storage.removeItem(REFRESH_LOCK_KEY);
            }
          } catch {
            // The lock lease expires automatically if browser storage is unavailable.
          }
          refreshChannel?.postMessage({ type: 'released', owner });
        }
      }
    }
    await waitForRefreshLock(refreshChannel);
  }
  throw new ClientApiError({ code: 'timeout', message: 'Session refresh lock timed out' }, 503);
}

async function performRequest(path: string, init?: RequestInit) {
  const { method, headers } = requestHeaders(init);
  const maxAttempts = method === 'GET' ? MAX_GET_RETRIES + 1 : 1;
  const deadline = Date.now() + REQUEST_TIMEOUT_MS;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new ClientApiError({
        code: 'timeout',
        message: `Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`,
      });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);
    try {
      const response = await fetch(`${appConfig.apiUrl}${path}`, {
        ...init,
        method,
        headers,
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (typeof window !== 'undefined') window.dispatchEvent?.(new Event('square:api-success'));
      if (response.status === 426 && typeof window !== 'undefined') {
        window.dispatchEvent?.(new Event('square:client-upgrade-required'));
      }
      const expiry = Number(response.headers.get('x-square-access-expires-at'));
      if (Number.isFinite(expiry) && expiry > Date.now()) {
        if (installRefreshLifecycle()) {
          scheduleRefreshAt(expiry - ACCESS_REFRESH_LEAD_MS);
        }
      }
      return response;
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        if (typeof window !== 'undefined') window.dispatchEvent?.(new Event('square:api-failure'));
        throw new ClientApiError({
          code: 'timeout',
          message: `Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`,
        });
      }
      if (attempt === maxAttempts - 1) {
        if (typeof window !== 'undefined') window.dispatchEvent?.(new Event('square:api-failure'));
        throw new ClientApiError({ code: 'network', message: 'Cannot reach the server' });
      }
      await retryDelay(attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  throw new ClientApiError({ code: 'network', message: 'Cannot reach the server' });
}

function shouldRefresh(path: string) {
  return !['/auth/request-code', '/auth/verify-code', '/auth/signup', '/auth/refresh'].some(
    (authPath) => path === authPath || path.startsWith(`${authPath}/`)
  );
}

function apiErrorFromResponse(data: unknown): ApiError {
  const envelope = data && typeof data === 'object' && 'error' in data ? data.error : data;
  if (
    envelope &&
    typeof envelope === 'object' &&
    'code' in envelope &&
    typeof envelope.code === 'string' &&
    'message' in envelope &&
    typeof envelope.message === 'string'
  ) {
    return {
      code: envelope.code,
      message: envelope.message,
      ...('field' in envelope && typeof envelope.field === 'string'
        ? { field: envelope.field }
        : {}),
      ...('details' in envelope &&
      envelope.details &&
      typeof envelope.details === 'object' &&
      'rankRequired' in envelope.details &&
      typeof envelope.details.rankRequired === 'string'
        ? { details: { rankRequired: envelope.details.rankRequired } }
        : {}),
    };
  }
  return { code: 'ERROR', message: 'Request failed' };
}

async function refreshSession(observedState = readRefreshState()): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const refreshUnderLock = async (): Promise<boolean> => {
        const currentState = readRefreshState();
        if (currentState !== observedState) {
          return changedRefreshStateResult(currentState);
        }

        for (let attempt = 0; attempt < REFRESH_RETRY_ATTEMPTS; attempt += 1) {
          let response: Response;
          try {
            response = await performRequest('/auth/refresh', { method: 'POST' });
          } catch (error: unknown) {
            if (attempt === REFRESH_RETRY_ATTEMPTS - 1) throw error;
            await refreshRetryDelay(attempt);
            continue;
          }

          const data = response.ok
            ? undefined
            : (await response.json().catch(() => ({}))) as unknown;
          const apiError = data === undefined ? undefined : apiErrorFromResponse(data);
          if (response.status === 401) {
            if (
              apiError?.code === 'SESSION_EXPIRED' ||
              apiError?.code === 'SESSION_REVOKED' ||
              apiError?.code === 'INVALID_SESSION'
            ) {
              writeRefreshState('expired');
              recordAuthReason(apiError.code === 'SESSION_REVOKED' ? 'refresh_revoked' : 'refresh_rejected');
              return false;
            }
            if (
              apiError?.code === 'UNAUTHENTICATED' ||
              apiError?.code === 'unauthenticated'
            ) {
              // Diagnostics only: an unrecognized 401 must never log the user out.
              recordAuthReason('no_refresh_cookie');
            }
            if (attempt < REFRESH_RETRY_ATTEMPTS - 1) {
              await refreshRetryDelay(attempt, response);
              continue;
            }
            throw new ClientApiError(
              apiError ?? { code: 'ERROR', message: 'Session refresh was rejected' },
              response.status,
              retryAfterSeconds(response)
            );
          }
          if (
            (response.status === 429 || response.status >= 500) &&
            attempt < REFRESH_RETRY_ATTEMPTS - 1
          ) {
            await refreshRetryDelay(attempt, response);
            continue;
          }
          if (!response.ok) {
            throw new ClientApiError(
              apiError ?? { code: 'ERROR', message: 'Session refresh failed' },
              response.status,
              retryAfterSeconds(response)
            );
          }
          writeRefreshState('success');
          return true;
        }
        throw new ClientApiError({ code: 'service_unavailable', message: 'Session refresh failed' }, 503);
      };

      if (typeof navigator !== 'undefined' && navigator.locks) {
        return navigator.locks.request('square-auth-refresh', refreshUnderLock);
      }
      return refreshWithFallbackLock(observedState, refreshUnderLock);
    })()
      .catch((error: unknown) => {
        const retryAfter = error instanceof ClientApiError ? error.retryAfterSeconds ?? 0 : 0;
        scheduleRefreshAt(Date.now() + Math.max(30_000, retryAfter * 1_000));
        throw error;
      })
      .finally(() => {
        refreshInFlight = undefined;
      });
  }
  return refreshInFlight;
}

async function executeRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const observedRefreshState = readRefreshState();
  let res = await performRequest(path, init);
  if (res.status === 401 && shouldRefresh(path)) {
    if (await refreshSession(observedRefreshState)) {
      res = await performRequest(path, init);
    } else {
      // refreshSession records the precise reason code before it returns false.
      redirectToLogin();
    }
  }
  const data = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) {
    const retryAfter = Number(res.headers.get('retry-after'));
    const apiError = apiErrorFromResponse(data);
    if (
      res.status === 428 &&
      apiError.code === 'reauth_required' &&
      typeof window !== 'undefined' &&
      typeof window.location?.assign === 'function'
    ) {
      const location = window.location;
      const returnTo = `${location.pathname}${location.search}${location.hash}`;
      location.assign(
        `${appConfig.apiUrl}/auth/google/reauth?returnTo=${encodeURIComponent(returnTo)}`
      );
    }
    throw new ClientApiError(
      apiError,
      res.status,
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
    );
  }
  return data as T;
}

function req<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || 'GET').toUpperCase();
  if (method !== 'GET') return executeRequest<T>(path, init);

  const existing = inFlightGetRequests.get(path);
  if (existing) return existing as Promise<T>;

  const request = executeRequest<T>(path, init);
  inFlightGetRequests.set(path, request);
  const clearRequest = () => {
    if (inFlightGetRequests.get(path) === request) inFlightGetRequests.delete(path);
  };
  void request.then(clearRequest, clearRequest);
  return request;
}

export const realApi: ApiClient = {
  googleStart: async (mode) => {
    const query = authGoogleStartQuerySchema.parse({ mode });
    await req(`/auth/google/start?mode=${encodeURIComponent(query.mode)}`, { method: 'GET', redirect: 'manual' });
  },
  googleCallback: async (params) => {
    const query = authGoogleCallbackQuerySchema.parse(params);
    const search = new URLSearchParams();
    if (query.code) search.set('code', query.code);
    if (query.state) search.set('state', query.state);
    if (query.error) search.set('error', query.error);
    await req(`/auth/google/callback${search.size ? `?${search.toString()}` : ''}`, {
      method: 'GET',
      redirect: 'manual',
    });
  },
  getClientVersion: async () => clientVersionSchema.parse(await req('/meta/client')),
  requestCode: async (email) => {
    const request = authRequestCodeRequestSchema.parse({ email });
    const response: unknown = await req('/auth/request-code', {
      method: 'POST',
      body: JSON.stringify(request),
    });
    return authRequestCodeResponseSchema.parse(response);
  },
  verifyCode: async (email, code) => {
    const request = authVerifyCodeRequestSchema.parse({ email, code });
    const response: unknown = await req('/auth/verify-code', {
      method: 'POST',
      body: JSON.stringify(request),
    });
    return authVerifyCodeResponseSchema.parse(response);
  },
  signup: async (data) => {
    const request = authSignupRequestSchema.parse(data);
    const response: unknown = await req('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(request),
    });
    return authSignupResponseSchema.parse(response);
  },
  listSessions: async () => authSessionSchema.array().parse(await req('/auth/sessions')),
  revokeSession: async (id) => {
    await req(`/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  logout: async () => {
    await req('/auth/logout', { method: 'POST' });
    refreshAt = 0;
    if (refreshTimer) clearTimeout(refreshTimer);
    writeRefreshState('expired');
  },
  logoutAll: async () => {
    await req('/auth/logout-all', { method: 'POST' });
    refreshAt = 0;
    if (refreshTimer) clearTimeout(refreshTimer);
    writeRefreshState('expired');
  },
  logoutOtherSessions: async () => {
    await req('/auth/logout-others', { method: 'POST' });
  },
  usernameAvailable: async (username) => {
    const query = usernameAvailableQuerySchema.parse({ u: username.replace(/^#/, '') });
    const response: unknown = await req(
      `/users/username-available?u=${encodeURIComponent(query.u)}`
    );
    return usernameAvailableResponseSchema.parse(response);
  },
  listSchools: async (query) => {
    const search = query?.trim();
    if (!search || search.length < 2) return [];
    const parsed = schoolSearchQuerySchema.parse({ q: search });
    const response: unknown = await req(`/schools?q=${encodeURIComponent(parsed.q)}`);
    return schoolSchema.array().parse(response);
  },
  me: async () => userSchema.parse(await req('/me')),
  updateMe: async (data) => {
    const body = userUpdateSchema.parse(data);
    return userSchema.parse(await req('/me', { method: 'PATCH', body: JSON.stringify(body) }));
  },
  setAvatar: async (data) => {
    const body = setAvatarRequestSchema.parse(data);
    const response: unknown = await req('/me/avatar', {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    return setAvatarResponseSchema.parse(response);
  },
  getAvatarCatalog: async () => {
    const response: unknown = await req('/me/avatars');
    return Array.isArray(response) ? response : [];
  },
  getSettings: async () => userSettingsSchema.parse(await req('/me/settings')),
  updateSettings: async (data) => {
    const body = userSettingsUpdateSchema.parse(data);
    return userSettingsSchema.parse(
      await req('/me/settings', { method: 'PATCH', body: JSON.stringify(body) })
    );
  },
  listSessionDevices: async () => sessionDeviceSchema.array().parse(await req('/me/sessions')),
  startEmailChange: async (email) => {
    const body = emailChangeStartSchema.parse({ email });
    const response: unknown = await req('/me/email-change/start', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return apiOkResponseSchema.parse(response);
  },
  verifyEmailChange: async (code) => {
    const body = emailChangeVerifySchema.parse({ code });
    const response: unknown = await req('/me/email-change/verify', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return apiOkResponseSchema.parse(response);
  },
  // PROPOSED: settings redesign
  sendFeedback: async (data) => {
    const body = feedbackRequestSchema.parse(data);
    const response: unknown = await req('/feedback', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return apiOkResponseSchema.parse(response);
  },
  // PROPOSED: settings redesign
  deleteAccount: async (username) =>
    req('/me', { method: 'DELETE', body: JSON.stringify({ username }) }),
  // PROPOSED: settings redesign
  setCommunityNotification: async (communityId, value) => {
    const valid = communityNotificationSchema.parse(value);
    const response: unknown = await req(
      `/me/communities/${encodeURIComponent(communityId)}/notification`,
      { method: 'PATCH', body: JSON.stringify({ value: valid }) }
    );
    return apiOkResponseSchema.parse(response);
  },

    setCommunityAllNotification: async (communityId, notifyAll) => {
    const valid = clusterAllPreferenceRequestSchema.parse({ notifyAll });
    const response: unknown = await req(
      `/me/communities/${encodeURIComponent(communityId)}/all-preference`,
      { method: 'PATCH', body: JSON.stringify(valid) }
    );
    return apiOkResponseSchema.parse(response);
  },
  cardPermissions: async (assetId) => {
    const { assetCardPermissionsSchema } = await import('./types');
    const response: unknown = await req(`/assets/${encodeURIComponent(assetId)}/card-permissions`);
    return assetCardPermissionsSchema.parse(response);
  },
  uploadCardAttachment: (file, onProgress) =>
    new Promise((resolve, reject) => {
      const { headers } = requestHeaders({
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) },
      });
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${appConfig.apiUrl}/cards/attachments`);
      xhr.withCredentials = true;
      headers.forEach((value, name) => xhr.setRequestHeader(name, value));
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) onProgress?.(Math.round((event.loaded / event.total) * 100));
      };
      xhr.onerror = () => reject(new ClientApiError({ code: 'card_attachment_upload_failed', message: "Couldn't upload that file. Try again." }));
      xhr.onabort = () => reject(new ClientApiError({ code: 'card_attachment_upload_aborted', message: 'Upload was cancelled.' }));
      xhr.onload = () => {
        let body: unknown;
        try { body = JSON.parse(xhr.responseText); } catch {
          reject(new ClientApiError({ code: 'invalid_response', message: "Couldn't upload that file. Try again." }, xhr.status));
          return;
        }
        if (xhr.status < 200 || xhr.status >= 300) {
          const error = body && typeof body === 'object' && 'error' in body ? body.error : undefined;
          reject(new ClientApiError({
            code: error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : 'card_attachment_upload_failed',
            message: error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' ? error.message : "Couldn't upload that file. Try again.",
          }, xhr.status));
          return;
        }
        resolve(stagedAttachmentResponseSchema.parse(body) as never);
      };
      xhr.send(file);
    }),
  createCard: async (assetId, data) => {
    const { createCardRequestSchema } = await import('@square/shared');
    const body = createCardRequestSchema.parse({
      tone: data.tone,
      title: data.title,
      body: data.body,
      attachmentIds: data.attachmentIds ?? [],
      clientMsgId: data.clientMsgId,
      art: data.art ?? null,
      ctaLabel: data.ctaLabel ?? null,
      ctaUrl: data.ctaUrl ?? null,
    });
    const response: unknown = await req(`/assets/${encodeURIComponent(assetId)}/cards`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    const normalized = normalizePostList({ items: [response] }).items[0];
    if (!normalized) throw new ClientApiError({ code: 'invalid_response', message: "Couldn't post the card. Try again." });
    return normalized;
  },

  // PROPOSED: not in backend doc
  createCommunity: async (data) => {
    const body = createCommunityRequestSchema.parse(data);
    const response: unknown = await req('/communities', { method: 'POST', body: JSON.stringify(body) });
    return normalizeCommunityDetail(response);
  },
  uploadCommunityImage: (id, kind, file, onProgress) =>
    new Promise((resolve, reject) => {
      const { headers } = requestHeaders({
        method: 'POST',
        headers: { 'Content-Type': file.type },
      });
      const xhr = new XMLHttpRequest();
      xhr.open(
        'POST',
        `${appConfig.apiUrl}/communities/${encodeURIComponent(id)}/media/${kind}`
      );
      xhr.withCredentials = true;
      headers.forEach((value, name) => xhr.setRequestHeader(name, value));
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress?.(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onerror = () => reject(new ClientApiError({
        code: 'community_image_upload_failed',
        message: 'Could not upload the cluster image. Try again.',
      }));
      xhr.onabort = () => reject(new ClientApiError({
        code: 'community_image_upload_aborted',
        message: 'Cluster image upload was cancelled.',
      }));
      xhr.onload = () => {
        let body: unknown;
        try {
          body = JSON.parse(xhr.responseText);
        } catch {
          reject(new ClientApiError({
            code: 'invalid_response',
            message: "Couldn't upload the photo. Please try again.",
          }, xhr.status));
          return;
        }
        if (xhr.status < 200 || xhr.status >= 300) {
          const error = body && typeof body === 'object' && 'error' in body
            ? body.error
            : undefined;
          reject(new ClientApiError({
            code: error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
              ? error.code
              : 'community_image_upload_failed',
            message: error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
              ? error.message
              : 'Could not upload the cluster image. Try again.',
          }, xhr.status));
          return;
        }
        try {
          resolve(communityImageResponseSchema.parse(body));
        } catch {
          reject(new ClientApiError({
            code: 'invalid_response',
            message: "Couldn't upload the photo. Please try again.",
          }, xhr.status));
        }
      };
      xhr.send(file);
    }),
  // PROPOSED: not in backend doc
  getCommunity: async (id) => {
    const response: unknown = await req(`/communities/${encodeURIComponent(id)}`);
    return normalizeCommunityDetail(response);
  },
  updateCommunity: async (id, data) => {
    const body = updateCommunityRequestSchema.parse(data);
    const response: unknown = await req(`/communities/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    return normalizeCommunityDetail(response);
  },
  updateCommunityMember: async (id, userId, data) => {
    const body = updateCommunityMemberRequestSchema.parse(data);
    const response: unknown = await req(
      `/communities/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    );
    return apiOkResponseSchema.parse(response);
  },
  removeCommunityMember: async (id, userId) => {
    const response: unknown = await req(
      `/communities/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
    return apiOkResponseSchema.parse(response);
  },
  transferCommunityOwnership: async (id, userId) => {
    const body = transferCommunityOwnershipRequestSchema.parse({ userId });
    const response: unknown = await req(`/communities/${encodeURIComponent(id)}/transfer`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return apiOkResponseSchema.parse(response);
  },
  deleteCommunity: async (id) => {
    const response: unknown = await req(`/communities/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return deleteCommunityResponseSchema.parse(response);
  },
  listCommunityInvites: async (id) => {
    const response: unknown = await req(`/communities/${encodeURIComponent(id)}/invites`);
    return communityInviteListSchema.parse(response);
  },
  createCommunityInvite: async (id, data) => {
    const body = createCommunityInviteRequestSchema.parse(data ?? {});
    const response: unknown = await req(`/communities/${encodeURIComponent(id)}/invites`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return communityInviteCreateResponseSchema.parse(response);
  },
  revokeCommunityInvite: async (id, inviteId) => {
    const response: unknown = await req(
      `/communities/${encodeURIComponent(id)}/invites/${encodeURIComponent(inviteId)}`,
      { method: 'DELETE' }
    );
    return apiOkResponseSchema.parse(response);
  },
  previewCommunityInvite: async (code) => {
    const response: unknown = await req(`/invites/${encodeURIComponent(code)}`);
    return communityInvitePreviewSchema.parse(response);
  },
  acceptCommunityInvite: async (code) => {
    const response: unknown = await req(`/invites/${encodeURIComponent(code)}/accept`, {
      method: 'POST',
    });
    return apiOkResponseSchema.parse(response);
  },
  // PROPOSED: not in backend doc
  joinCommunity: (id, acceptRulesVersion) =>
    req(`/communities/${encodeURIComponent(id)}/join`, {
      method: 'POST',
      body: JSON.stringify(acceptRulesVersion === undefined ? {} : { acceptRulesVersion }),
    }),
  // PROPOSED: not in backend doc
  leaveCommunity: (id) =>
    req(`/communities/${encodeURIComponent(id)}/membership`, { method: 'DELETE' }),
  // PROPOSED: not in backend doc
  listCommunityMembers: async (id) =>
    communityMembersSchema.parse(await req(`/communities/${id}/members`)),
  // PROPOSED: not in backend doc
  myCommunities: async () => {
    const response: unknown = await req(`/me/communities`);
    return normalizeCommunityList(response);
  },
  // PROPOSED: not in backend doc
  exploreCommunities: async (params) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.category) qs.set('category', params.category);
    if (params?.sort) qs.set('sort', params.sort);
    if (params?.school) qs.set('school', params.school);
    if (params?.cursor) qs.set('cursor', params.cursor);
    const q = qs.toString();
    const response: unknown = await req(`/explore/communities${q ? `?${q}` : ''}`);
    return normalizeExploreCommunityPage(response);
  },

  // PROPOSED: not in backend doc
  getAssetCatalog: () => req(`/asset-catalog`),
  // PROPOSED: not in backend doc
  listCommunityAssets: (slug) => req(`/communities/${encodeURIComponent(slug)}/assets`),
  // PROPOSED: not in backend doc
  addAsset: async (communitySlug, catalogKey) => {
    const body = addCommunityAssetRequestSchema.parse({ catalogKey });
    const response: unknown = await req(`/communities/${encodeURIComponent(communitySlug)}/assets`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return assetSchema.parse(response);
  },
  createCommunityAsset: async (communitySlug, data) => {
    const body = addCommunityAssetRequestSchema.parse(data);
    const response: unknown = await req(`/communities/${encodeURIComponent(communitySlug)}/assets`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return assetSchema.parse(response);
  },
  updateCommunityAsset: async (assetId, data) => {
    const body = updateCommunityAssetRequestSchema.parse(data);
    const response: unknown = await req(`/assets/${encodeURIComponent(assetId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    return assetSchema.parse(response);
  },
  // PROPOSED: not in backend doc
  reorderCommunityAssets: (slug, assetIds) =>
    req(`/communities/${encodeURIComponent(slug)}/assets/order`, {
      method: 'PUT',
      body: JSON.stringify({ assetIds }),
    }),
  // PROPOSED: not in backend doc
  deleteAsset: (assetId) => req(`/assets/${assetId}`, { method: 'DELETE' }),
  // PROPOSED: not in backend doc
  updateAssetPermissions: async (assetId, permissions) => {
    const body = updateAssetPermissionsRequestSchema.parse({ permissions });
    const response: unknown = await req(`/assets/${assetId}/permissions`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    return assetSchema.parse(response);
  },
  // PROPOSED: not in backend doc
  markAssetRead: (assetId) => req(`/assets/${assetId}/read`, { method: 'POST' }),

  // PROPOSED: not in backend doc
  listPosts: async (assetId, opts) =>
    normalizePostList(await req(
      `/assets/${assetId}/posts${opts?.after ? `?after=${encodeURIComponent(opts.after)}` : opts?.cursor ? `?cursor=${encodeURIComponent(opts.cursor)}` : ''}`
    )),
  listEvents: (assetId) => req(`/assets/${assetId}/events`),
  createEvent: (assetId, data) => req(`/assets/${assetId}/events`, { method: 'POST', body: JSON.stringify(data) }),
  updateEvent: (eventId, data) => req(`/events/${eventId}`, { method: 'PUT', body: JSON.stringify(data) }),
  cancelEvent: (eventId) => req(`/events/${eventId}/cancel`, { method: 'PUT' }),
  deleteEvent: (eventId) => req(`/events/${eventId}`, { method: 'DELETE' }),
  rsvpEvent: (eventId, state) => req(`/events/${eventId}/rsvp`, { method: 'PUT', body: JSON.stringify({ state }) }),
  // PROPOSED: not in backend doc (reply fields)
  createPost: (assetId, data) =>
    req(`/assets/${assetId}/posts`, { method: 'POST', body: JSON.stringify({ content: data.content, mediaIds: data.mediaIds, replyToId: data.replyToId, replyPreview: data.replyPreview, clientMsgId: data.clientMsgId }) }),
  // PROPOSED: not in backend doc
  listItems: (assetId) => req(`/assets/${assetId}/items`),
  // PROPOSED: not in backend doc
  createItem: (assetId, data) =>
    req(`/assets/${assetId}/items`, { method: 'POST', body: JSON.stringify(data) }),
  // PROPOSED: not in backend doc
  deleteItem: (assetId, itemId) => req(`/assets/${assetId}/items/${itemId}`, { method: 'DELETE' }),
  signUpload: async (data: UploadSignRequest) => {
    const body = uploadSignRequestSchema.parse(data);
    return uploadSignResponseSchema.parse(
      await req('/uploads/sign', { method: 'POST', body: JSON.stringify(body) })
    );
  },

  // PROPOSED: not in backend doc
  listProjects: (assetId) => req(`/assets/${assetId}/projects`),
  // PROPOSED: not in backend doc
  createProject: (assetId, data) =>
    req(`/assets/${assetId}/projects`, { method: 'POST', body: JSON.stringify(data) }),
  // PROPOSED: not in backend doc
  listCampaigns: (assetId) => req(`/assets/${assetId}/campaigns`),
  // PROPOSED: not in backend doc
  getProfile: (username) => req(`/u/${encodeURIComponent(username)}`),

  getPublicRank: (username) => req(`/users/${encodeURIComponent(username)}/rank`),
  getMyRank: () => req(`/me/rank`),
  markRankSeen: () => req(`/me/rank/seen`, { method: 'POST' }),

  // PROPOSED: not in backend doc
  listConversations: async () => {
    const response: unknown = await req(`/dm/conversations`);
    return dmConversationsResponseSchema.parse(response).items;
  },
  // PROPOSED: not in backend doc
  getOrCreateConversation: async (username) => {
    const body = dmStartRequestSchema.parse({ username });
    const response: unknown = await req(`/dm/conversations`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return dmStartResponseSchema.parse(response);
  },
  // PROPOSED: not in backend doc
  getConversation: (id) => req(`/dm/conversations/${id}`),
  // PROPOSED: not in backend doc
  listMessages: async (conversationId, opts) => {
    const query = dmMessageQuerySchema.parse(opts ?? {});
    const params = new URLSearchParams();
    if (query.before) params.set('before', query.before);
    if (query.after) params.set('after', query.after);
    if (query.limit) params.set('limit', String(query.limit));
    const queryString = params.toString();
    const suffix = queryString ? `?${queryString}` : '';
    return dmMessagesPageSchema.parse(
      await req<unknown>(`/dm/conversations/${conversationId}/messages${suffix}`)
    );
  },
  // PROPOSED: not in backend doc (reply fields)
  sendMessage: async (conversationId, text, opts) =>
    dmMessageSchema.parse(await req<unknown>(`/dm/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text, ...opts }),
    })),
  // PROPOSED: not in backend doc
  deleteMessage: (conversationId, messageId) =>
    req(`/dm/conversations/${conversationId}/messages/${messageId}`, { method: 'DELETE' }),
  // PROPOSED: not in backend doc
  setMyReaction: async (
    scope: ReactionScope,
    roomId: string,
    messageId: string,
    emoji: string,
    clientId: string
  ) => {
    const normalizedEmoji = normalizeReactionEmoji(emoji);
    if (!normalizedEmoji.trim()) throw new Error('setMyReaction requires a non-empty emoji');
    const body = reactionMeBodySchema.parse({ emoji: normalizedEmoji });
    const root = scope === 'dm' ? '/dm/messages' : '/messages';
    const path = `${root}/${encodeURIComponent(messageId)}/reactions/me`;
    const response: unknown = await req(path, {
      method: 'PUT',
      body: JSON.stringify(body),
      headers: { 'Idempotency-Key': clientId },
    });
    return reactionSummaryResponseSchema.parse(response);
  },
  removeMyReaction: async (
    scope: ReactionScope,
    roomId: string,
    messageId: string,
    clientId: string
  ) => {
    const root = scope === 'dm' ? '/dm/messages' : '/messages';
    const path = `${root}/${encodeURIComponent(messageId)}/reactions/me`;
    const response: unknown = await req(path, {
      method: 'DELETE',
      headers: { 'Idempotency-Key': clientId },
    });
    return reactionSummaryResponseSchema.parse(response);
  },
  // PROPOSED: not in backend doc
  listReactionUsers: async (scope, roomId, messageId, emoji, cursor) => {
    const request = reactionPathSchema.parse({ scope, roomId, messageId, emoji });
    const query = reactionUsersQuerySchema.parse({ cursor });
    const root = request.scope === 'dm' ? '/dm/messages' : '/messages';
    const params = new URLSearchParams();
    if (query.cursor) params.set('cursor', query.cursor);
    const response: unknown = await req(
      `${root}/${encodeURIComponent(request.messageId)}/reactions/${encodeURIComponent(request.emoji)}/users${params.size ? `?${params}` : ''}`
    );
    return reactionUsersPageSchema.parse(response);
  },
  // PROPOSED: not in backend doc
  subscribeReactionEvents: (scope, roomId, listener) => {
    const params = new URLSearchParams({ scope, roomId });
    const source = new EventSource(`${appConfig.apiUrl}/reactions/stream?${params}`, { withCredentials: true });
    const onReaction = (message: MessageEvent<string>) => {
      try {
        const event: unknown = JSON.parse(message.data);
        listener(reactionStreamEventSchema.parse(event));
      } catch (error) {
        console.error('Could not parse reaction.updated event', error);
      }
    };
    source.addEventListener('reaction.updated', onReaction as EventListener);
    source.addEventListener('reaction.resync', onReaction as EventListener);
    return () => {
      source.close();
    };
  },
  // PROPOSED: not in backend doc
  listMentions: async (scope: MentionScope, roomId: string) => {
    const validScope = mentionScopeSchema.parse(scope);
    const root =
      validScope === 'dm'
        ? `/dm/conversations/${encodeURIComponent(roomId)}`
        : `/assets/${encodeURIComponent(roomId)}`;
    const response: unknown = await req(`${root}/mentions?unread=true`);
    return mentionRecordSchema.array().parse(response);
  },
  // PROPOSED: not in backend doc
  markMentionsSeen: async (scope: MentionScope, roomId: string, data, options) => {
    const validScope = mentionScopeSchema.parse(scope);
    const request = mentionSeenRequestSchema.parse(data);
    const root =
      validScope === 'dm'
        ? `/dm/conversations/${encodeURIComponent(roomId)}`
        : `/assets/${encodeURIComponent(roomId)}`;
    const response: unknown = await req(`${root}/mentions/seen`, {
      method: 'POST',
      body: JSON.stringify(request),
      keepalive: options?.keepalive,
    });
    return apiOkResponseSchema.parse(response);
  },
  // PROPOSED: not in backend doc
  mentionableMembers: async (scope: MentionScope, roomId: string, params) => {
    const validScope = mentionScopeSchema.parse(scope);
    const query = mentionableQuerySchema.parse(params || {});
    const root =
      validScope === 'dm'
        ? `/dm/conversations/${encodeURIComponent(roomId)}`
        : `/assets/${encodeURIComponent(roomId)}`;
    const searchParams = new URLSearchParams();
    if (query.q) searchParams.set('q', query.q);
    if (query.cursor) searchParams.set('cursor', query.cursor);
    if (query.limit) searchParams.set('limit', String(query.limit));
    const response: unknown = await req(
      `${root}/mentionable${searchParams.size ? `?${searchParams}` : ''}`
    );
    return mentionableMembersPageSchema.parse(response);
  },
  // PROPOSED: not in backend doc
  markRead: (conversationId) =>
    req(`/dm/conversations/${conversationId}/read`, { method: 'POST', body: JSON.stringify({}) }),
  // PROPOSED: not in backend doc
  unreadCount: async () => {
    const rawSummary: unknown = await req('/me/unread');
    const summary = unreadSummarySchema.parse(rawSummary);
    return {
      unread: summary.dm.unread + summary.assets.reduce((total, asset) => total + asset.unread, 0),
      mentions:
        summary.dm.mentions + summary.assets.reduce((total, asset) => total + asset.mentions, 0),
    };
  },
  unreadSummary: async () => {
    const rawSummary: unknown = await req('/me/unread');
    return unreadSummarySchema.parse(rawSummary);
  },

  // PROPOSED: not in backend doc
  blockUser: (username) =>
    req(`/me/blocks`, { method: 'POST', body: JSON.stringify({ username }) }),
  // PROPOSED: not in backend doc
  unblockUser: (username) =>
    req(`/me/blocks/${encodeURIComponent(username)}`, { method: 'DELETE' }),
  // PROPOSED: not in backend doc
  listBlocked: () => req(`/me/blocks`),
  // PROPOSED: not in backend doc
  reportUser: (username, reason, note) =>
    req(`/reports`, {
      method: 'POST',
      body: JSON.stringify({
        targetKind: 'user',
        targetId: username.replace(/^#/, ''),
        reason,
        details: note,
      }),
    }),

  // PROPOSED: not in backend doc
  search: async (q, options) => {
    const query = searchQuerySchema.parse({ q, type: options.type, limit: options.limit, cursor: options.cursor });
    const params = new URLSearchParams({ q: query.q, type: query.type });
    if (query.limit) params.set('limit', String(query.limit));
    if (query.cursor) params.set('cursor', query.cursor);
    return searchPageSchema.parse(await req<unknown>(`/search?${params}`, { signal: options.signal }));
  },
  searchSuggested: async () => searchSuggestedSchema.parse(await req<unknown>(`/search/suggested`)),
  upcomingEvents: async (limit = 3) => {
    const query = upcomingEventsQuerySchema.parse({ limit });
    const params = new URLSearchParams({ limit: String(query.limit) });
    return upcomingEventsPageSchema.parse(await req<unknown>(`/events/upcoming?${params}`));
  },
  newFromSchool: async (options = {}) => {
    const query = newSchoolQuerySchema.parse(options);
    const params = new URLSearchParams();
    if (query.limit) params.set('limit', String(query.limit));
    if (query.cursor) params.set('cursor', query.cursor);
    return newSchoolPageSchema.parse(await req<unknown>(
      `/discover/new-students${params.size ? `?${params}` : ''}`
    ));
  },
  // PROPOSED: not in backend doc
  getPresence: (ids) => req(`/presence?ids=${encodeURIComponent(ids.join(','))}`),
  heartbeatPresence: async (active, clientId) =>
    apiOkResponseSchema.parse(await req<unknown>('/me/presence/heartbeat', {
      method: 'POST',
      body: JSON.stringify(presenceHeartbeatRequestSchema.parse({ active, clientId })),
    })),
  // PROPOSED: not in backend doc
  setPresence: (mode) => req(`/me/presence`, { method: 'PATCH', body: JSON.stringify({ mode }) }),
  // PROPOSED: not in backend doc
  recentDms: async (limit = 6) => {
    const response: unknown = await req(`/dm/conversations?limit=${limit}`);
    return dmConversationsResponseSchema.parse(response).items;
  },
  // PROPOSED: not in backend doc
  setConversationMuted: (conversationId, muted) =>
    req(`/dm/conversations/${conversationId}`, {
      method: 'PATCH',
      body: JSON.stringify({ muted }),
    }),
  // PROPOSED: not in backend doc
  hideConversation: (conversationId) =>
    req(`/dm/conversations/${conversationId}`, { method: 'DELETE' }),

  // PROPOSED: not in backend doc
  discover: async () => discoverResponseSchema.parse(await req<unknown>('/discover')),
  // PROPOSED: not in backend doc
  dismissPerson: async (id) =>
    apiOkResponseSchema.parse(
      await req(`/discover/people/${encodeURIComponent(id)}/dismiss`, { method: 'POST' })
    ),

  listClusterRules: (slug) => req(`/communities/${encodeURIComponent(slug)}/rules`),
  createClusterRule: (slug, data) =>
    req(`/communities/${encodeURIComponent(slug)}/rules`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateClusterRule: (slug, ruleId, data) =>
    req(`/communities/${encodeURIComponent(slug)}/rules/${encodeURIComponent(ruleId)}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  archiveClusterRule: (slug, ruleId) =>
    req(`/communities/${encodeURIComponent(slug)}/rules/${encodeURIComponent(ruleId)}/archive`, { method: 'POST' }),
  restoreClusterRule: (slug, ruleId) =>
    req(`/communities/${encodeURIComponent(slug)}/rules/${encodeURIComponent(ruleId)}/restore`, { method: 'POST' }),
  reorderClusterRules: (slug, ids) =>
    req(`/communities/${encodeURIComponent(slug)}/rules/reorder`, {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  agreeClusterRules: (slug, version) =>
    req(`/communities/${encodeURIComponent(slug)}/rules/agree`, {
      method: 'POST',
      body: JSON.stringify({ version }),
    }),
  updateClusterRulesSettings: (slug, rulesRequired) =>
    req(`/communities/${encodeURIComponent(slug)}/rules-settings`, {
      method: 'PATCH',
      body: JSON.stringify({ rulesRequired }),
    }),
  reportClusterTarget: (slug, data) =>
    new Promise((resolve, reject) => {
      const idempotencyKey = `report:${data.targetKind}:${data.targetId}`;
      req<{ id: string; duplicate?: boolean }>(`/communities/${encodeURIComponent(slug)}/reports`, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(data),
      }).then((result) => resolve({ id: result.id, duplicate: result.duplicate === true }), reject);
    }),
  reportToSquare: (slug, data) =>
    req(`/communities/${encodeURIComponent(slug)}/platform-reports`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  listClusterReports: (slug, status) =>
    req(`/communities/${encodeURIComponent(slug)}/reports?status=${status}`),
  getClusterReport: (slug, reportId) =>
    req(`/communities/${encodeURIComponent(slug)}/reports/${encodeURIComponent(reportId)}`),
  actOnClusterReport: (slug, reportId, data) =>
    req(`/communities/${encodeURIComponent(slug)}/reports/${encodeURIComponent(reportId)}/actions`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  listClusterRestrictions: (slug) => req(`/communities/${encodeURIComponent(slug)}/restrictions`),
  revokeClusterRestriction: (slug, userId, kind) =>
    req(`/communities/${encodeURIComponent(slug)}/restrictions/${encodeURIComponent(userId)}?kind=${kind}`, {
      method: 'DELETE',
    }),
  getMyClusterRestriction: (slug) => req(`/communities/${encodeURIComponent(slug)}/moderation/me`),
  listClusterAudit: (slug, cursor) =>
    req(`/communities/${encodeURIComponent(slug)}/moderation/audit${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
  listNotices: () => req('/me/notices'),
  readNotice: (id) => req(`/me/notices/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  getClusterModerationOverview: (slug) =>
    req(`/communities/${encodeURIComponent(slug)}/moderation/overview`),
  listClusterViolations: (slug, filters = {}) => {
    const params = new URLSearchParams();
    if (filters.status) params.set('status', filters.status);
    if (filters.severity) params.set('severity', filters.severity);
    if (filters.detection) params.set('detection', filters.detection);
    if (filters.cursor) params.set('cursor', filters.cursor);
    const query = params.toString();
    return req(`/communities/${encodeURIComponent(slug)}/violations${query ? `?${query}` : ''}`);
  },
  listClusterAppeals: (slug, status, cursor) =>
    req(`/communities/${encodeURIComponent(slug)}/appeals?status=${status}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`),
  getClusterAppeal: (slug, appealId) =>
    req(`/communities/${encodeURIComponent(slug)}/appeals/${encodeURIComponent(appealId)}`),
  claimClusterAppeal: (slug, appealId) =>
    req(`/communities/${encodeURIComponent(slug)}/appeals/${encodeURIComponent(appealId)}/claim`, { method: 'POST' }),
  decideClusterAppeal: (slug, appealId, data) =>
    req(`/communities/${encodeURIComponent(slug)}/appeals/${encodeURIComponent(appealId)}/decision`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getClusterLadder: (slug) =>
    req(`/communities/${encodeURIComponent(slug)}/escalation-ladder`),
  updateClusterLadder: (slug, data) =>
    req(`/communities/${encodeURIComponent(slug)}/escalation-ladder`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  getMyClusterAppeal: (actionId) => req(`/appeals/${encodeURIComponent(actionId)}`),
  submitClusterAppeal: (actionId, data) =>
    req(`/appeals/${encodeURIComponent(actionId)}`, { method: 'POST', body: JSON.stringify(data) }),
  withdrawClusterAppeal: (appealId) =>
    req(`/appeals/${encodeURIComponent(appealId)}/withdraw`, { method: 'POST' }),
};
