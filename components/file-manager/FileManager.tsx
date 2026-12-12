"use client";

import { useState } from "react";

import { FileList } from "./FileList";
import { SettingsDialog } from "./SettingsDialog";
import { UploadDropzone } from "./UploadDropzone";
import { UploadQueue } from "./UploadQueue";
import { useFileLibrary } from "./useFileLibrary";

/**
 * 文件库页面主体：只做组合，状态在 useFileLibrary，展示拆到子组件。
 */
export function FileManager() {
  const library = useFileLibrary();
  const [settingsOpen, setSettingsOpen] = useState(false);

  const maxFileMb = Math.round(library.limits.maxFileBytes / 1024 / 1024);

  return (
    <>
      <UploadDropzone
        maxFileMb={maxFileMb}
        onFiles={(files) => {
          void library.startUpload(files);
        }}
      />
      <UploadQueue tasks={library.tasks} onDismiss={library.dismissTask} />
      <FileList
        files={library.files}
        loading={library.loading}
        error={library.error}
        deletingKey={library.deletingKey}
        onRefresh={() => void library.refresh()}
        onRetry={() => void library.retry()}
        onDelete={library.deleteFile}
        onDismissError={library.clearError}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      {settingsOpen && (
        <SettingsDialog
          initial={library.limits}
          onClose={() => setSettingsOpen(false)}
          onSaved={(settings) => {
            library.applyLimits(settings);
            setSettingsOpen(false);
            void library.refresh();
          }}
        />
      )}
    </>
  );
}
