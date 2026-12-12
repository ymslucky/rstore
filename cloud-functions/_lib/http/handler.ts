import { API_ERROR_CODES, type ApiFailure } from '../../../lib/contracts';
import { EdgeOneBlobStore } from '../adapters/edgeone-blob';
import { readConfig } from '../config';
import { AppError, toAppError } from '../domain/errors';
import type { FilesService } from '../services/files-service';
import { createFilesService } from '../services/files-service';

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

/** 每个请求按 env 组装一次服务（适配器内部只做一次 getStore） */
export function filesService(context: FunctionContext): FilesService {
  const config = readConfig(context.env);
  return createFilesService(new EdgeOneBlobStore(config), config);
}

/**
 * 统一 handler 外壳：请求 id、错误信封、日志。
 * 路由文件只需要关心「调用哪个用例、返回什么」。
 */
export function createHandler(
  run: (context: FunctionContext) => Promise<Response>,
): (context: FunctionContext) => Promise<Response> {
  return async (context) => {
    const id = requestId();
    try {
      const response = await run(context);
      response.headers.set('X-Request-Id', id);
      return response;
    } catch (error) {
      const appError = toAppError(error);
      if (appError.status >= 500) {
        console.error(`[files][${id}] ${appError.code}`, error);
      } else {
        console.warn(`[files][${id}] ${appError.code}: ${appError.message}`);
      }
      const response = fail(appError.code, appError.message, appError.status);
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

/** 中文文件名用 RFC 5987 编码，并强制附件下载 */
export function attachmentHeaders(name: string, type: string): Record<string, string> {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return {
    'Content-Type': type || 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'Cache-Control': 'private, max-age=0, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
  };
}
