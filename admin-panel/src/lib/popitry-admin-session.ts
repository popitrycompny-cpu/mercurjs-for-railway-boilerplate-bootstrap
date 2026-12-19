const STORAGE_KEY = "popitry_adminium_sso_session";
const LEGACY_KEY = "popitry_adminium_sso_token";
const DEFAULT_TTL_SECONDS = 8 * 60 * 60;

type StoredSession = {
  token: string;
  expiresAt: number;
};

function parseSession(value: string | null): StoredSession | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<StoredSession>;
    if (typeof parsed.token !== "string" || !parsed.token) return null;
    if (typeof parsed.expiresAt !== "number" || !Number.isFinite(parsed.expiresAt)) return null;
    return { token: parsed.token, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

export function savePopitryAdminToken(token: string, expiresInSeconds = DEFAULT_TTL_SECONDS) {
  if (typeof window === "undefined" || !token) return;
  const ttl = Math.min(DEFAULT_TTL_SECONDS, Math.max(60, Number(expiresInSeconds) || DEFAULT_TTL_SECONDS));
  const session: StoredSession = {
    token,
    expiresAt: Date.now() + Math.max(60, ttl - 60) * 1000,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    window.sessionStorage.removeItem(LEGACY_KEY);
  } catch {
    // Fall back to this tab if browser storage is restricted.
    try { window.sessionStorage.setItem(LEGACY_KEY, token); } catch { /* storage unavailable */ }
  }
}

export function getPopitryAdminToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = parseSession(window.localStorage.getItem(STORAGE_KEY));
    if (stored && stored.expiresAt > Date.now()) return stored.token;
    if (stored) window.localStorage.removeItem(STORAGE_KEY);

    // Migrate an existing sessionStorage token once so users are not forced
    // to reconnect immediately after this update is deployed.
    const legacy = window.sessionStorage.getItem(LEGACY_KEY);
    if (legacy) {
      savePopitryAdminToken(legacy);
      return legacy;
    }
  } catch {
    try { return window.sessionStorage.getItem(LEGACY_KEY); } catch { return null; }
  }
  return null;
}

export function clearPopitryAdminToken() {
  if (typeof window === "undefined") return;
  try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* storage unavailable */ }
  try { window.sessionStorage.removeItem(LEGACY_KEY); } catch { /* storage unavailable */ }
}
