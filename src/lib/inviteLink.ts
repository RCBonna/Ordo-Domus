export const DEFAULT_SYSTEM_APP_URL = 'https://www.scientiam.app.br/';
export const INVITE_APP_URL_STORAGE_KEY = 'ordo_invite_app_url';
export const PENDING_INVITE_CODE_STORAGE_KEY = 'ordo_pending_invite_code';

export function buildUnitInviteUrl(rawAppUrl: string, inviteCode: string): string {
  const candidate = rawAppUrl.trim() || DEFAULT_SYSTEM_APP_URL;
  const normalized = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
  const url = new URL(normalized);
  const cleanCode = inviteCode.trim();
  if (cleanCode) {
    url.searchParams.set('convite', cleanCode);
  }
  return url.toString();
}

export function readStoredInviteAppUrl(): string {
  try {
    const saved = window.localStorage.getItem(INVITE_APP_URL_STORAGE_KEY)?.trim();
    return saved || DEFAULT_SYSTEM_APP_URL;
  } catch {
    return DEFAULT_SYSTEM_APP_URL;
  }
}

export function saveInviteAppUrl(appUrl: string): void {
  try {
    const trimmed = appUrl.trim();
    if (trimmed) {
      window.localStorage.setItem(INVITE_APP_URL_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(INVITE_APP_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function captureInviteCodeFromLocation(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('convite')?.trim();
    if (code) {
      window.localStorage.setItem(PENDING_INVITE_CODE_STORAGE_KEY, code);
      return code;
    }
    return window.localStorage.getItem(PENDING_INVITE_CODE_STORAGE_KEY)?.trim() || null;
  } catch {
    return null;
  }
}

export function clearPendingInviteCode(): void {
  try {
    window.localStorage.removeItem(PENDING_INVITE_CODE_STORAGE_KEY);
    const url = new URL(window.location.href);
    if (url.searchParams.has('convite')) {
      url.searchParams.delete('convite');
      window.history.replaceState({}, '', url.toString());
    }
  } catch {
    // Ignore errors
  }
}
