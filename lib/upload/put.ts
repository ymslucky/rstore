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
      console.warn("[RStore] 直传失败", xhr.status);
      reject(new ApiError("UPLOAD_FAILED", "上传没有成功，请重试。", xhr.status));
    });

    xhr.addEventListener("error", () => {
      cleanup();
      reject(new ApiError("UPLOAD_NETWORK", "上传中断，请检查网络后重试。", 0));
    });

    xhr.addEventListener("abort", () => {
      cleanup();
      reject(new ApiError("UPLOAD_ABORTED", "上传已取消。", 0));
    });

    xhr.send(file);
  });
}
