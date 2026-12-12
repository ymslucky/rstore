import type { UploadTicket } from "../api/files";
import { ApiError } from "../api/http";
import type { FileItem } from "../contracts";

/** 上传流程依赖，便于在测试中替换为假实现 */
export type UploadDeps = {
  presign(file: File): Promise<UploadTicket>;
  put(
    file: File,
    ticket: UploadTicket,
    onProgress: (percent: number) => void,
    signal?: AbortSignal,
  ): Promise<void>;
  complete(file: File, ticket: UploadTicket): Promise<FileItem>;
  proxy(file: File, signal?: AbortSignal): Promise<FileItem>;
};

/** 生效设置中与上传相关的部分 */
export type UploadPolicy = { maxProxyBytes: number };

/** 只有「传输层失败」才值得改用服务端中转；配额/参数类错误重试也没用 */
export function isTransportFailure(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.code.startsWith("UPLOAD_")) return true;
  return (
    error.code === "NETWORK_ERROR" ||
    error.code === "ENDPOINT_UNAVAILABLE" ||
    error.code === "HTTP_ERROR"
  );
}

/**
 * 上传一个文件：先走预签名直传，传输失败且文件不超过中转上限时自动回退。
 * 纯编排逻辑，不依赖 React / 浏览器全局对象，便于单测。
 */
export async function uploadFile(
  file: File,
  deps: UploadDeps,
  policy: UploadPolicy,
  onProgress: (percent: number) => void = () => {},
  signal?: AbortSignal,
): Promise<FileItem> {
  try {
    const ticket = await deps.presign(file);
    await deps.put(file, ticket, onProgress, signal);
    return await deps.complete(file, ticket);
  } catch (directError) {
    if (signal?.aborted) throw directError;
    const canFallback =
      isTransportFailure(directError) &&
      policy.maxProxyBytes > 0 &&
      file.size <= policy.maxProxyBytes;
    if (!canFallback) throw directError;
    console.warn("[RStore] 直传失败，改用服务端中转", directError);
    return deps.proxy(file, signal);
  }
}
