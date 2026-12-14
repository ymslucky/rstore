import type { StorageSaveRequest } from '../../../lib/contracts';
import { createHandler, json, readJsonBody, storageService } from '../../_lib/http/handler';

/** GET /api/storages —— 存储列表（密钥不回显） */
export const onRequestGet = createHandler(async (context) => {
  return json(await storageService(context).list());
});

/** PUT /api/storages —— 新增或修改存储 */
export const onRequestPut = createHandler(async (context) => {
  const body = await readJsonBody<StorageSaveRequest>(context);
  return json(await storageService(context).save(body));
});

/** DELETE /api/storages?id= —— 删除存储（内置存储不可删） */
export const onRequestDelete = createHandler(async (context) => {
  const id = new URL(context.request.url).searchParams.get('id') ?? undefined;
  return json(await storageService(context).remove(id));
});

/** POST /api/storages —— 测试连通性 */
export const onRequestPost = createHandler(async (context) => {
  const body = await readJsonBody<{ id?: unknown }>(context);
  return json(await storageService(context).test(body.id));
});