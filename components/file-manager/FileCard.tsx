"use client";

import {
  IconArchive,
  IconCode,
  IconDoc,
  IconFile,
  IconImage,
} from "@/components/icons";
import { downloadHref } from "@/lib/api/files";
import type { FileItem } from "@/lib/contracts";
import { cn } from "@/lib/utils/cn";
import { formatBytes, kindOf, type FileKind } from "@/lib/utils/format";

const KIND_ICON: Record<FileKind, typeof IconFile> = {
  image: IconImage,
  code: IconCode,
  archive: IconArchive,
  doc: IconDoc,
  file: IconFile,
};

/** 网格卡片：图片直接展示缩略图，其他类型显示图标；点击打开预览 */
export function FileCard({
  file,
  selected,
  onToggle,
  onPreview,
}: {
  file: FileItem;
  selected: boolean;
  onToggle: (key: string) => void;
  onPreview: (key: string) => void;
}) {
  const kind = kindOf(file.name, file.type);
  const KindIcon = KIND_ICON[kind];
  const isImage = kind === "image";

  return (
    <li
      className={cn(
        "group relative overflow-hidden rounded-[14px] border border-line bg-surface transition-colors",
        selected ? "border-accent ring-1 ring-accent/40" : "hover:border-line-strong",
      )}
    >
      <input
        type="checkbox"
        checked={selected}
        onChange={() => onToggle(file.key)}
        aria-label={`选择 ${file.name}`}
        className="absolute left-3 top-3 z-10 size-4 accent-accent"
      />
      <button type="button" onClick={() => onPreview(file.key)} className="block w-full text-left">
        <span className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-paper">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={downloadHref(file.key, { inline: true })}
              alt={file.name}
              loading="lazy"
              className="size-full object-cover"
            />
          ) : (
            <KindIcon className="size-8 text-ink-muted" />
          )}
        </span>
        <span className="block px-3 py-2">
          <span className="block truncate text-sm text-ink" title={file.name}>
            {file.name}
          </span>
          <span className="mt-0.5 block font-mono text-[11px] tabular-nums text-ink-muted">
            {formatBytes(file.size)}
          </span>
        </span>
      </button>
    </li>
  );
}
