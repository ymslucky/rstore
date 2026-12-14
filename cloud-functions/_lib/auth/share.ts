import crypto from 'node:crypto';

import { AppError } from '../domain/errors';

const MAX_DAYS = 30;

type SharePayload = { key: string; storage: string; exp: number };

function hmac(secret: string, payload: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

function encode(payload: SharePayload): string {
  return Buffer.from(JSON.stringify(payload)).toString('base64url');
}

function decode(value: string): SharePayload {
  return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as SharePayload;
}

/** 签名分享令牌：只读、带过期时间，不依赖登录会话 */
export function createShareToken(
  storage: string,
  key: string,
  days: number,
  secret: string,
  now = Date.now(),
): string {
  const ttlDays = Math.min(MAX_DAYS, Math.max(1, Math.trunc(days)));
  const body = encode({ key, storage, exp: Math.floor(now / 1000) + ttlDays * 24 * 60 * 60 });
  return `${body}.${hmac(secret, body)}`;
}

export function verifyShareToken(token: string, secret: string, now = Date.now()): { key: string; storage: string } {
  const [body, signature] = token.split('.');
  if (!body || !signature) {
    throw new AppError('SHARE_INVALID', '分享链接无效。', 401);
  }
  const expected = hmac(secret, body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new AppError('SHARE_INVALID', '分享链接无效。', 401);
  }
  let payload: SharePayload;
  try {
    payload = decode(body);
  } catch {
    throw new AppError('SHARE_INVALID', '分享链接无效。', 401);
  }
  if (
    typeof payload.key !== 'string' ||
    typeof payload.storage !== 'string' ||
    typeof payload.exp !== 'number' ||
    payload.exp <= now / 1000
  ) {
    throw new AppError('SHARE_EXPIRED', '分享链接已过期。', 410);
  }
  return { key: payload.key, storage: payload.storage };
}

export function shareSecret(context: { env?: Record<string, string | undefined> }): string {
  const secret =
    context.env?.RSTORE_SHARE_SECRET ??
    process.env.RSTORE_SHARE_SECRET ??
    context.env?.RSTORE_SESSION_SECRET ??
    process.env.RSTORE_SESSION_SECRET ??
    context.env?.RSTORE_ACCESS_PASSWORD ??
    process.env.RSTORE_ACCESS_PASSWORD;
  if (!secret) {
    throw new AppError('SHARE_NOT_CONFIGURED', '分享功能尚未配置。', 503);
  }
  return secret;
}
