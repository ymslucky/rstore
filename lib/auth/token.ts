const STORAGE_KEY = "rstore.session";

type StoredSession = { token: string; expiresAt: number };

export function readToken(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.token !== "string" ||
      typeof parsed.expiresAt !== "number" ||
      parsed.expiresAt <= Date.now() / 1000
    ) {
      window.localStorage.removeItem(STORAGE_KEY);
      return undefined;
    }
    return parsed.token;
  } catch {
    return undefined;
  }
}

export function saveSession(token: string, expiresAt: number): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, expiresAt }));
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}
