import { readToken, clearSession } from "../auth/token";
import type { ApiFailure } from "../contracts";

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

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

export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  const headers = new Headers(init?.headers);
  const token = readToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  try {
    response = await fetch(url, { ...init, headers });
  } catch {
    throw new ApiError("NETWORK_ERROR", "网络连接失败，请检查网络后重试。", 0);
  }

  if (!response.ok) {
    if (response.status === 401 && typeof window !== "undefined") {
      clearSession();
      window.dispatchEvent(new Event("rstore:unauthorized"));
    }
    throw await toApiError(response);
  }
  return (await response.json()) as T;
}

export function postJson<T>(url: string, payload: unknown): Promise<T> {
  return request<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
