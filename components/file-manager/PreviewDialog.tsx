"use client";

import { useCallback, useEffect, useState } from "react";

import { IconAlert, IconClose } from "@/components/icons";
import { downloadHref, previewText } from "@/lib/api/files";
import type { FileItem } from "@/lib/contracts";
import { formatBytes, formatTime, kindOf } from "@/lib/utils/format";
import { messageOf } from "@/lib/api/http";

/** 预览浮层：图片/PDF/文本，支持重命名、复制链接、删除与前后切换 */
export function PreviewDialog({
  file,
  index,
  total,
  onClose,
  onPrev,
  onNext,
  onRename,
  onDelete,
  onCopy,
}: {
  file: FileItem;
  index: number;
  total: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onRename: (key: string, name: string) => Promise<void>;
  onDelete: (key: string) => Promise<void>;
  onCopy: (file: FileItem) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(file.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<{ content: string; truncated: boolean } | null>(null);
  const kind = kindOf(file.name, file.type);
  const isText = kind === "doc" || kind === "code";

  useEffect(() => {
    if (!isText) return;
    let active = true;
    previewText(file.key)
      .then((result) => {
        if (active) setText({ content: result.text, truncated: result.truncated });
      })
      .catch((loadError: unknown) => {
        if (active) setError(messageOf(loadError));
      });
    return () => {
      active = false;
    };
  }, [file.key, isText]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") onPrev();
      if (event.key === "ArrowRight") onNext();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, onNext, onPrev]);

  const submitRename = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await onRename(file.key, name);
      setRenaming(false);
    } catch (renameError) {
      setError(messageOf(renameError));
    } finally {
      setBusy(false);
    }
  }, [file.key, name, onRename]);

  const remove = useCallback(async () => {
    setBusy(true);
    try {
      await onDelete(file.key);
      onClose();
    } catch (deleteError) {
      setError(messageOf(deleteError));
    } finally {
      setBusy(false);
    }
  }, [file.key, onClose, onDelete]);

  const baseName = file.name.includes(".")
    ? file.name.slice(0, file.name.lastIndexOf("."))
    : file.name;
  const extension = file.name.includes(".")
    ? file.name.slice(file.name.lastIndexOf("."))
    : "";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-3 sm:p-6"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="preview-title"
        className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-card border border-line bg-surface shadow-lift"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            {renaming ? (
              <div className="flex items-center gap-1.5">
                <input
                  autoFocus
                  value={name.slice(0, Math.max(0, name.length - extension.length))}
                  onChange={(event) => setName(`${event.target.value}${extension}`)}
                  aria-label="新的文件名"
                  className="w-56 rounded-[10px] border border-line bg-paper px-2 py-1 text-sm text-ink outline-none focus:border-accent"
                />
                <span className="text-sm text-ink-muted">{extension}</span>
                <button
                  type="button"
                  onClick={() => void submitRename()}
                  disabled={busy}
                  className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-white disabled:opacity-60"
                >
                  保存
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenaming(false);
                    setName(file.name);
                  }}
                  className="rounded-full px-2 py-1 text-xs text-ink-muted hover:text-ink"
                >
                  取消
                </button>
              </div>
            ) : (
              <h2 id="preview-title" className="truncate font-display text-lg text-ink">
                {file.name}
              </h2>
            )}
            <p className="mt-1 font-mono text-[11px] tabular-nums text-ink-muted">
              {formatBytes(file.size)} · {formatTime(file.uploadedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭预览"
            className="grid size-8 shrink-0 place-items-center rounded-full text-ink-muted transition-colors hover:bg-paper-deep hover:text-ink"
          >
            <IconClose className="size-4" />
          </button>
        </div>

        <div className="min-h-48 flex-1 overflow-auto bg-paper/60 p-4">
          {error && (
            <div className="mb-3 flex items-start gap-2 rounded-[12px] bg-accent-soft/70 px-3 py-2 text-sm text-accent-deep">
              <IconAlert className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={downloadHref(file.key, { inline: true })}
              alt={file.name}
              className="mx-auto max-h-[60vh] rounded-[10px] object-contain"
            />
          ) : file.type === "application/pdf" ? (
            <iframe
              src={downloadHref(file.key, { inline: true })}
              title={file.name}
              className="h-[60vh] w-full rounded-[10px] border border-line bg-surface"
            />
          ) : isText ? (
            text ? (
              <div>
                {text.truncated && (
                  <p className="mb-2 text-xs text-ink-muted">文件较大，仅显示前 256 KB。</p>
                )}
                <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap break-words rounded-[10px] bg-surface p-4 font-mono text-xs leading-6 text-ink">
                  {text.content}
                </pre>
              </div>
            ) : (
              <p className="py-10 text-center text-sm text-ink-muted">正在加载预览…</p>
            )
          ) : (
            <p className="py-16 text-center text-sm text-ink-muted">该类型无法预览，请下载查看。</p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onPrev}
              disabled={index === 0}
              className="rounded-full px-3 py-1.5 text-xs text-ink-muted hover:bg-paper hover:text-ink disabled:opacity-40"
            >
              上一个
            </button>
            <span className="font-mono text-[11px] tabular-nums text-ink-muted">
              {index + 1} / {total}
            </span>
            <button
              type="button"
              onClick={onNext}
              disabled={index >= total - 1}
              className="rounded-full px-3 py-1.5 text-xs text-ink-muted hover:bg-paper hover:text-ink disabled:opacity-40"
            >
              下一个
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <a
              href={downloadHref(file.key)}
              download={file.name}
              className="rounded-full border border-line px-3 py-1.5 text-xs text-ink-soft hover:bg-paper hover:text-ink"
            >
              下载
            </a>
            <button
              type="button"
              onClick={() => onCopy(file)}
              className="rounded-full border border-line px-3 py-1.5 text-xs text-ink-soft hover:bg-paper hover:text-ink"
            >
              复制链接
            </button>
            <button
              type="button"
              onClick={() => setRenaming(true)}
              className="rounded-full border border-line px-3 py-1.5 text-xs text-ink-soft hover:bg-paper hover:text-ink"
            >
              重命名
            </button>
            <button
              type="button"
              onClick={() => void remove()}
              disabled={busy}
              className="rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-deep disabled:opacity-60"
            >
              {busy ? "处理中…" : "删除"}
            </button>
          </div>
        </div>
        <p className="sr-only">{baseName}</p>
      </div>
    </div>
  );
}
