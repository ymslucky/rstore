"use client";

import { IconAlert, IconCheck, IconClose, IconUpload } from "@/components/icons";
import type { UploadTask } from "./useFileLibrary";

/** 上传队列：每个文件的进度、阶段与失败原因 */
export function UploadQueue({
  tasks,
  onDismiss,
}: {
  tasks: UploadTask[];
  onDismiss: (id: string) => void;
}) {
  if (tasks.length === 0) return null;

  return (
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
              onClick={() => onDismiss(task.id)}
              aria-label={`移除 ${task.name} 的失败记录`}
              className="grid size-8 shrink-0 place-items-center rounded-full text-ink-muted transition-colors hover:bg-paper-deep hover:text-ink"
            >
              <IconClose className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
