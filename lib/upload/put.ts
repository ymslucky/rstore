import { ApiError } from "../api/http";

/**
 * 直传 Blob：用 XHR 拿到上传进度。
 * 失败时抛出可读的 ApiError，交由 uploader 决定是否回退到服务端中转。
 */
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
