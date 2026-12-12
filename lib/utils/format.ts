export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 100 || unit === 0 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

export function formatTime(timestamp: number): string {
  if (!timestamp) return "未知时间";
  const date = new Date(timestamp);
  const now = Date.now();
  const diff = now - timestamp;

  if (diff >= 0 && diff < 60_000) return "刚刚";
  if (diff >= 0 && diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff >= 0 && diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;

  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export type FileKind = "image" | "code" | "archive" | "doc" | "file";

export function kindOf(name: string, type: string): FileKind {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  if (type.startsWith("image/")) return "image";
  if (
    [
      "png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "heic", "bmp",
    ].includes(extension)
  ) {
    return "image";
  }
  if (
    ["zip", "rar", "7z", "tar", "gz", "bz2", "xz"].includes(extension)
  ) {
    return "archive";
  }
  if (
    [
      "ts", "tsx", "js", "jsx", "json", "css", "scss", "html", "md", "yml",
      "yaml", "sh", "py", "go", "rs", "sql", "toml",
    ].includes(extension)
  ) {
    return "code";
  }
  if (
    ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv"].includes(extension)
  ) {
    return "doc";
  }
  return "file";
}

/** 取扩展名（含点、小写）；无扩展名返回空串 */
export function extensionOf(name: string): string {
  const match = /\.[a-zA-Z0-9]{1,12}$/.exec(name);
  return match ? match[0].toLowerCase() : "";
}