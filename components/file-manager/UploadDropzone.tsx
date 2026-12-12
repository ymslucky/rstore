"use client";

import { useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";

import { IconUpload } from "@/components/icons";
import { cn } from "@/lib/utils/cn";

/** 上传投放区：点击选择或拖拽，交给上层处理文件队列 */
export function UploadDropzone({
  maxFileMb,
  onFiles,
}: {
  maxFileMb: number;
  onFiles: (files: FileList | File[]) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) onFiles(event.target.files);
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
    onFiles(event.dataTransfer.files);
  };

  return (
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
          支持多选，单个文件不超过 {maxFileMb} MB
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
    </section>
  );
}
