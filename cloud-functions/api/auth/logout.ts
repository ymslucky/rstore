import { createHandler, json } from '../../_lib/http/handler';

/** POST /api/auth/logout —— 客户端清除令牌即可；保留接口便于以后服务端吊销 */
export const onRequestPost = createHandler(async () => json({ ok: true }), { public: true });
