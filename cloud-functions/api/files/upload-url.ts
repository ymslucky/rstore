import {
  createHandler,
  filesService,
  json,
  readJsonBody,
} from '../../_lib/http/handler';

type UploadUrlBody = { name?: unknown; size?: unknown; type?: unknown };

/** POST /api/files/upload-url —— 签发预签名直传地址 */
export const onRequestPost = createHandler(async (context) => {
  const body = await readJsonBody<UploadUrlBody>(context);
  const service = await filesService(context);
  const ticket = await service.requestUpload(body);
  return json(ticket, 201);
});
