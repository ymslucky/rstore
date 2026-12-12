import {
  type ApiFailure,
  type AppSettings,
  type FileItem,
  type ListFilesResponse,
  type SettingsResponse,
} from "./contracts";

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

export function messageOf(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "出了点问题，请稍后重试。";
}

async function toApiError(response: Response): Promise<ApiError> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const body = (await response.json()) as Partial<ApiFailure>;
      if (body?.error?.message) {
        return new ApiError(body.error.code ?? "UNKNOWN", body.error.message, response.status);
      }
    } catch {
      // fall through
    }
  }

  if (response.status === 404) {
    if (process.env.NODE_ENV !== "production") {
      console.info(
        "[RStore] 文件接口未就绪：本地请用 edgeone makers dev 启动全栈环境，或先部署到 EdgeOne。",
      );
    }
    return new ApiError("ENDPOINT_UNAVAILABLE", "服务暂时不可用，请稍后重试。", 404);
  }

  console.warn("[RStore] 请求未成功", response.status, response.url);
  return new ApiError("HTTP_ERROR", "请求没有成功，请稍后重试。", response.status);
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError("NETWORK_ERROR", "网络连接失败，请检查网络后重试。", 0);
  }

  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as T;
}

function postJson<T>(url: string, payload: unknown): Promise<T> {
  return request<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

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

export function getSettings(): Promise<SettingsResponse> {
  return request<SettingsResponse>("/api/settings", { cache: "no-store" });
}

export function updateSettings(settings: AppSettings): Promise<SettingsResponse> {
  return request<SettingsResponse>("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
}

export function requestUpload(file: { name: string; size: number; type: string }) {
  return postJson<UploadTicket>("/api/files/upload-url", file);
}

/** 直传失败时是否值得改走服务端中转（配额/超限/参数类错误重试也没用） */
export function shouldTryServerFallback(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.code.startsWith("UPLOAD_")) return true;
  return (
    error.code === "NETWORK_ERROR" ||
    error.code === "ENDPOINT_UNAVAILABLE" ||
    error.code === "HTTP_ERROR"
  );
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

  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as { file: FileItem };
}

export function completeUpload(payload: {
  key: string;
  name: string;
  size: number;
  type: string;
}) {
  return postJson<{ file: FileItem }>("/api/files/complete", payload);
}

export function removeFile(key: string) {
  return request<{ ok: boolean }>(`/api/files?key=${encodeURIComponent(key)}`, {
    method: "DELETE",
  });
}

export function downloadHref(key: string): string {
  return `/api/files/download?key=${encodeURIComponent(key)}`;
}

/** 直传 Blob：用 XHR 拿到上传进度，失败时抛出可读错误 */
export function putToPresignedUrl(options: {
  url: string;
  file: File;
  contentType: string;
  onProgress: (percent: number) => void;
}): Promise<void> {
  const { url, file, contentType, onProgress } = options;

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    xhr.setRequestHeader("Content-Type", contentType);

    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    });

    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
        return;
      }
      console.warn("[RStore] 直传失败", xhr.status);
      reject(new ApiError("UPLOAD_FAILED", "上传没有成功，请重试。", xhr.status));
    });

    xhr.addEventListener("error", () => {
      reject(new ApiError("UPLOAD_NETWORK", "上传中断，请检查网络后重试。", 0));
    });

    xhr.addEventListener("abort", () => {
      reject(new ApiError("UPLOAD_ABORTED", "上传已取消。", 0));
    });

    xhr.send(file);
  });
}
