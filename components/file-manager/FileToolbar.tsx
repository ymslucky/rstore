"use client";

import type { SortKey } from "@/lib/contracts";
import type { KindFilter } from "@/lib/utils/file-view";
import { cn } from "@/lib/utils/cn";
import type { ViewMode } from "./useFileLibrary";

const KIND_LABELS: { value: KindFilter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "image", label: "图片" },
  { value: "doc", label: "文档" },
  { value: "other", label: "其他" },
];

export function FileToolbar({
  search,
  sort,
  kind,
  view,
  summary,
  selectionCount,
  selectableCount,
  onSearch,
  onSort,
  onKind,
  onView,
  onSelectAll,
}: {
  search: string;
  sort: SortKey;
  kind: KindFilter;
  view: ViewMode;
  summary: { count: number; bytes: string };
  selectionCount: number;
  selectableCount: number;
  onSearch: (value: string) => void;
  onSort: (value: SortKey) => void;
  onKind: (value: KindFilter) => void;
  onView: (value: ViewMode) => void;
  onSelectAll: (checked: boolean) => void;
}) {
  const allSelected = selectableCount > 0 && selectionCount === selectableCount;
  return (
    <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder="搜索文件名"
          aria-label="搜索文件名"
          className="min-w-40 flex-1 rounded-full border border-line bg-paper px-3.5 py-2 text-sm text-ink outline-none transition-colors placeholder:text-ink-muted focus:border-accent focus:bg-surface"
        />
        <select
          value={sort}
          onChange={(event) => onSort(event.target.value as SortKey)}
          aria-label="排序方式"
          className="rounded-full border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-accent"
        >
          <option value="recent">最新上传</option>
          <option value="oldest">最早上传</option>
          <option value="name">名称 A→Z</option>
          <option value="size">大小大到小</option>
        </select>
        <div className="flex rounded-full border border-line bg-paper p-0.5">
          {(["list", "grid"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onView(mode)}
              aria-pressed={view === mode}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs transition-colors",
                view === mode ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink",
              )}
            >
              {mode === "list" ? "列表" : "网格"}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={(event) => onSelectAll(event.target.checked)}
              disabled={selectableCount === 0}
              className="size-3.5 accent-accent"
            />
            全选
          </label>
          <div className="flex flex-wrap gap-1.5">
            {KIND_LABELS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => onKind(item.value)}
                aria-pressed={kind === item.value}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs transition-colors",
                  kind === item.value
                    ? "border-accent bg-accent-soft text-accent-deep"
                    : "border-line text-ink-muted hover:border-line-strong hover:text-ink",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <p className="font-mono text-[11px] tabular-nums text-ink-muted">
          {summary.count} 个 · {summary.bytes}
          {selectionCount > 0 ? ` · 已选 ${selectionCount}` : ""}
        </p>
      </div>
    </div>
  );
}
