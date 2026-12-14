import { ApiError } from "../api/http";

/**
 * 直传 Blob：用 XHR 拿到上传进度，支持取消。
 * 失败时抛出可读的 ApiError，交由 uploader 决定是否回退到服务端中转。
 */
export function putToPresignedUrl(options: {
  url: string;
  file: File;
  contentType: string;
  onProgress: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const { url, file, contentType, onProgress, signal } = options;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError("UPLOAD_ABORTED", "上传已取消。", 0));
      return;
    }

    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const cleanup = () => signal?.removeEventListener("abort", onAbort);

    xhr.open("PUT", url, true);
    xhr.setRequestHeader("Content-Type", contentType);

    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    });

    xhr.addEventListener("load", () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
        return;
      }
      const detail = storageErrorDetail(xhr.responseText);
      console.warn("[RStore] 直传失败", xhr.status, detail ?? "");
      reject(
        new ApiError(
          "UPLOAD_FAILED",
          detail
            ? `存储拒绝上传（${xhr.status}）：${detail}`
            : `上传没有成功（${xhr.status}），请检查存储 CORS 规则、Endpoint/Region 与密钥权限。`,
          xhr.status,
        ),
      );
    });

    xhr.addEventListener("error", () => {
      cleanup();
      reject(
        new ApiError(
          "UPLOAD_NETWORK",
          "上传被浏览器拦截或网络中断：请确认存储 CORS 允许本站 Origin 的 PUT 请求，并检查上传链接是否过期。",
          0,
        ),
      );
    });

    xhr.addEventListener("abort", () => {
      cleanup();
      reject(new ApiError("UPLOAD_ABORTED", "上传已取消。", 0));
    });

    xhr.send(file);
  });
}

/** 从 S3 兼容存储的错误响应里提取 Code/Message，便于定位 403 */
function storageErrorDetail(body: string): string | undefined {
  if (!body) return undefined;
  const code = /<Code>([^<]*)<\/Code>/.exec(body)?.[1];
  const message = /<Message>([^<]*)<\/Message>/.exec(body)?.[1];
  if (!code && !message) return body.slice(0, 160);
  return [code, message].filter(Boolean).join(" / ");
}