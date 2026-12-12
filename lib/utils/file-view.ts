import type { FileItem, SortKey } from "../contracts";
import { extensionOf } from "./format";

export type KindFilter = "all" | "image" | "doc" | "other";

export function kindFilterOf(file: FileItem): Exclude<KindFilter, "all"> {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("text/") || file.type === "application/pdf") return "doc";
  const extension = extensionOf(file.name).replace(".", "");
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"].includes(extension)) return "image";
  if (
    ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "csv"].includes(extension)
  ) {
    return "doc";
  }
  return "other";
}

export function filterFiles(
  files: FileItem[],
  options: { search: string; kind: KindFilter },
): FileItem[] {
  const keyword = options.search.trim().toLowerCase();
  return files.filter((file) => {
    if (options.kind !== "all" && kindFilterOf(file) !== options.kind) return false;
    if (!keyword) return true;
    return file.name.toLowerCase().includes(keyword);
  });
}

export function sortFiles(files: FileItem[], sort: SortKey): FileItem[] {
  const sorted = [...files];
  switch (sort) {
    case "oldest":
      return sorted.sort((left, right) => left.uploadedAt - right.uploadedAt);
    case "name":
      return sorted.sort((left, right) => left.name.localeCompare(right.name, "zh-CN"));
    case "size":
      return sorted.sort((left, right) => right.size - left.size);
    case "recent":
    default:
      return sorted.sort((left, right) => right.uploadedAt - left.uploadedAt);
  }
}

export function summarizeFiles(files: FileItem[]): { count: number; bytes: number } {
  return files.reduce(
    (summary, file) => ({
      count: summary.count + 1,
      bytes: summary.bytes + Math.max(0, file.size),
    }),
    { count: 0, bytes: 0 },
  );
}
