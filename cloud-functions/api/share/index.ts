import {
  createHandler,
  filesService,
  json,
  queryParam,
  securityService,
  storageService,
} from '../../_lib/http/handler';
import { createShareToken } from '../../_lib/auth/share';
import { readJsonBody } from '../../_lib/http/handler';

/** POST /api/share —— 为指定存储的文件生成只读、带有效期的分享链接 */
export const onRequestPost = createHandler(async (context) => {
  const body = await readJsonBody<{ key?: unknown; days?: unknown; storage?: unknown }>(context);
  if (typeof body.key !== 'string') {
    return json({ error: { code: 'INVALID_KEY', message: '文件标识不合法。' } }, 400);
  }
  const storage = await storageService(context).resolve(
    typeof body.storage === 'string' ? body.storage : undefined,
  );
  const days = typeof body.days === 'number' ? body.days : 7;
  const secret = await securityService(context).signingSecret();
  const token = createShareToken(storage.id, body.key, days, secret);
  const origin = new URL(context.request.url).origin;
  return json({
    url: `${origin}/api/share/file?token=${encodeURIComponent(token)}`,
    expiresInDays: Math.min(30, Math.max(1, Math.trunc(days))),
  });
});