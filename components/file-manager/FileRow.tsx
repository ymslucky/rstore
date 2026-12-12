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

export function FileRow({
  file,
  selected,
  deleting,
  onToggle,
  onPreview,
  onDelete,
}: {
  file: FileItem;
  selected: boolean;
  deleting: boolean;
  onToggle: (key: string) => void;
  onPreview: (key: string) => void;
  onDelete: (key: string) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const kind = kindOf(file.name, file.type);
  const KindIcon = KIND_ICON[kind];

  return (
    <li
      className={cn(
        "group flex items-center gap-3 px-4 py-4 transition-colors duration-200 hover:bg-paper/70 sm:px-6",
        deleting && "opacity-40",
        selected && "bg-accent-soft/40",
      )}
    >
      <input
        type="checkbox"
        checked={selected}
        onChange={() => onToggle(file.key)}
        aria-label={`选择 ${file.name}`}
        className="size-4 shrink-0 accent-accent"
      />
      <button
        type="button"
        onClick={() => onPreview(file.key)}
        className={cn("grid size-10 shrink-0 place-items-center rounded-[12px]", KIND_TINT[kind])}
        aria-label={`预览 ${file.name}`}
      >
        <KindIcon className="size-[18px]" />
      </button>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onPreview(file.key)}
          className="block max-w-full truncate text-left text-sm font-medium text-ink hover:underline"
          title={file.name}
        >
          {file.name}
        </button>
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
              className="grid size-8 place-items-center rounded-full text-ink-muted transition-colors hover:bg-paper hover:text-ink"
            >
              <IconDownload className="size-4" />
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
