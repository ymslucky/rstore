/* eslint-disable react-hooks/refs, react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  IconAlert,
  IconArchive,
  IconCheck,
  IconClose,
  IconCode,
  IconDoc,
  IconDownload,
  IconFile,
  IconImage,
  IconRefresh,
  IconSettings,
  IconTrash,
  IconUpload,
} from "@/components/icons";
import { downloadHref, previewText } from "@/lib/api/files";
import { messageOf } from "@/lib/api/http";
import { SETTINGS_BOUNDS, type FileItem, type SortKey } from "@/lib/contracts";
import { cn } from "@/lib/utils/cn";
import { formatBytes, formatTime, kindOf, type FileKind } from "@/lib/utils/format";
import { useWorkbench } from "./useWorkbench";

const KIND_ICON: Record<FileKind, typeof IconFile> = {
  image: IconImage,
  code: IconCode,
  archive: IconArchive,
  doc: IconDoc,
  file: IconFile,
};

const SORT_LABEL: Record<SortKey, string> = {
  recent: "最新上传",
  oldest: "最早上传",
  name: "名称",
  size: "大小",
};

export function Workbench() {
  const workbench = useWorkbench();
  const { library } = workbench;
  const [textPreview, setTextPreview] = useState<{ content: string; truncated: boolean } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const active = workbench.activeFile;
  const isText = active ? kindOf(active.name, active.type) !== "image" && active.type !== "application/pdf" : false;

  useEffect(() => {
    setTextPreview(null);
    setPreviewError(null);
    setRenaming(false);
    if (!active || !isText) return;
    let alive = true;
    previewText(active.key)
      .then((result) => alive && setTextPreview({ content: result.text, truncated: result.truncated }))
      .catch((error: unknown) => alive && setPreviewError(messageOf(error)));
    return () => {
      alive = false;
    };
  }, [active, isText]);

  const upload = useCallback(
    (files: FileList | null) => {
      void library.startUpload(files);
    },
    [library],
  );

  const onToggleRow = (event: React.MouseEvent, key: string, index: number) => {
    workbench.toggleSelect(key, {
      additive: event.metaKey || event.ctrlKey,
      range: event.shiftKey,
    });
    void index;
  };

  const stats = workbench.visible.reduce(
    (summary, file) => ({ count: summary.count + 1, bytes: summary.bytes + file.size }),
    { count: 0, bytes: 0 },
  );

  return (
    <div className="flex h-dvh overflow-hidden text-sm">
      {/* 侧栏 */}
      <aside className="hidden w-[224px] shrink-0 flex-col border-r border-line bg-surface md:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <span className="grid size-8 place-items-center rounded-[9px] bg-ink font-mono text-sm font-semibold text-surface">
            R
          </span>
          <div>
            <p className="font-semibold tracking-tight text-ink">RStore</p>
            <p className="text-[11px] text-ink-muted">文件工作台</p>
          </div>
        </div>
        <nav className="px-3">
          <p className="px-2 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">类型</p>
          {(
            [
              ["all", "全部文件"],
              ["image", "图片"],
              ["doc", "文档"],
              ["other", "其他"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => workbench.setKind(value)}
              aria-pressed={workbench.kind === value}
              className={cn(
                "mb-0.5 flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left transition-colors",
                workbench.kind === value
                  ? "bg-brand-soft font-medium text-brand-deep"
                  : "text-ink-soft hover:bg-raise",
              )}
            >
              <span>{label}</span>
              <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                {value === "all"
                  ? library.files.length
                  : library.files.filter((file) => kindOf(file.name, file.type) === (value === "other" ? "file" : value)).length}
              </span>
            </button>
          ))}
        </nav>
        <div className="mt-auto space-y-2 border-t border-line px-3 py-4">
          <button
            type="button"
            onClick={workbench.openSettings}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-ink-soft transition-colors hover:bg-raise"
          >
            <IconSettings className="size-4" />
            设置
          </button>
          <button
            type="button"
            onClick={() => {
              void fetch("/api/auth/logout", { method: "POST" }).finally(() => window.location.reload());
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs text-ink-muted transition-colors hover:bg-raise hover:text-ink"
          >
            退出登录
          </button>
          <p className="px-2 font-mono text-[11px] tabular-nums text-ink-muted">
            {library.files.length} 个文件 · {formatBytes(library.files.reduce((total, file) => total + file.size, 0))}
          </p>
        </div>
      </aside>

      {/* 主区域 */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-3">
          <div className="relative min-w-48 flex-1">
            <input
              ref={workbench.searchRef}
              type="search"
              value={workbench.search}
              onChange={(event) => workbench.setSearch(event.target.value)}
              placeholder="搜索文件名 · ⌘K"
              aria-label="搜索文件名"
              className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none transition-colors placeholder:text-ink-muted focus:border-brand focus:bg-surface"
            />
          </div>
          {workbench.selected.size > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-1 font-mono text-xs tabular-nums text-ink-muted">
                已选 {workbench.selected.size}
              </span>
              <button
                type="button"
                onClick={() => void workbench.zipSelected()}
                disabled={workbench.busy}
                className="rounded-md border border-line px-2.5 py-1.5 text-xs text-ink-soft hover:bg-raise disabled:opacity-50"
              >
                打包下载
              </button>
              <button
                type="button"
                onClick={() => workbench.setConfirming(true)}
                className="rounded-md bg-danger px-2.5 py-1.5 text-xs font-medium text-white hover:opacity-90"
              >
                删除
              </button>
              <button
                type="button"
                onClick={workbench.clearSelection}
                className="rounded-md px-2 py-1.5 text-xs text-ink-muted hover:bg-raise"
              >
                取消
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <select
                value={workbench.sort}
                onChange={(event) => workbench.setSort(event.target.value as SortKey)}
                aria-label="排序方式"
                className="rounded-md border border-line bg-canvas px-2 py-2 text-xs text-ink-soft outline-none focus:border-brand"
              >
                {Object.entries(SORT_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <div className="flex rounded-md border border-line bg-canvas p-0.5">
                {(["list", "grid"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => workbench.setView(mode)}
                    aria-pressed={workbench.view === mode}
                    className={cn(
                      "rounded px-2.5 py-1 text-xs",
                      workbench.view === mode ? "bg-surface text-ink shadow-sm" : "text-ink-muted",
                    )}
                  >
                    {mode === "list" ? "列表" : "网格"}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3 py-2 text-xs font-medium text-white hover:bg-brand-deep"
              >
                <IconUpload className="size-3.5" />
                上传
              </button>
              <input
                ref={fileInput}
                type="file"
                multiple
                className="sr-only"
                onChange={(event) => {
                  upload(event.target.files);
                  event.target.value = "";
                }}
              />
            </div>
          )}
        </header>

        <div className="flex min-h-0 flex-1">
          {/* 文件区 */}
          <main
            className="min-w-0 flex-1 overflow-auto"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (event.dataTransfer.files.length) upload(event.dataTransfer.files);
            }}
          >
            {library.error && library.files.length > 0 && (
              <div className="flex items-start gap-2 border-b border-line bg-danger-soft px-4 py-2.5 text-xs text-danger">
                <IconAlert className="mt-0.5 size-3.5 shrink-0" />
                <span className="flex-1">{library.error}</span>
                <button type="button" onClick={library.clearError} aria-label="关闭提示">
                  <IconClose className="size-3.5" />
                </button>
              </div>
            )}

            {library.loading ? (
              <div className="space-y-1 p-4">
                {[0, 1, 2, 3].map((row) => (
                  <div key={row} className="flex items-center gap-3 rounded-md bg-surface p-3">
                    <span className="skeleton size-8 rounded" />
                    <span className="skeleton h-3 flex-1 rounded" />
                    <span className="skeleton h-3 w-16 rounded" />
                  </div>
                ))}
              </div>
            ) : workbench.visible.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
                <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand">
                  <IconFile className="size-6" />
                </span>
                <p className="font-medium text-ink">
                  {library.error ? "无法加载文件" : workbench.search || workbench.kind !== "all" ? "没有匹配的文件" : "还没有文件"}
                </p>
                <p className="max-w-xs text-xs leading-5 text-ink-muted">
                  {library.error
                    ? library.error
                    : workbench.search || workbench.kind !== "all"
                      ? "调整搜索或类型筛选后再试。"
                      : "把文件拖到这里，或点击右上角「上传」。"}
                </p>
                {library.error && (
                  <button
                    type="button"
                    onClick={() => void library.retry()}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-xs text-ink-soft hover:bg-raise"
                  >
                    <IconRefresh className="size-3.5" />
                    重试
                  </button>
                )}
              </div>
            ) : workbench.view === "grid" ? (
              <ul className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {workbench.visible.map((file, index) => {
                  const KindIcon = KIND_ICON[kindOf(file.name, file.type)];
                  const selected = workbench.selected.has(file.key);
                  return (
                    <li
                      key={file.key}
                      className={cn(
                        "relative overflow-hidden rounded-panel border bg-surface",
                        selected ? "border-brand ring-1 ring-brand/30" : "border-line hover:border-line-strong",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={(event) => onToggleRow(event as unknown as React.MouseEvent, file.key, index)}
                        aria-label={`选择 ${file.name}`}
                        className="absolute left-2.5 top-2.5 z-10 size-3.5"
                      />
                      <button
                        type="button"
                        onClick={() => workbench.activate(file)}
                        onDoubleClick={() => workbench.setInspector({ kind: "file", key: file.key })}
                        className="block w-full text-left"
                      >
                        <span className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-raise">
                          {kindOf(file.name, file.type) === "image" ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={downloadHref(file.key, { inline: true })}
                              alt={file.name}
                              loading="lazy"
                              className="size-full object-cover"
                            />
                          ) : (
                            <KindIcon className="size-7 text-ink-muted" />
                          )}
                        </span>
                        <span className="block px-2.5 py-2">
                          <span className="block truncate text-xs text-ink" title={file.name}>
                            {file.name}
                          </span>
                          <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                            {formatBytes(file.size)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 z-10 bg-raise">
                  <tr className="border-b border-line text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    <th className="w-10 px-4 py-2">
                      <input
                        type="checkbox"
                        checked={workbench.visible.length > 0 && workbench.selected.size === workbench.visible.length}
                        onChange={(event) =>
                          event.target.checked ? workbench.selectAll() : workbench.clearSelection()
                        }
                        aria-label="全选"
                        className="size-3.5"
                      />
                    </th>
                    <th className="px-2 py-2">
                      <button type="button" onClick={() => workbench.setSort("name")} className="hover:text-ink">
                        名称
                      </button>
                    </th>
                    <th className="w-24 px-2 py-2 text-right">
                      <button type="button" onClick={() => workbench.setSort("size")} className="hover:text-ink">
                        大小
                      </button>
                    </th>
                    <th className="w-36 px-2 py-2">
                      <button type="button" onClick={() => workbench.setSort("recent")} className="hover:text-ink">
                        上传时间
                      </button>
                    </th>
                    <th className="w-24 px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {workbench.visible.map((file, index) => {
                    const KindIcon = KIND_ICON[kindOf(file.name, file.type)];
                    const selected = workbench.selected.has(file.key);
                    const activeRow = active?.key === file.key;
                    return (
                      <tr
                        key={file.key}
                        onClick={() => workbench.activate(file)}
                        className={cn(
                          "cursor-default border-b border-line/70 transition-colors",
                          selected ? "bg-brand-soft/60" : activeRow ? "bg-raise" : "bg-surface hover:bg-raise",
                        )}
                      >
                        <td className="px-4 py-2">
                          <input
                            type="checkbox"
                            checked={selected}
                            onClick={(event) => event.stopPropagation()}
                            onChange={(event) => onToggleRow(event as unknown as React.MouseEvent, file.key, index)}
                            aria-label={`选择 ${file.name}`}
                            className="size-3.5"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="grid size-7 shrink-0 place-items-center rounded bg-raise text-ink-muted">
                              <KindIcon className="size-4" />
                            </span>
                            <span className="truncate text-[13px] text-ink" title={file.name}>
                              {file.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-xs tabular-nums text-ink-muted">
                          {formatBytes(file.size)}
                        </td>
                        <td className="px-2 py-2 font-mono text-xs tabular-nums text-ink-muted">
                          {formatTime(file.uploadedAt)}
                        </td>
                        <td className="px-4 py-2">
                          <div className="flex justify-end gap-1">
                            <a
                              href={downloadHref(file.key)}
                              download={file.name}
                              onClick={(event) => event.stopPropagation()}
                              aria-label={`下载 ${file.name}`}
                              className="grid size-7 place-items-center rounded text-ink-muted hover:bg-surface hover:text-ink"
                            >
                              <IconDownload className="size-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                void workbench.removeFile(file.key);
                              }}
                              aria-label={`删除 ${file.name}`}
                              className="grid size-7 place-items-center rounded text-ink-muted hover:bg-danger-soft hover:text-danger"
                            >
                              <IconTrash className="size-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {library.nextCursor && !library.loading && (
              <div className="p-4 text-center">
                <button
                  type="button"
                  onClick={() => void library.loadMore()}
                  disabled={library.loadingMore}
                  className="rounded-md border border-line bg-surface px-4 py-2 text-xs text-ink-soft hover:bg-raise disabled:opacity-50"
                >
                  {library.loadingMore ? "加载中…" : "加载更多"}
                </button>
              </div>
            )}
          </main>

          {/* 检查器 */}
          <aside className="hidden w-[340px] shrink-0 overflow-auto border-l border-line bg-surface lg:block">
            {workbench.inspector?.kind === "settings" ? (
              <SettingsPane
                initial={workbench.settings}
                saving={workbench.busy}
                onClose={() => workbench.setInspector(null)}
                onSave={workbench.saveSettings}
              />
            ) : active ? (
              <div className="flex h-full flex-col">
                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                  <p className="truncate font-medium text-ink" title={active.name}>
                    {active.name}
                  </p>
                  <button
                    type="button"
                    onClick={() => workbench.setInspector(null)}
                    aria-label="关闭检查器"
                    className="grid size-7 place-items-center rounded text-ink-muted hover:bg-raise hover:text-ink"
                  >
                    <IconClose className="size-3.5" />
                  </button>
                </div>
                <div className="min-h-40 flex-1 overflow-auto bg-raise p-4">
                  {previewError && <p className="text-xs text-danger">{previewError}</p>}
                  {kindOf(active.name, active.type) === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={downloadHref(active.key, { inline: true })}
                      alt={active.name}
                      className="mx-auto max-h-64 rounded object-contain"
                    />
                  ) : active.type === "application/pdf" ? (
                    <iframe
                      src={downloadHref(active.key, { inline: true })}
                      title={active.name}
                      className="h-64 w-full rounded border border-line bg-surface"
                    />
                  ) : isText ? (
                    textPreview ? (
                      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-ink-soft">
                        {textPreview.content}
                        {textPreview.truncated && "\n…（仅显示前 256 KB）"}
                      </pre>
                    ) : (
                      <p className="text-xs text-ink-muted">正在加载预览…</p>
                    )
                  ) : (
                    <p className="text-xs text-ink-muted">该类型无法预览。</p>
                  )}
                </div>
                <dl className="space-y-1.5 border-t border-line px-4 py-3 font-mono text-[11px] text-ink-muted">
                  <div className="flex justify-between">
                    <dt>大小</dt>
                    <dd className="tabular-nums">{formatBytes(active.size)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>类型</dt>
                    <dd className="truncate">{active.type}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>上传时间</dt>
                    <dd className="tabular-nums">{formatTime(active.uploadedAt)}</dd>
                  </div>
                </dl>
                <div className="space-y-2 border-t border-line p-4">
                  {renaming ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        autoFocus
                        value={renameValue}
                        onChange={(event) => setRenameValue(event.target.value)}
                        aria-label="新的文件名"
                        className="min-w-0 flex-1 rounded-md border border-line bg-canvas px-2 py-1.5 text-xs text-ink outline-none focus:border-brand"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          void workbench
                            .renameFile(active.key, renameValue)
                            .then(() => setRenaming(false))
                            .catch((error: unknown) => library.pushToast("error", messageOf(error)));
                        }}
                        className="rounded-md bg-brand px-2.5 py-1.5 text-xs text-white"
                      >
                        保存
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenaming(false)}
                        className="rounded-md px-2 py-1.5 text-xs text-ink-muted hover:bg-raise"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const dot = active.name.lastIndexOf(".");
                        setRenameValue(dot > 0 ? active.name.slice(0, dot) : active.name);
                        setRenaming(true);
                      }}
                      className="w-full rounded-md border border-line px-3 py-2 text-xs text-ink-soft hover:bg-raise"
                    >
                      重命名{active.name.includes(".") ? `（保留 ${active.name.slice(active.name.lastIndexOf("."))}）` : ""}
                    </button>
                  )}
                  <div className="flex gap-2">
                    <a
                      href={downloadHref(active.key)}
                      download={active.name}
                      className="flex-1 rounded-md border border-line px-3 py-2 text-center text-xs text-ink-soft hover:bg-raise"
                    >
                      下载
                    </a>
                    <button
                      type="button"
                      onClick={() => workbench.copyLink(active)}
                      className="flex-1 rounded-md border border-line px-3 py-2 text-xs text-ink-soft hover:bg-raise"
                    >
                      复制链接
                    </button>
                    <button
                      type="button"
                      onClick={() => void workbench.removeFile(active.key)}
                      className="flex-1 rounded-md bg-danger px-3 py-2 text-xs font-medium text-white hover:opacity-90"
                    >
                      删除
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
                <IconFile className="size-8 text-ink-muted" />
                <p className="text-xs text-ink-muted">选择一个文件查看详情与预览</p>
                <p className="text-[11px] text-ink-muted">⌘K 搜索 · Esc 取消选择</p>
              </div>
            )}
          </aside>
        </div>

        <footer className="flex items-center justify-between border-t border-line bg-surface px-4 py-2 font-mono text-[11px] tabular-nums text-ink-muted">
          <span>
            {stats.count} 个文件 · {formatBytes(stats.bytes)}
            {workbench.selected.size > 0 ? ` · 已选 ${workbench.selected.size}` : ""}
          </span>
          <span>
            {library.tasks.filter((task) => task.phase !== "error").length > 0
              ? `${library.tasks.filter((task) => task.phase !== "error").length} 个上传中`
              : "就绪"}
          </span>
        </footer>
      </div>

      {/* 上传托盘 */}
      {library.tasks.length > 0 && (
        <div className="fixed bottom-4 right-4 z-40 w-80 rounded-panel border border-line bg-surface shadow-float">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <p className="text-xs font-medium text-ink">上传队列</p>
            <span className="font-mono text-[10px] text-ink-muted">{library.tasks.length}</span>
          </div>
          <ul className="max-h-64 overflow-auto p-2">
            {library.tasks.map((task) => (
              <li key={task.id} className="flex items-center gap-2 rounded px-1.5 py-1.5">
                <span className="grid size-6 shrink-0 place-items-center rounded bg-raise text-ink-muted">
                  {task.phase === "error" ? (
                    <IconAlert className="size-3 text-danger" />
                  ) : task.progress >= 100 ? (
                    <IconCheck className="size-3 text-brand" />
                  ) : (
                    <IconUpload className="size-3" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] text-ink">{task.name}</p>
                  {task.phase === "error" ? (
                    <p className="truncate text-[10px] text-danger">{task.error}</p>
                  ) : (
                    <div className="mt-1 h-1 overflow-hidden rounded bg-line">
                      <div className="progress-bar h-full bg-brand" style={{ width: `${task.progress}%` }} />
                    </div>
                  )}
                </div>
                {task.phase === "error" ? (
                  <button type="button" onClick={() => library.retryTask(task.id)} className="text-[10px] text-brand">
                    重试
                  </button>
                ) : (
                  <button type="button" onClick={() => library.cancelTask(task.id)} className="text-[10px] text-ink-muted">
                    取消
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Toast */}
      {library.toasts.length > 0 && (
        <div className="fixed left-4 top-4 z-50 flex flex-col gap-1.5" role="status" aria-live="polite">
          {library.toasts.map((toast) => (
            <div
              key={toast.id}
              className={cn(
                "flex max-w-xs items-start gap-2 rounded-md border px-3 py-2 text-xs shadow-float",
                toast.kind === "success" ? "border-line bg-surface text-ink" : "border-danger/30 bg-danger-soft text-danger",
              )}
            >
              {toast.kind === "success" ? <IconCheck className="mt-0.5 size-3.5 text-brand" /> : <IconAlert className="mt-0.5 size-3.5" />}
              <span className="flex-1 leading-5">{toast.text}</span>
              <button type="button" onClick={() => library.dismissToast(toast.id)} aria-label="关闭">
                <IconClose className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 批量删除确认 */}
      {workbench.confirming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-sm rounded-panel border border-line bg-surface p-5 shadow-float">
            <p className="font-medium text-ink">删除 {workbench.selected.size} 个文件</p>
            <p className="mt-1 text-xs leading-5 text-ink-muted">删除后不可恢复，确定继续吗？</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => workbench.setConfirming(false)} className="rounded-md px-3 py-1.5 text-xs text-ink-muted hover:bg-raise">
                取消
              </button>
              <button
                type="button"
                onClick={() => void workbench.removeSelected()}
                disabled={workbench.busy}
                className="rounded-md bg-danger px-4 py-1.5 text-xs font-medium text-white disabled:opacity-60"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SettingsPane({
  initial,
  saving,
  onClose,
  onSave,
}: {
  initial: import("@/lib/contracts").AppSettings;
  saving: boolean;
  onClose: () => void;
  onSave: (settings: import("@/lib/contracts").AppSettings) => Promise<import("@/lib/contracts").AppSettings>;
}) {
  const [form, setForm] = useState(() => ({
    maxFileMb: String(Math.round(initial.maxFileBytes / 1024 / 1024)),
    proxyMb: String(Math.round(initial.maxProxyBytes / 1024 / 1024)),
    maxList: String(initial.maxList),
    ttl: String(initial.uploadUrlTtlSeconds),
  }));
  const [error, setError] = useState<string | null>(null);
  const [localBusy, setLocalBusy] = useState(false);

  const submit = async () => {
    const maxFileMb = Number(form.maxFileMb);
    const proxyMb = Number(form.proxyMb);
    const maxList = Number(form.maxList);
    const ttl = Number(form.ttl);
    if (![maxFileMb, proxyMb, maxList, ttl].every((value) => Number.isInteger(value))) {
      setError("请填写整数。");
      return;
    }
    if (
      maxFileMb * 1024 * 1024 < SETTINGS_BOUNDS.maxFileBytes.min ||
      maxFileMb * 1024 * 1024 > SETTINGS_BOUNDS.maxFileBytes.max ||
      proxyMb < 0 ||
      proxyMb > SETTINGS_BOUNDS.maxProxyBytes.max / 1024 / 1024 ||
      (proxyMb > 0 && proxyMb > maxFileMb) ||
      maxList < SETTINGS_BOUNDS.maxList.min ||
      maxList > SETTINGS_BOUNDS.maxList.max ||
      ttl < SETTINGS_BOUNDS.uploadUrlTtlSeconds.min ||
      ttl > SETTINGS_BOUNDS.uploadUrlTtlSeconds.max
    ) {
      setError("数值超出允许范围。");
      return;
    }
    setError(null);
    setLocalBusy(true);
    try {
      await onSave({
        maxFileBytes: maxFileMb * 1024 * 1024,
        maxProxyBytes: proxyMb * 1024 * 1024,
        maxList,
        uploadUrlTtlSeconds: ttl,
      });
      onClose();
    } catch (saveError) {
      setError(messageOf(saveError));
    } finally {
      setLocalBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <p className="font-medium text-ink">设置</p>
        <button type="button" onClick={onClose} aria-label="关闭设置" className="grid size-7 place-items-center rounded text-ink-muted hover:bg-raise hover:text-ink">
          <IconClose className="size-3.5" />
        </button>
      </div>
      <div className="flex-1 space-y-3 overflow-auto p-4">
        {(
          [
            ["maxFileMb", "单个文件上限", "MB", "1–25"],
            ["proxyMb", "中转上限", "MB", "0–5，0 表示关闭"],
            ["maxList", "列表上限", "条", "1–500"],
            ["ttl", "链接有效期", "秒", "60–3600"],
          ] as const
        ).map(([key, label, unit, hint]) => (
          <label key={key} className="block">
            <span className="flex items-baseline justify-between text-xs text-ink-soft">
              <span>{label}</span>
              <span className="text-[10px] text-ink-muted">{hint}</span>
            </span>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="number"
                value={form[key]}
                onChange={(event) => setForm((previous) => ({ ...previous, [key]: event.target.value }))}
                className="w-full rounded-md border border-line bg-canvas px-2 py-1.5 text-xs text-ink outline-none focus:border-brand"
              />
              <span className="text-[10px] text-ink-muted">{unit}</span>
            </div>
          </label>
        ))}
        {error && <p className="rounded bg-danger-soft px-2 py-1.5 text-[11px] text-danger">{error}</p>}
      </div>
      <div className="flex gap-2 border-t border-line p-4">
        <button
          type="button"
          onClick={() => setForm({ maxFileMb: "24", proxyMb: "4", maxList: "200", ttl: "600" })}
          className="flex-1 rounded-md border border-line px-3 py-2 text-xs text-ink-soft hover:bg-raise"
        >
          恢复默认
        </button>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={saving || localBusy}
          className="flex-1 rounded-md bg-brand px-3 py-2 text-xs font-medium text-white disabled:opacity-60"
        >
          {localBusy ? "保存中…" : "保存"}
        </button>
      </div>
    </div>
  );
}
