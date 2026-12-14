import type { FileItem, ListFilesResponse, PreviewResponse } from "../contracts";
import { readToken } from "../auth/token";
import { ApiError, postJson, request } from "./http";

export type UploadTicket = {
  key: string;
  url: string;
  expiresAt: number;
  contentType: string;
  name: string;
  size: number;
};

export function listFiles(options: { cursor?: string; limit?: number } = {}): Promise<ListFilesResponse> {
  const query = new URLSearchParams();
  if (options.cursor) query.set("cursor", options.cursor);
  if (options.limit) query.set("limit", String(options.limit));
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return request<ListFilesResponse>(`/api/files${suffix}`, { cache: "no-store" });
}

export function requestUpload(file: {
  name: string;
  size: number;
  type: string;
}): Promise<UploadTicket> {
  return postJson<UploadTicket>("/api/files/upload-url", file);
}

export function completeUpload(payload: {
  key: string;
  name: string;
  size: number;
  type: string;
}): Promise<{ file: FileItem }> {
  return postJson<{ file: FileItem }>("/api/files/complete", payload);
}

export function renameFile(key: string, name: string): Promise<{ file: FileItem }> {
  return request<{ file: FileItem }>("/api/files", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, name }),
  });
}

export function batchDeleteFiles(keys: string[]): Promise<{ deleted: string[]; failed: unknown[] }> {
  return postJson<{ deleted: string[]; failed: unknown[] }>("/api/files/batch-delete", { keys });
}

export function previewText(key: string): Promise<PreviewResponse> {
  return request<PreviewResponse>(`/api/files/preview?key=${encodeURIComponent(key)}`, {
    cache: "no-store",
  });
}

/** 兜底上传：文件字节经 Cloud Function 中转写入存储（用于直传被网络/跨域拦截时） */
export async function uploadFileViaServer(
  file: File,
  signal?: AbortSignal,
): Promise<{ file: FileItem }> {
  const query = new URLSearchParams({
    name: file.name,
    type: file.type || "application/octet-stream",
    size: String(file.size),
  });

  let response: Response;
  try {
    response = await fetch(`/api/files/upload?${query.toString()}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        ...(readToken() ? { Authorization: `Bearer ${readToken()}` } : {}),
      },
      body: file,
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("UPLOAD_ABORTED", "上传已取消。", 0);
    }
    throw new ApiError("NETWORK_ERROR", "网络连接失败，请检查网络后重试。", 0);
  }

  if (!response.ok) {
    throw new ApiError("UPLOAD_FAILED", "上传没有成功，请重试。", response.status);
  }
  return (await response.json()) as { file: FileItem };
}

export function removeFile(key: string): Promise<{ ok: boolean; key: string }> {
  return request<{ ok: boolean; key: string }>(
    `/api/files?key=${encodeURIComponent(key)}`,
    { method: "DELETE" },
  );
}

export function downloadHref(file: FileItem, options: { inline?: boolean } = {}): string {
  const base = file.downloadUrl ?? `/api/files/download?key=${encodeURIComponent(file.key)}`;
  return options.inline ? `${base}&disposition=inline` : base;
}

/** 生成只读分享链接（服务端签名，带有效期） */
export function createShareLink(key: string, days = 7): Promise<{ url: string; expiresInDays: number }> {
  return postJson<{ url: string; expiresInDays: number }>("/api/share", { key, days });
}