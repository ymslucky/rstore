import { API_ERROR_CODES } from '../../../lib/contracts';
import { AppError } from '../../_lib/domain/errors';
import {
  createHandler,
  filesService,
  json,
  queryParam,
} from '../../_lib/http/handler';

/**
 * POST /api/files/upload?name=...&type=...&size=... —— 服务端中转上传（兜底通道）。
 * 正常路径是浏览器预签名直传；直传被网络/跨域拦截时前端自动回退到这里。
 */
export const onRequestPost = createHandler(async (context) => {
  const name = queryParam(context, 'name');
  const type = queryParam(context, 'type');
  const size = Number(queryParam(context, 'size'));

  let body: ArrayBuffer;
  try {
    body = await context.request.arrayBuffer();
  } catch (error) {
    console.error('[files] 读取请求体失败', error);
    throw new AppError(API_ERROR_CODES.invalidBody, '读取上传内容失败，请重试。', 400);
  }

  const service = await filesService(context);
  const item = await service.proxyUpload({ name, type, size, body });
  return json({ file: item }, 201);
});
