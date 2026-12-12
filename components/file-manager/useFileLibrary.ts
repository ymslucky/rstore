"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  completeUpload,
  listFiles,
  removeFile,
  requestUpload,
  uploadFileViaServer,
} from "@/lib/api/files";
import { messageOf } from "@/lib/api/http";
import {
  DEFAULT_SETTINGS,
  type FileItem,
  type FileLimits,
} from "@/lib/contracts";
import { putToPresignedUrl } from "@/lib/upload/put";
import { uploadFile, type UploadDeps } from "@/lib/upload/uploader";
import { createId } from "@/lib/utils/id";

const MAX_PARALLEL = 3;

export type TaskPhase = "waiting" | "uploading" | "saving" | "error";

export type UploadTask = {
  id: string;
  name: string;
  size: number;
  progress: number;
  phase: TaskPhase;
  error?: string;
};

const uploadDeps: UploadDeps = {
  presign(file) {
    return requestUpload({ name: file.name, size: file.size, type: file.type });
  },
  put(file, ticket, onProgress) {
    return putToPresignedUrl({
      url: ticket.url,
      file,
      contentType: ticket.contentType,
      onProgress,
    });
  },
  async complete(file, ticket) {
    const { file: item } = await completeUpload({
      key: ticket.key,
      name: file.name,
      size: file.size,
      type: ticket.contentType,
    });
    return item;
  },
  async proxy(file) {
    const { file: item } = await uploadFileViaServer(file);
    return item;
  },
};

/**
 * 文件库状态与操作：列表、上传队列、删除、设置。
 * 上传协议的编排在 lib/upload/uploader.ts，这里只负责 UI 状态与进度。
 */
export function useFileLibrary() {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [limits, setLimits] = useState<FileLimits>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const limitsRef = useRef(limits);
  limitsRef.current = limits;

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

  const uploadOne = useCallback(
    async (task: UploadTask, file: File) => {
      try {
        patchTask(task.id, { phase: "uploading", progress: 3 });
        const item = await uploadFile(
          file,
          uploadDeps,
          { maxProxyBytes: limitsRef.current.maxProxyBytes },
          (percent) =>
            patchTask(task.id, {
              progress: Math.min(92, Math.max(3, Math.round(percent * 0.9))),
            }),
        );
        patchTask(task.id, { phase: "saving", progress: 100 });
        setFiles((previous) => [item, ...previous.filter((entry) => entry.key !== item.key)]);
        setError(null);
        window.setTimeout(() => dismissTask(task.id), 1200);
      } catch (uploadError) {
        patchTask(task.id, { phase: "error", error: messageOf(uploadError) });
      }
    },
    [dismissTask, patchTask],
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
      } catch (uploadError) {
        console.error("[RStore] 上传任务创建失败", uploadError);
        setError(messageOf(uploadError));
      }
    },
    [refresh, uploadOne],
  );

  const deleteFile = useCallback(async (key: string) => {
    setDeletingKey(key);
    try {
      await removeFile(key);
      setFiles((previous) => previous.filter((file) => file.key !== key));
      setError(null);
    } catch (deleteError) {
      setError(messageOf(deleteError));
    } finally {
      setDeletingKey(null);
    }
  }, []);

  const applyLimits = useCallback((settings: FileLimits) => {
    setLimits(settings);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    files,
    limits,
    loading,
    error,
    tasks,
    deletingKey,
    refresh,
    retry,
    dismissTask,
    startUpload,
    deleteFile,
    applyLimits,
    clearError,
  };
}
