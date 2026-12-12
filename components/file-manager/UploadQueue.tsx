"use client";

import { IconAlert, IconCheck, IconClose, IconUpload } from "@/components/icons";
import type { UploadTask } from "./useFileLibrary";

/** 上传队列：进度、失败原因、取消与重试 */
export function UploadQueue({
  tasks,
  onDismiss,
  onCancel,
  onRetry,
}: {
  tasks: UploadTask[];
  onDismiss: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
}) {
  if (tasks.length === 0) return null;

  return (
    <ul className="mt-4 space-y-2" aria-label="上传队列">
      {tasks.map((task) => {
        const active = task.phase === "waiting" || task.phase === "uploading";
        return (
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
            <div className="flex shrink-0 items-center gap-1">
              {active && (
                <button
                  type="button"
                  onClick={() => onCancel(task.id)}
                  className="rounded-full px-2.5 py-1 text-xs text-ink-muted transition-colors hover:bg-paper-deep hover:text-ink"
                >
                  取消
                </button>
              )}
              {task.phase === "error" && (
                <>
                  <button
                    type="button"
                    onClick={() => onRetry(task.id)}
                    className="rounded-full px-2.5 py-1 text-xs text-accent-deep transition-colors hover:bg-accent-soft"
                  >
                    重试
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismiss(task.id)}
                    aria-label={`移除 ${task.name} 的失败记录`}
                    className="grid size-7 place-items-center rounded-full text-ink-muted transition-colors hover:bg-paper-deep hover:text-ink"
                  >
                    <IconClose className="size-3.5" />
                  </button>
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
