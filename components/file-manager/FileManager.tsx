"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { downloadHref } from "@/lib/api/files";
import { ZIP_MAX_BYTES, type SortKey } from "@/lib/contracts";
import { downloadAsZip, selectedTotalBytes } from "@/lib/download/zip";
import { filterFiles, sortFiles, type KindFilter } from "@/lib/utils/file-view";
import { formatBytes } from "@/lib/utils/format";
import { ConfirmDialog } from "./ConfirmDialog";
import { FileList } from "./FileList";
import { PreviewDialog } from "./PreviewDialog";
import { SelectionBar } from "./SelectionBar";
import { SettingsDialog } from "./SettingsDialog";
import { ToastViewport } from "./ToastViewport";
import { UploadDropzone } from "./UploadDropzone";
import { UploadQueue } from "./UploadQueue";
import { useFileLibrary, type ViewMode } from "./useFileLibrary";

/** 文件库页面主体：组合上传、筛选、列表、预览与批量操作 */
export function FileManager() {
  const library = useFileLibrary();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");
  const [kind, setKind] = useState<KindFilter>("all");
  const [view, setView] = useState<ViewMode>("list");
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  const visibleFiles = useMemo(
    () => sortFiles(filterFiles(library.files, { search, kind }), sort),
    [kind, library.files, search, sort],
  );

  const summary = useMemo(
    () => ({
      count: visibleFiles.length,
      bytes: formatBytes(visibleFiles.reduce((total, file) => total + Math.max(0, file.size), 0)),
    }),
    [visibleFiles],
  );

  const selectedFiles = useMemo(
    () => library.files.filter((file) => selection.has(file.key)),
    [library.files, selection],
  );

  const previewIndex = previewKey
    ? visibleFiles.findIndex((file) => file.key === previewKey)
    : -1;
  const previewFile = previewIndex >= 0 ? visibleFiles[previewIndex] : null;

  const toggleSelect = useCallback((key: string) => {
    setSelection((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const selectAll = useCallback(
    (checked: boolean) => {
      setSelection(checked ? new Set(visibleFiles.map((file) => file.key)) : new Set());
    },
    [visibleFiles],
  );

  const copyLink = useCallback(
    (key: string) => {
      const url = new URL(downloadHref(key), window.location.origin).href;
      void navigator.clipboard
        .writeText(url)
        .then(() => library.pushToast("success", "下载链接已复制"))
        .catch(() => library.pushToast("error", "复制失败，请手动下载"));
    },
    [library],
  );

  const zipSelected = useCallback(async () => {
    if (selectedFiles.length === 0) return;
    if (selectedTotalBytes(selectedFiles) > ZIP_MAX_BYTES) {
      library.pushToast("error", "所选文件总大小超过打包上限，请分批下载。");
      return;
    }
    setBusy(true);
    try {
      await downloadAsZip(selectedFiles);
      library.pushToast("success", `已打包 ${selectedFiles.length} 个文件`);
    } catch (error) {
      library.pushToast("error", error instanceof Error ? error.message : "打包失败，请重试。");
    } finally {
      setBusy(false);
    }
  }, [library, selectedFiles]);

  const confirmBatchDelete = useCallback(async () => {
    setBusy(true);
    try {
      await library.batchDelete([...selection]);
      setSelection(new Set());
      setConfirmingDelete(false);
    } catch (error) {
      library.pushToast("error", error instanceof Error ? error.message : "删除失败，请重试。");
    } finally {
      setBusy(false);
    }
  }, [library, selection]);

  // 全页拖拽上传
  useEffect(() => {
    const onDragEnter = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      dragDepth.current += 1;
      setDragging(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    const onDragLeave = (event: DragEvent) => {
      event.preventDefault();
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      void library.startUpload(event.dataTransfer.files);
    };
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [library]);

  // 粘贴上传
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = event.clipboardData?.files;
      if (!files || files.length === 0) return;
      event.preventDefault();
      void library.startUpload(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [library]);

  const maxFileMb = Math.round(library.limits.maxFileBytes / 1024 / 1024);

  return (
    <>
      <UploadDropzone
        maxFileMb={maxFileMb}
        onFiles={(files) => {
          void library.startUpload(files);
        }}
      />
      <UploadQueue
        tasks={library.tasks}
        onDismiss={library.dismissTask}
        onCancel={library.cancelTask}
        onRetry={library.retryTask}
      />
      <FileList
        files={visibleFiles}
        loading={library.loading}
        loadingMore={library.loadingMore}
        hasMore={Boolean(library.nextCursor)}
        error={library.error}
        view={view}
        search={search}
        sort={sort}
        kind={kind}
        selection={selection}
        summary={summary}
        deletingKey={library.deletingKey}
        onSearch={setSearch}
        onSort={setSort}
        onKind={setKind}
        onView={setView}
        onToggle={toggleSelect}
        onSelectAll={selectAll}
        onPreview={setPreviewKey}
        onDelete={library.deleteFile}
        onRefresh={() => void library.refresh()}
        onRetry={() => void library.retry()}
        onLoadMore={() => void library.loadMore()}
        onDismissError={library.clearError}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <SelectionBar
        count={selection.size}
        bytes={formatBytes(selectedFiles.reduce((total, file) => total + Math.max(0, file.size), 0))}
        busy={busy}
        onZip={() => void zipSelected()}
        onDelete={() => setConfirmingDelete(true)}
        onClear={() => setSelection(new Set())}
      />

      {previewFile && (
        <PreviewDialog
          key={previewFile.key}
          file={previewFile}
          index={previewIndex}
          total={visibleFiles.length}
          onClose={() => setPreviewKey(null)}
          onPrev={() => {
            const previous = visibleFiles[previewIndex - 1];
            if (previous) setPreviewKey(previous.key);
          }}
          onNext={() => {
            const next = visibleFiles[previewIndex + 1];
            if (next) setPreviewKey(next.key);
          }}
          onRename={async (key, name) => {
            await library.rename(key, name);
          }}
          onDelete={library.deleteFile}
          onCopy={(file) => copyLink(file.key)}
        />
      )}

      {confirmingDelete && (
        <ConfirmDialog
          title={`删除 ${selection.size} 个文件`}
          description="删除后不可恢复，确定继续吗？"
          confirmLabel="确认删除"
          busy={busy}
          onConfirm={() => void confirmBatchDelete()}
          onClose={() => setConfirmingDelete(false)}
        />
      )}

      {settingsOpen && (
        <SettingsDialog
          initial={library.limits}
          onClose={() => setSettingsOpen(false)}
          onSaved={(settings) => {
            library.applyLimits(settings);
            setSettingsOpen(false);
            library.pushToast("success", "设置已保存");
            void library.refresh();
          }}
        />
      )}

      <ToastViewport toasts={library.toasts} onDismiss={library.dismissToast} />

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-accent-soft/60">
          <div className="rounded-card border-2 border-dashed border-accent bg-surface px-10 py-8 text-center shadow-lift">
            <p className="font-display text-xl text-ink">松手即可上传</p>
            <p className="mt-1 text-sm text-ink-soft">文件会加入上传队列</p>
          </div>
        </div>
      )}
    </>
  );
}
