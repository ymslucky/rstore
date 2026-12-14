/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  batchDeleteFiles,
  completeUpload,
  listFiles,
  removeFile,
  renameFile,
  requestUpload,
  uploadFileViaServer,
} from "@/lib/api/files";
import { messageOf } from "@/lib/api/http";
import { DEFAULT_SETTINGS, type FileItem, type FileLimits } from "@/lib/contracts";
import { putToPresignedUrl } from "@/lib/upload/put";
import { uploadFile, type UploadDeps } from "@/lib/upload/uploader";
import { createId } from "@/lib/utils/id";

const MAX_PARALLEL = 3;
const TOAST_DURATION_MS = 3200;

export type ViewMode = "list" | "grid";
export type TaskPhase = "waiting" | "uploading" | "saving" | "error";

export type UploadTask = {
  id: string;
  file: File;
  name: string;
  size: number;
  progress: number;
  phase: TaskPhase;
  error?: string;
};

export type Toast = { id: string; kind: "success" | "error"; text: string };

function uploadDeps(storage?: string): UploadDeps {
  return {
    presign(file) {
      return requestUpload({ name: file.name, size: file.size, type: file.type }, storage);
    },
    put(file, ticket, onProgress, signal) {
      return putToPresignedUrl({
        url: ticket.url,
        file,
        contentType: ticket.contentType,
        onProgress,
        signal,
      });
    },
    async complete(file, ticket) {
      const { file: item } = await completeUpload({
        key: ticket.key,
        name: file.name,
        size: file.size,
        type: ticket.contentType,
        ...(storage ? { storage } : {}),
      });
      return item;
    },
    async proxy(file, signal) {
      const { file: item } = await uploadFileViaServer(file, { storage, signal });
      return item;
    },
  };
}

/** 文件库状态与操作：分页列表、上传队列、重命名、批量删除与 toast 反馈 */
export function useFileLibrary(storageId?: string) {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [limits, setLimits] = useState<FileLimits>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const limitsRef = useRef(limits);
  limitsRef.current = limits;
  const controllers = useRef(new Map<string, AbortController>());

  const pushToast = useCallback((kind: Toast["kind"], text: string) => {
    const id = createId();
    setToasts((previous) => [...previous, { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((previous) => previous.filter((toast) => toast.id !== id));
    }, TOAST_DURATION_MS);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
  }, []);

  const applyPage = useCallback((data: Awaited<ReturnType<typeof listFiles>>) => {
    setFiles(data.files);
    setLimits(data.limits);
    setNextCursor(data.nextCursor);
    setError(null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      applyPage(await listFiles({ storage: storageId }));
    } catch (refreshError) {
      setError(messageOf(refreshError));
    }
  }, [applyPage, storageId]);

  const retry = useCallback(async () => {
    setLoading(true);
    try {
      await refresh();
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const data = await listFiles({ storage: storageId, cursor: nextCursor });
      setFiles((previous) => {
        const known = new Set(previous.map((file) => file.key));
        return [...previous, ...data.files.filter((file) => !known.has(file.key))];
      });
      setNextCursor(data.nextCursor);
    } catch (loadError) {
      pushToast("error", messageOf(loadError));
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, nextCursor, pushToast, storageId]);

  useEffect(() => {
    let active = true;

    setLoading(true);
    listFiles({ storage: storageId })
      .then((data) => {
        if (!active) return;
        applyPage(data);
      })
      .catch((loadError: unknown) => {
        if (active) setError(messageOf(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applyPage, storageId]);

  const patchTask = useCallback((id: string, patch: Partial<UploadTask>) => {
    setTasks((previous) => previous.map((task) => (task.id === id ? { ...task, ...patch } : task)));
  }, []);

  const dismissTask = useCallback((id: string) => {
    setTasks((previous) => previous.filter((task) => task.id !== id));
  }, []);

  const uploadOne = useCallback(
    async (task: UploadTask) => {
      const controller = new AbortController();
      controllers.current.set(task.id, controller);
      try {
        patchTask(task.id, { phase: "uploading", progress: 3, error: undefined });
        const item = await uploadFile(
          task.file,
          uploadDeps(storageId),
          { maxProxyBytes: limitsRef.current.maxProxyBytes },
          (percent) =>
            patchTask(task.id, { progress: Math.min(92, Math.max(3, Math.round(percent * 0.9))) }),
          controller.signal,
        );
        patchTask(task.id, { phase: "saving", progress: 100 });
        setFiles((previous) => [item, ...previous.filter((entry) => entry.key !== item.key)]);
        setError(null);
        window.setTimeout(() => dismissTask(task.id), 1200);
      } catch (uploadError) {
        patchTask(task.id, { phase: "error", error: messageOf(uploadError) });
      } finally {
        controllers.current.delete(task.id);
      }
    },
    [dismissTask, patchTask, storageId],
  );

  const startUpload = useCallback(
    async (incoming: FileList | File[] | null) => {
      try {
        if (!incoming) return;
        const selected = Array.from(incoming);
        if (selected.length === 0) return;

        const maxFileBytes = limitsRef.current.maxFileBytes;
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
            file,
            name: file.name,
            size: file.size,
            progress: 0,
            phase: "waiting" as TaskPhase,
          },
        }));

        setTasks((previous) => [...queue.map((entry) => entry.task), ...previous].slice(0, 12));

        const pending = [...queue];
        const workers = Array.from({ length: Math.min(MAX_PARALLEL, pending.length) }, async () => {
          for (;;) {
            const next = pending.shift();
            if (!next) return;
            await uploadOne(next.task);
          }
        });

        await Promise.all(workers);
        await refresh();
      } catch (uploadError) {
        console.error("[RStore] 上传任务创建失败", uploadError);
        setError(messageOf(uploadError));
      }
    },
    [refresh, uploadOne],
  );

  const cancelTask = useCallback((id: string) => {
    controllers.current.get(id)?.abort();
  }, []);

  const retryTask = useCallback(
    (id: string) => {
      const task = tasks.find((entry) => entry.id === id);
      if (!task) return;
      void uploadOne({ ...task, progress: 0, phase: "waiting", error: undefined });
    },
    [tasks, uploadOne],
  );

  const deleteFile = useCallback(
    async (key: string) => {
      setDeletingKey(key);
      try {
        await removeFile(key, storageId);
        setFiles((previous) => previous.filter((file) => file.key !== key));
        setError(null);
        pushToast("success", "文件已删除");
      } catch (deleteError) {
        setError(messageOf(deleteError));
      } finally {
        setDeletingKey(null);
      }
    },
    [pushToast],
  );

  const rename = useCallback(
    async (key: string, name: string) => {
      const { file } = await renameFile(key, name, storageId);
      setFiles((previous) => previous.map((entry) => (entry.key === key ? file : entry)));
      pushToast("success", "已重命名");
      return file;
    },
    [pushToast],
  );

  const batchDelete = useCallback(
    async (keys: string[]) => {
      const result = await batchDeleteFiles(keys, storageId);
      const deleted = new Set(result.deleted);
      setFiles((previous) => previous.filter((file) => !deleted.has(file.key)));
      if (result.failed.length > 0) {
        pushToast("error", `${result.deleted.length} 个已删除，${result.failed.length} 个失败`);
      } else {
        pushToast("success", `已删除 ${result.deleted.length} 个文件`);
      }
      return result;
    },
    [pushToast],
  );

  const applyLimits = useCallback((settings: FileLimits) => {
    setLimits(settings);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    files,
    limits,
    loading,
    loadingMore,
    error,
    tasks,
    deletingKey,
    nextCursor,
    toasts,
    refresh,
    retry,
    loadMore,
    startUpload,
    cancelTask,
    retryTask,
    dismissTask,
    deleteFile,
    rename,
    batchDelete,
    applyLimits,
    clearError,
    pushToast,
    dismissToast,
  };
}
