import crypto from 'node:crypto';

import { AppError } from '../domain/errors';

export const SECURITY_KEY = 'settings/security.json';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const DOWNLOAD_TTL_SECONDS = 10 * 60;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 128;

export type SecurityConfig = {
  version: 1;
  passwordHash: string;
  salt: string;
  sessionSecret: string;
  updatedAt: number;
};

/** 存储抽象：只依赖 readJson / writeJson，便于单测 */
export type SecurityStore = {
  readJson(key: string): Promise<unknown | null>;
  writeJson(key: string, value: unknown): Promise<void>;
};

const cache = new Map<string, { value: SecurityConfig | null; expiresAt: number }>();
const CACHE_TTL_MS = 5_000;

export function resetSecurityCache(): void {
  cache.clear();
}

export async function readSecurityConfig(
  store: SecurityStore,
  storeName: string,
  now = Date.now(),
): Promise<SecurityConfig | null> {
  const cached = cache.get(storeName);
  if (cached && cached.expiresAt > now) return cached.value;

  const raw = await store.readJson(SECURITY_KEY);
  const value = normalizeSecurityConfig(raw);
  cache.set(storeName, { value, expiresAt: now + CACHE_TTL_MS });
  return value;
}

export async function writeSecurityConfig(
  store: SecurityStore,
  storeName: string,
  config: SecurityConfig,
): Promise<void> {
  await store.writeJson(SECURITY_KEY, config);
  cache.set(storeName, { value: config, expiresAt: Date.now() + CACHE_TTL_MS });
}

function normalizeSecurityConfig(raw: unknown): SecurityConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<SecurityConfig>;
  if (
    value.version !== 1 ||
    typeof value.passwordHash !== 'string' ||
    typeof value.salt !== 'string' ||
    typeof value.sessionSecret !== 'string'
  ) {
    return null;
  }
  return {
    version: 1,
    passwordHash: value.passwordHash,
    salt: value.salt,
    sessionSecret: value.sessionSecret,
    updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : 0,
  };
}

function scrypt(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, derived) => {
      if (error) reject(error);
      else resolve(derived);
    });
  });
}

export function validatePassword(password: unknown): string {
  if (typeof password !== 'string') {
    throw new AppError('WEAK_PASSWORD', '密码不能为空。', 400);
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw new AppError('WEAK_PASSWORD', `密码至少需要 ${PASSWORD_MIN_LENGTH} 个字符。`, 400);
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    throw new AppError('WEAK_PASSWORD', `密码不能超过 ${PASSWORD_MAX_LENGTH} 个字符。`, 400);
  }
  return password;
}

export async function createPasswordHash(password: string): Promise<{ hash: string; salt: string }> {
  const salt = crypto.randomBytes(16).toString('base64url');
  const derived = await scrypt(validatePassword(password), salt);
  return { hash: derived.toString('base64url'), salt };
}

export async function verifyPassword(
  password: unknown,
  config: Pick<SecurityConfig, 'passwordHash' | 'salt'>,
): Promise<boolean> {
  if (typeof password !== 'string' || password.length === 0) return false;
  const derived = await scrypt(password, config.salt);
  const expected = Buffer.from(config.passwordHash, 'base64url');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

export function generateSessionSecret(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function hmac(secret: string, payload: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

export type SessionResult = { token: string; expiresAt: number };

export function issueSession(secret: string, now = Date.now()): SessionResult {
  const expiresAt = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  return { token: `${expiresAt}.${hmac(secret, `v1|${expiresAt}`)}`, expiresAt };
}

export function verifySession(secret: string, token: string | undefined): boolean {
  if (!token) return false;
  const [expRaw, signature] = token.split('.');
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || !signature) return false;
  const expected = hmac(secret, `v1|${exp}`);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  return exp > Date.now() / 1000;
}

/** 下载/预览用的短时签名 URL，避免依赖 Cookie 或 Authorization 头 */
export function signDownload(secret: string, storage: string, key: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + DOWNLOAD_TTL_SECONDS;
  return `/api/files/download?storage=${encodeURIComponent(storage)}&key=${encodeURIComponent(key)}&exp=${exp}&sig=${hmac(
    secret,
    `dl|${storage}|${key}|${exp}`,
  )}`;
}

export function verifyDownload(
  secret: string,
  storage: string,
  key: string,
  exp: string | null,
  sig: string | null,
): boolean {
  if (!exp || !sig) return false;
  const expNumber = Number(exp);
  if (!Number.isFinite(expNumber) || expNumber <= Date.now() / 1000) return false;
  const expected = hmac(secret, `dl|${storage}|${key}|${expNumber}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const attempts = new Map<string, { count: number; resetAt: number }>();

/** 单实例限流：5 分钟内最多 10 次失败 */
export function loginRateLimited(ip: string, now = Date.now()): boolean {
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < now) {
    attempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 10;
}

export function bearerToken(request: Request): string | undefined {
  const header = request.headers.get('authorization');
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1];
}
