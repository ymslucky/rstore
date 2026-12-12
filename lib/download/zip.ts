import { zipSync } from "fflate";

import type { FileItem } from "../contracts";
import { ZIP_MAX_BYTES } from "../contracts";
import { downloadHref } from "../api/files";

export type ZipEntry = { name: string; data: Uint8Array };

/** 纯函数：由文件内容构建 ZIP（便于单测；实际下载见 downloadAsZip） */
export function buildZip(entries: ZipEntry[]): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const used = new Set<string>();

  for (const entry of entries) {
    let name = entry.name || "file";
    let index = 1;
    while (used.has(name)) {
      const dot = name.lastIndexOf(".");
      const base = dot > 0 ? name.slice(0, dot) : name;
      const extension = dot > 0 ? name.slice(dot) : "";
      name = `${base} (${index})${extension}`;
      index += 1;
    }
    used.add(name);
    files[name] = entry.data;
  }

  return zipSync(files, { level: 0 });
}

export function selectedTotalBytes(files: FileItem[]): number {
  return files.reduce((total, file) => total + Math.max(0, file.size), 0);
}

export function formatZipName(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `rstore-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}.zip`;
}

/**
 * 批量打包下载：逐个拉取文件内容后在浏览器端生成 ZIP。
 * 受 ZIP_MAX_BYTES 约束，避免一次性占用过多内存。
 */
export async function downloadAsZip(
  files: FileItem[],
  onProgress: (done: number, total: number) => void = () => {},
): Promise<void> {
  if (files.length === 0) return;
  if (selectedTotalBytes(files) > ZIP_MAX_BYTES) {
    throw new Error("所选文件总大小超过打包上限，请分批下载。");
  }

  const entries: ZipEntry[] = [];
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const response = await fetch(downloadHref(file.key, { inline: true }));
    if (!response.ok) throw new Error(`「${file.name}」下载失败，请重试。`);
    entries.push({ name: file.name, data: new Uint8Array(await response.arrayBuffer()) });
    onProgress(index + 1, files.length);
  }

  const archive = buildZip(entries);
  const buffer = archive.buffer.slice(
    archive.byteOffset,
    archive.byteOffset + archive.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([buffer], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = formatZipName();
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
