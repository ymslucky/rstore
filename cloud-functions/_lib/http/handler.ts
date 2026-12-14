import { API_ERROR_CODES, type ApiFailure } from '../../../lib/contracts';
import { EdgeOneBlobStore } from '../adapters/edgeone-blob';
import { STORE_NAME } from '../config';
import { AppError, toAppError } from '../domain/errors';
import { S3RequestError } from '../adapters/s3';
import { createSecurityService } from '../services/security-service';
import { StoragesRepository } from '../repositories/storages-repository';
import { createStorageService } from '../services/storage-service';
import { fileStoreFor } from '../services/storage-factory';
import { effectiveLimits } from '../domain/limits';
import { SettingsRepository } from '../repositories/settings-repository';
import type { FilesService } from '../services/files-service';
import { createFilesService } from '../services/files-service';
import type { SettingsService } from '../services/settings-service';
import { createSettingsService } from '../services/settings-service';

export type FunctionContext = {
  request: Request;
  env?: Record<string, string | undefined>;
};

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export function fail(code: string, message: string, status: number): Response {
  return json({ error: { code, message } } satisfies ApiFailure, status);
}

function requestId(): string {
  const cryptoApi = globalThis.crypto as Crypto | undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 生效设置 + 业务服务：每个请求组装一次，设置来自应用内配置（带缓存） */
export function storageService(context: FunctionContext) {
  void context;
  return createStorageService(new StoragesRepository(new EdgeOneBlobStore(STORE_NAME), STORE_NAME));
}

export async function filesService(
  context: FunctionContext,
  storageId?: string,
): Promise<FilesService> {
  const control = new EdgeOneBlobStore(STORE_NAME);
  const settings = await new SettingsRepository(control, STORE_NAME).read();
  const storage = await storageService(context).resolve(storageId);
  return createFilesService(fileStoreFor(storage), effectiveLimits(settings, storage));
}

export async function settingsService(context: FunctionContext): Promise<SettingsService> {
  void context;
  const store = new EdgeOneBlobStore(STORE_NAME);
  return createSettingsService(new SettingsRepository(store, STORE_NAME));
}

export function securityService(context: FunctionContext) {
  return createSecurityService(new EdgeOneBlobStore(STORE_NAME), STORE_NAME, context);
}

/**
 * 统一 handler 外壳：请求 id、错误信封、日志。
 * 路由文件只需要关心「调用哪个用例、返回什么」。
 */
export function createHandler(
  run: (context: FunctionContext) => Promise<Response>,
  options: { public?: boolean } = {},
): (context: FunctionContext) => Promise<Response> {
  return async (context) => {
    const id = requestId();
    try {
      if (!options.public && process.env.RSTORE_AUTH_DISABLED !== '1') {
        await securityService(context).requireSession(context.request);
      }
      const response = await run(context);
      response.headers.set('X-Request-Id', id);
      return response;
    } catch (error) {
      const appError =
        error instanceof S3RequestError
          ? new AppError(
              API_ERROR_CODES.storageError,
              `存储服务返回 ${error.status}${error.code ? `（${error.code}）` : ''}，请检查存储配置。`,
              502,
            )
          : toAppError(error);
      if (appError.status >= 500) {
        console.error(`[files][${id}] ${appError.code}`, error);
      } else {
        console.warn(`[files][${id}] ${appError.code}: ${appError.message}`);
      }
      const detail =
        appError.status >= 500 && error instanceof Error
          ? `（${error.name}: ${error.message.slice(0, 200)}）`
          : '' ;
      const response = fail(appError.code, `${appError.message}${detail}`, appError.status);
      response.headers.set('X-Request-Id', id);
      return response;
    }
  };
}

export async function readJsonBody<T>(context: FunctionContext): Promise<T> {
  try {
    return (await context.request.json()) as T;
  } catch {
    throw new AppError(API_ERROR_CODES.invalidBody, '请求体不是合法的 JSON。', 400);
  }
}

export function queryParam(context: FunctionContext, name: string): string | null {
  return new URL(context.request.url).searchParams.get(name);
}

/** 中文文件名用 RFC 5987 编码；inline 用于预览，其余强制附件下载 */
export function attachmentHeaders(
  name: string,
  type: string,
  inline = false,
): Record<string, string> {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return {
    'Content-Type': type || 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'Cache-Control': 'private, max-age=0, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
  };
}
