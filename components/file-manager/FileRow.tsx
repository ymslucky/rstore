"use client";

import { useState } from "react";

import {
  IconArchive,
  IconCode,
  IconDoc,
  IconDownload,
  IconFile,
  IconImage,
  IconTrash,
} from "@/components/icons";
import { downloadHref } from "@/lib/api/files";
import type { FileItem } from "@/lib/contracts";
import { cn } from "@/lib/utils/cn";
import { formatBytes, formatTime, kindOf, type FileKind } from "@/lib/utils/format";

const KIND_ICON: Record<FileKind, typeof IconFile> = {
  image: IconImage,
  code: IconCode,
  archive: IconArchive,
  doc: IconDoc,
  file: IconFile,
};

const KIND_TINT: Record<FileKind, string> = {
  image: "bg-jade-soft text-jade",
  code: "bg-paper-deep text-ink-soft",
  archive: "bg-accent-soft text-accent",
  doc: "bg-paper-deep text-ink-soft",
  file: "bg-paper-deep text-ink-muted",
};

/** 单个文件行：图标、名称/大小/时间、下载与删除（二次确认在行内完成） */
export function FileRow({
  file,
  deleting,
  onDelete,
}: {
  file: FileItem;
  deleting: boolean;
  onDelete: (key: string) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const kind = kindOf(file.name, file.type);
  const KindIcon = KIND_ICON[kind];

  return (
    <li
      className={cn(
        "group flex items-center gap-4 px-5 py-4 transition-colors duration-200 hover:bg-paper/70 sm:px-6",
        deleting && "opacity-40",
      )}
    >
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-[12px]", KIND_TINT[kind])}>
        <KindIcon className="size-[18px]" />
      </span>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink" title={file.name}>
          {file.name}
        </p>
        <p className="mt-0.5 flex items-center gap-2 font-mono text-[11px] tabular-nums text-ink-muted">
          <span>{formatBytes(file.size)}</span>
          <span className="text-line-strong">·</span>
          <span>{formatTime(file.uploadedAt)}</span>
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {confirming ? (
          <>
            <button
              type="button"
              onClick={() => {
                void onDelete(file.key).finally(() => setConfirming(false));
              }}
              disabled={deleting}
              className="rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-deep disabled:opacity-60"
            >
              {deleting ? "删除中" : "确认删除"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="rounded-full px-3 py-1.5 text-xs text-ink-muted transition-colors hover:bg-paper-deep hover:text-ink"
            >
              取消
            </button>
          </>
        ) : (
          <>
            <a
              href={downloadHref(file.key)}
              download={file.name}
              aria-label={`下载 ${file.name}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1.5 text-xs text-ink-soft transition-colors hover:border-line-strong hover:bg-paper hover:text-ink sm:px-3"
            >
              <IconDownload className="size-3.5" />
              <span className="hidden sm:inline">下载</span>
            </a>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              aria-label={`删除 ${file.name}`}
              className="grid size-8 place-items-center rounded-full text-ink-muted transition-colors hover:bg-accent-soft hover:text-accent-deep"
            >
              <IconTrash className="size-4" />
            </button>
          </>
        )}
      </div>
    </li>
  );
}
