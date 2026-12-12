import crypto from 'node:crypto';

import { AppError } from '../domain/errors';

export const SESSION_COOKIE = 'rstore_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export function envOf(
  context: { env?: Record<string, string | undefined> },
  name: string,
): string | undefined {
  return context.env?.[name] ?? process.env[name];
}

export function accessSecret(context: {
  env?: Record<string, string | undefined>;
}): { password: string; secret: string } {
  const password = envOf(context, 'RSTORE_ACCESS_PASSWORD');
  const secret = envOf(context, 'RSTORE_SESSION_SECRET') ?? password;
  if (!password || !secret) {
    throw new AppError('AUTH_NOT_CONFIGURED', '访问密码尚未配置，暂时无法登录。', 503);
  }
  return { password, secret };
}

function hmac(secret: string, payload: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createSessionToken(secret: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  return `${exp}.${hmac(secret, `v1|${exp}`)}`;
}

export function verifySessionToken(secret: string, token: string | undefined): boolean {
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

export function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get('cookie') ?? '';
  return Object.fromEntries(
    header
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const index = part.indexOf('=');
        return index < 0 ? [part, ''] : [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
      }),
  );
}

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function passwordMatches(input: unknown, expected: string): boolean {
  if (typeof input !== 'string') return false;
  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const attempts = new Map<string, { count: number; resetAt: number }>();

/** 单实例登录限流：5 分钟内最多 10 次失败 */
export function loginRateLimited(ip: string, now = Date.now()): boolean {
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < now) {
    attempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 10;
}

export function requireSession(context: {
  request: Request;
  env?: Record<string, string | undefined>;
}): void {
  // 测试环境显式关闭鉴权（线上不设置该变量）
  if (process.env.RSTORE_AUTH_DISABLED === '1') return;
  const { secret } = accessSecret(context);
  const token = parseCookies(context.request)[SESSION_COOKIE];
  if (!verifySessionToken(secret, token)) {
    throw new AppError('UNAUTHORIZED', '请先登录后再操作。', 401);
  }
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
