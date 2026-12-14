import { verifyShareToken } from '../../_lib/auth/share';
import { attachmentHeaders, createHandler, filesService, queryParam, securityService } from '../../_lib/http/handler';

/** GET /api/share/file?token=... —— 凭签名令牌只读下载（无需登录，带过期） */
export const onRequestGet = createHandler(async (context) => {
  const secret = await securityService(context).signingSecret();
  const key = verifyShareToken(queryParam(context, 'token') ?? '', secret);
  const service = await filesService(context);
  const target = await service.download(key);
  return new Response(target.stream, {
    status: 200,
    headers: attachmentHeaders(target.name, target.type, false),
  });
}, { public: true });