"use client";

import { IconAlert, IconClose, IconFile, IconRefresh, IconSettings } from "@/components/icons";
import type { FileItem } from "@/lib/contracts";
import { cn } from "@/lib/utils/cn";
import { FileRow } from "./FileRow";

export function FileList({
  files,
  loading,
  error,
  deletingKey,
  onRefresh,
  onRetry,
  onDelete,
  onDismissError,
  onOpenSettings,
}: {
  files: FileItem[];
  loading: boolean;
  error: string | null;
  deletingKey: string | null;
  onRefresh: () => void;
  onRetry: () => void;
  onDelete: (key: string) => Promise<void>;
  onDismissError: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <section className="rise mt-8" style={{ animationDelay: "160ms" }}>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-5">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-lg text-ink">已上传文件</h2>
            <span className="rounded-full border border-line bg-paper px-2 py-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
              {loading ? "···" : files.length}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs text-ink-muted transition-colors hover:bg-paper hover:text-ink disabled:opacity-50"
            >
              <IconRefresh className={cn("size-3.5", loading && "animate-spin")} />
              刷新
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="打开设置"
              className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs text-ink-muted transition-colors hover:bg-paper hover:text-ink"
            >
              <IconSettings className="size-3.5" />
              设置
            </button>
          </div>
        </div>

        {error && files.length > 0 && (
          <div className="flex items-start gap-3 border-b border-line bg-accent-soft/70 px-6 py-4">
            <IconAlert className="mt-0.5 size-4 shrink-0 text-accent" />
            <p className="flex-1 text-sm leading-6 text-accent-deep">{error}</p>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="关闭提示"
              className="grid size-7 shrink-0 place-items-center rounded-full text-accent-deep/70 transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              <IconClose className="size-3.5" />
            </button>
          </div>
        )}

        {loading ? (
          <ul className="divide-y divide-line" aria-hidden>
            {[0, 1, 2].map((row) => (
              <li key={row} className="flex items-center gap-4 px-6 py-4">
                <span className="skeleton size-10 shrink-0 rounded-[12px]" />
                <div className="flex-1 space-y-2">
                  <span className="skeleton block h-3 w-2/5 rounded-full" />
                  <span className="skeleton block h-2.5 w-1/4 rounded-full" />
                </div>
                <span className="skeleton h-6 w-16 rounded-full" />
              </li>
            ))}
          </ul>
        ) : files.length === 0 ? (
          error ? (
            <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
              <span className="grid size-14 place-items-center rounded-full bg-accent-soft text-accent">
                <IconAlert className="size-6" />
              </span>
              <p className="font-display text-lg text-ink">文件列表加载失败</p>
              <p className="max-w-md text-sm leading-6 text-ink-soft">{error}</p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-2 inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm text-ink-soft transition-colors hover:border-line-strong hover:bg-paper hover:text-ink"
              >
                <IconRefresh className="size-4" />
                重试
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
              <span className="grid size-14 place-items-center rounded-full border border-dashed border-line-strong text-ink-muted">
                <IconFile className="size-6" />
              </span>
              <p className="font-display text-lg text-ink">还没有文件</p>
              <p className="max-w-sm text-sm leading-6 text-ink-muted">
                上传商品图片、设计素材或导出文件，它们会出现在这里。
              </p>
            </div>
          )
        ) : (
          <ul className="divide-y divide-line">
            {files.map((file) => (
              <FileRow
                key={file.key}
                file={file}
                deleting={deletingKey === file.key}
                onDelete={onDelete}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
