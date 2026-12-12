"use client";

import { IconTrash } from "@/components/icons";

/** 多选后的浮动操作栏 */
export function SelectionBar({
  count,
  bytes,
  busy,
  onZip,
  onDelete,
  onClear,
}: {
  count: number;
  bytes: string;
  busy: boolean;
  onZip: () => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  if (count === 0) return null;
  return (
    <div className="fixed inset-x-3 bottom-4 z-40 mx-auto flex max-w-xl flex-wrap items-center justify-between gap-2 rounded-full border border-line bg-surface/95 px-4 py-2 shadow-lift backdrop-blur-sm sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2">
      <p className="text-sm text-ink">
        已选 <span className="font-mono tabular-nums">{count}</span> 项 ·{" "}
        <span className="text-ink-muted">{bytes}</span>
      </p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onZip}
          disabled={busy}
          className="rounded-full border border-line px-3 py-1.5 text-xs text-ink-soft hover:bg-paper hover:text-ink disabled:opacity-50"
        >
          {busy ? "打包中…" : "打包下载"}
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-deep"
        >
          <IconTrash className="size-3.5" />
          删除
        </button>
        <button
          type="button"
          onClick={onClear}
          className="rounded-full px-3 py-1.5 text-xs text-ink-muted hover:bg-paper hover:text-ink"
        >
          取消
        </button>
      </div>
    </div>
  );
}
