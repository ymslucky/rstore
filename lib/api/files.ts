import type { FileItem, ListFilesResponse } from "../contracts";
import { ApiError, postJson, request } from "./http";

export type UploadTicket = {
  key: string;
  url: string;
  expiresAt: number;
  contentType: string;
  name: string;
  size: number;
};

export function listFiles(): Promise<ListFilesResponse> {
  return request<ListFilesResponse>("/api/files", { cache: "no-store" });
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

/** 兜底上传：文件字节经 Cloud Function 中转写入存储（用于直传被网络/跨域拦截时） */
export async function uploadFileViaServer(file: File): Promise<{ file: FileItem }> {
  const query = new URLSearchParams({
    name: file.name,
    type: file.type || "application/octet-stream",
    size: String(file.size),
  });

  let response: Response;
  try {
    response = await fetch(`/api/files/upload?${query.toString()}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    });
  } catch {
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

export function downloadHref(key: string): string {
  return `/api/files/download?key=${encodeURIComponent(key)}`;
}
