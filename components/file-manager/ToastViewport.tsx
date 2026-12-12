"use client";

import { IconAlert, IconCheck, IconClose } from "@/components/icons";
import type { Toast } from "./useFileLibrary";

/** 非阻塞操作反馈 */
export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: Toast[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-3 top-3 z-[60] flex flex-col items-center gap-2 sm:left-auto sm:right-4 sm:items-end"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-[12px] border border-line bg-surface px-3.5 py-2.5 text-sm shadow-lift"
        >
          {toast.kind === "success" ? (
            <IconCheck className="mt-0.5 size-4 shrink-0 text-jade" />
          ) : (
            <IconAlert className="mt-0.5 size-4 shrink-0 text-accent" />
          )}
          <p className="flex-1 leading-6 text-ink">{toast.text}</p>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="关闭提示"
            className="grid size-6 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-paper-deep hover:text-ink"
          >
            <IconClose className="size-3" />
          </button>
        </div>
      ))}
    </div>
  );
}
