"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createShareLink } from "@/lib/api/files";
import { messageOf } from "@/lib/api/http";
import { ZIP_MAX_BYTES, type FileItem, type SortKey } from "@/lib/contracts";
import { downloadAsZip, selectedTotalBytes } from "@/lib/download/zip";
import { filterFiles, sortFiles, type KindFilter } from "@/lib/utils/file-view";
import { useFileLibrary } from "@/components/file-manager/useFileLibrary";

export type ViewMode = "list" | "grid";
export type InspectorMode = { kind: "file"; key: string } | null;

/** 工作台状态：数据 hook 之上管理选择、筛选、视图与检查器 */
export function useWorkbench(storageId?: string) {
  const library = useFileLibrary(storageId);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");
  const [kind, setKind] = useState<KindFilter>("all");
  const [view, setView] = useState<ViewMode>("list");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [inspector, setInspector] = useState<InspectorMode>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const lastSelected = useRef<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const visible = useMemo(
    () => sortFiles(filterFiles(library.files, { search, kind }), sort),
    [kind, library.files, search, sort],
  );

  const selectedFiles = useMemo(
    () => library.files.filter((file) => selected.has(file.key)),
    [library.files, selected],
  );

  const activeFile = useMemo(() => {
    if (inspector?.kind !== "file") return null;
    return library.files.find((file) => file.key === inspector.key) ?? null;
  }, [inspector, library.files]);

  const toggleSelect = useCallback(
    (key: string, options: { range?: boolean; additive?: boolean } = {}) => {
      setSelected((previous) => {
        const next = new Set(options.additive ? previous : []);
        if (options.range && lastSelected.current) {
          const from = visible.findIndex((file) => file.key === lastSelected.current);
          const to = visible.findIndex((file) => file.key === key);
          if (from >= 0 && to >= 0) {
            for (let index = Math.min(from, to); index <= Math.max(from, to); index += 1) {
              next.add(visible[index].key);
            }
            lastSelected.current = key;
            return next;
          }
        }
        if (next.has(key)) next.delete(key);
        else next.add(key);
        lastSelected.current = key;
        return next;
      });
    },
    [visible],
  );

  const selectAll = useCallback(
    () => setSelected(new Set(visible.map((file) => file.key))),
    [visible],
  );
  const clearSelection = useCallback(() => setSelected(new Set()), []);
  const activate = useCallback((file: FileItem | null) => {
    setInspector(file ? { kind: "file", key: file.key } : null);
  }, []);

  const copyLink = useCallback(
    (file: FileItem) => {
      void createShareLink(file.key, { storage: storageId })
        .then(({ url }) => navigator.clipboard.writeText(url))
        .then(() => library.pushToast("success", "分享链接已复制（7 天有效）"))
        .catch((error: unknown) => library.pushToast("error", messageOf(error)));
    },
    [library, storageId],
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

  const removeSelected = useCallback(async () => {
    setBusy(true);
    try {
      await library.batchDelete([...selected]);
      setSelected(new Set());
      setConfirming(false);
    } catch (error) {
      library.pushToast("error", messageOf(error));
    } finally {
      setBusy(false);
    }
  }, [library, selected]);

  const removeFile = useCallback(
    async (key: string) => {
      await library.deleteFile(key);
      if (inspector?.kind === "file" && inspector.key === key) setInspector(null);
    },
    [inspector, library],
  );

  const renameFile = useCallback(
    async (key: string, name: string) => {
      await library.rename(key, name);
    },
    [library, storageId],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (event.key === "Escape") {
        if (inspector) setInspector(null);
        else if (selected.size > 0) setSelected(new Set());
        return;
      }
      if (
        (event.key === "Delete" || event.key === "Backspace") &&
        selected.size > 0 &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLTextAreaElement)
      ) {
        event.preventDefault();
        setConfirming(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inspector, selected]);

  return {
    library,
    search,
    setSearch,
    searchRef,
    sort,
    setSort,
    kind,
    setKind,
    view,
    setView,
    visible,
    selected,
    selectedFiles,
    toggleSelect,
    selectAll,
    clearSelection,
    activeFile,
    inspector,
    setInspector,
    activate,
    copyLink,
    zipSelected,
    removeSelected,
    removeFile,
    renameFile,
    confirming,
    setConfirming,
    busy,
  };
}
