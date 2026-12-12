"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";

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
import {
  completeUpload,
  downloadHref,
  listFiles,
  messageOf,
  putToPresignedUrl,
  removeFile,
  requestUpload,
  shouldTryServerFallback,
  uploadFileViaServer,
} from "@/lib/client-api";
import { cn } from "@/lib/cn";
import { DEFAULT_SETTINGS, type FileItem, type FileLimits } from "@/lib/contracts";
import { SettingsDialog } from "@/components/SettingsDialog";
import { formatBytes, formatTime, kindOf, type FileKind } from "@/lib/format";
import { createId } from "@/lib/id";

const MAX_PARALLEL = 3;

type TaskPhase = "waiting" | "uploading" | "saving" | "error";

type UploadTask = {
  id: string;
  name: string;
  size: number;
  progress: number;
  phase: TaskPhase;
  error?: string;
};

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

export function FileManager() {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const [dragging, setDragging] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [limits, setLimits] = useState<FileLimits>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const data = await listFiles();
      setFiles(data.files);
      setLimits(data.limits);
      setError(null);
    } catch (refreshError) {
      setError(messageOf(refreshError));
    }
  }, []);

  const retry = useCallback(async () => {
    setLoading(true);
    try {
      await refresh();
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  useEffect(() => {
    let active = true;

    listFiles()
      .then((data) => {
        if (!active) return;
        setFiles(data.files);
        setLimits(data.limits);
        setError(null);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(messageOf(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const patchTask = useCallback((id: string, patch: Partial<UploadTask>) => {
    setTasks((previous) =>
      previous.map((task) => (task.id === id ? { ...task, ...patch } : task)),
    );
  }, []);

  const dismissTask = useCallback((id: string) => {
    setTasks((previous) => previous.filter((task) => task.id !== id));
  }, []);

  const finishUpload = useCallback(
    (task: UploadTask, item: FileItem) => {
      patchTask(task.id, { phase: "saving", progress: 100 });
      setFiles((previous) => [item, ...previous.filter((entry) => entry.key !== item.key)]);
      setError(null);
      window.setTimeout(() => dismissTask(task.id), 1200);
    },
    [dismissTask, patchTask],
  );

  const uploadOne = useCallback(
    async (task: UploadTask, file: File) => {
      try {
        patchTask(task.id, { phase: "uploading", progress: 3 });

        let item: FileItem;
        try {
          // 正常路径：领取预签名地址，浏览器直传存储。
          const ticket = await requestUpload({
            name: file.name,
            size: file.size,
            type: file.type,
          });

          await putToPresignedUrl({
            url: ticket.url,
            file,
            contentType: ticket.contentType,
            onProgress: (percent) =>
              patchTask(task.id, {
                progress: Math.min(92, Math.max(3, Math.round(percent * 0.9))),
              }),
          });

          patchTask(task.id, { phase: "saving", progress: 96 });
          item = (
            await completeUpload({
              key: ticket.key,
              name: file.name,
              size: file.size,
              type: ticket.contentType,
            })
          ).file;
        } catch (directError) {
          // 兜底路径：直传被网络策略/跨域拦截时，改由服务端中转（有体量上限）。
          if (
            !shouldTryServerFallback(directError) ||
            limits.maxProxyBytes === 0 ||
            file.size > limits.maxProxyBytes
          ) {
            throw directError;
          }
          console.warn("[RStore] 直传失败，改用服务端中转", directError);
          patchTask(task.id, { phase: "uploading", progress: 40 });
          item = (await uploadFileViaServer(file)).file;
        }

        finishUpload(task, item);
      } catch (uploadError) {
        patchTask(task.id, { phase: "error", error: messageOf(uploadError) });
      }
    },
    [finishUpload, limits.maxProxyBytes, patchTask],
  );

  const startUpload = useCallback(
    async (incoming: FileList | File[] | null) => {
      try {
        if (!incoming) return;
        const selected = Array.from(incoming);
        if (selected.length === 0) return;

        const maxFileBytes = limits.maxFileBytes;
        const maxFileMb = Math.round(maxFileBytes / 1024 / 1024);
        const oversized = selected.filter((file) => file.size > maxFileBytes);
        const empty = selected.filter((file) => file.size === 0);
        if (oversized.length > 0) {
          setError(`「${oversized[0].name}」等 ${oversized.length} 个文件超过 ${maxFileMb} MB，已跳过。`);
        } else if (empty.length > 0) {
          setError("有文件内容为空，已跳过。");
        }

        const usable = selected.filter((file) => file.size > 0 && file.size <= maxFileBytes);
        if (usable.length === 0) return;

        const queue = usable.map((file) => ({
          file,
          task: {
            id: createId(),
            name: file.name,
            size: file.size,
            progress: 0,
            phase: "waiting" as TaskPhase,
          },
        }));

        setTasks((previous) => [...queue.map((entry) => entry.task), ...previous].slice(0, 12));

        const pending = [...queue];
        const workers = Array.from(
          { length: Math.min(MAX_PARALLEL, pending.length) },
          async () => {
            for (;;) {
              const next = pending.shift();
              if (!next) return;
              await uploadOne(next.task, next.file);
            }
          },
        );

        await Promise.all(workers);
        await refresh();
      } catch (error) {
        // 任何一步（含 id 生成）失败都要让用户看到原因，不能静默无反应。
        console.error("[RStore] 上传任务创建失败", error);
        setError(messageOf(error));
      }
    },
    [limits.maxFileBytes, refresh, uploadOne],
  );

  const confirmDelete = useCallback(async (key: string) => {
    setDeletingKey(key);
    try {
      await removeFile(key);
      setFiles((previous) => previous.filter((file) => file.key !== key));
      setPendingDelete(null);
      setError(null);
    } catch (deleteError) {
      setError(messageOf(deleteError));
    } finally {
      setDeletingKey(null);
    }
  }, []);

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    void startUpload(event.target.files);
    event.target.value = "";
  };

  const onDragEnter = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };

  const onDragOver = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
  };

  const onDragLeave = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    dragDepth.current -= 1;
    if (dragDepth.current <= 0) {
      dragDepth.current = 0;
      setDragging(false);
    }
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    void startUpload(event.dataTransfer.files);
  };

  return (
    <>
      <section className="mt-12">
        <label
          htmlFor="file-input"
          onDragEnter={onDragEnter}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={cn(
            "rise flex cursor-pointer flex-col items-center justify-center gap-3 rounded-card border border-dashed px-6 py-14 text-center shadow-card transition-all duration-300 focus-within:ring-2 focus-within:ring-accent/30 focus-within:ring-offset-2 focus-within:ring-offset-paper",
            dragging
              ? "border-accent bg-accent-soft/70 shadow-lift"
              : "border-line-strong bg-surface hover:border-accent/50 hover:shadow-lift",
          )}
          style={{ animationDelay: "80ms" }}
        >
          <span
            className={cn(
              "grid size-12 place-items-center rounded-full transition-colors duration-300",
              dragging ? "bg-accent text-white" : "bg-accent-soft text-accent",
            )}
          >
            <IconUpload className="size-5" />
          </span>
          <span className="font-display text-xl text-ink">
            {dragging ? "松手即可上传" : "把文件拖到这里"}
          </span>
          <span className="text-sm text-ink-soft">
            支持多选，单个文件不超过 {Math.round(limits.maxFileBytes / 1024 / 1024)} MB
          </span>
          <span className="mt-2 inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors duration-200 hover:bg-accent-deep">
            选择文件
          </span>
          <input
            ref={inputRef}
            id="file-input"
            type="file"
            multiple
            className="sr-only"
            onChange={onInputChange}
          />
        </label>

        {tasks.length > 0 && (
          <ul className="mt-4 space-y-2" aria-label="上传队列">
            {tasks.map((task) => (
              <li
                key={task.id}
                className="flex items-center gap-3 rounded-[14px] border border-line bg-surface px-4 py-3 shadow-[0_1px_0_rgba(23,19,15,0.03)]"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-paper-deep text-ink-muted">
                  {task.phase === "error" ? (
                    <IconAlert className="size-4 text-accent" />
                  ) : task.progress >= 100 ? (
                    <IconCheck className="size-4 text-jade" />
                  ) : (
                    <IconUpload className="size-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-sm text-ink">{task.name}</p>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted">
                      {task.phase === "error"
                        ? "失败"
                        : task.phase === "saving"
                          ? "保存中"
                          : `${task.progress}%`}
                    </span>
                  </div>
                  {task.phase === "error" ? (
                    <p className="mt-1 text-xs text-accent-deep">{task.error}</p>
                  ) : (
                    <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-paper-deep">
                      <div
                        className="progress-bar h-full rounded-full bg-accent"
                        style={{ width: `${task.progress}%` }}
                      />
                    </div>
                  )}
                </div>
                {task.phase === "error" && (
                  <button
                    type="button"
                    onClick={() => dismissTask(task.id)}
                    aria-label={`移除 ${task.name} 的失败记录`}
                    className="grid size-8 shrink-0 place-items-center rounded-full text-ink-muted transition-colors hover:bg-paper-deep hover:text-ink"
                  >
                    <IconClose className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rise mt-8" style={{ animationDelay: "160ms" }}>
        <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-5">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-lg text-ink">已上传文件</h2>
              <span className="rounded-full border border-line bg-paper px-2 py-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                {loading ? "···" : files.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs text-ink-muted transition-colors hover:bg-paper hover:text-ink disabled:opacity-50"
            >
              <IconRefresh className={cn("size-3.5", loading && "animate-spin")} />
              刷新
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="打开设置"
              className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs text-ink-muted transition-colors hover:bg-paper hover:text-ink"
            >
              <IconSettings className="size-3.5" />
              设置
            </button>
          </div>

          {error && files.length > 0 && (
            <div className="flex items-start gap-3 border-b border-line bg-accent-soft/70 px-6 py-4">
              <IconAlert className="mt-0.5 size-4 shrink-0 text-accent" />
              <p className="flex-1 text-sm leading-6 text-accent-deep">{error}</p>
              <button
                type="button"
                onClick={() => setError(null)}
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
                  onClick={() => void retry()}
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
                  confirming={pendingDelete === file.key}
                  onAskDelete={() => setPendingDelete(file.key)}
                  onCancelDelete={() => setPendingDelete(null)}
                  onConfirmDelete={() => void confirmDelete(file.key)}
                />
              ))}
            </ul>
          )}
        </div>
      </section>

      {settingsOpen && (
        <SettingsDialog
          initial={limits}
          onClose={() => setSettingsOpen(false)}
          onSaved={(settings) => {
            setLimits(settings);
            setSettingsOpen(false);
            void refresh();
          }}
        />
      )}
    </>
  );
}

function FileRow({
  file,
  confirming,
  deleting,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  file: FileItem;
  confirming: boolean;
  deleting: boolean;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}) {
  const kind = kindOf(file.name, file.type);
  const KindIcon = KIND_ICON[kind];

  return (
    <li
      className={cn(
        "group flex items-center gap-4 px-5 py-4 transition-colors duration-200 hover:bg-paper/70 sm:px-6",
        deleting && "opacity-40",
      )}
    >
      <span
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-[12px]",
          KIND_TINT[kind],
        )}
      >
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
              onClick={onConfirmDelete}
              disabled={deleting}
              className="rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-deep disabled:opacity-60"
            >
              {deleting ? "删除中" : "确认删除"}
            </button>
            <button
              type="button"
              onClick={onCancelDelete}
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
              onClick={onAskDelete}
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
