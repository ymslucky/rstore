"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { IconClose } from "@/components/icons";
import {
  SETTINGS_BOUNDS,
  type AppSettings,
  type FileLimits,
} from "@/lib/contracts";
import { messageOf } from "@/lib/api/http";
import { updateSettings } from "@/lib/api/settings";

const BYTES_PER_MB = 1024 * 1024;

function toMb(bytes: number): string {
  return String(Math.round((bytes / BYTES_PER_MB) * 10) / 10);
}

function parseInteger(value: string): number | null {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || !Number.isInteger(numeric)) return null;
  return numeric;
}

function inBounds(value: number, bounds: { min: number; max: number }): boolean {
  return value >= bounds.min && value <= bounds.max;
}

export function SettingsDialog({
  initial,
  onClose,
  onSaved,
}: {
  initial: FileLimits;
  onClose: () => void;
  onSaved: (settings: AppSettings) => void;
}) {
  const [maxFileMb, setMaxFileMb] = useState(() => toMb(initial.maxFileBytes));
  const [maxProxyMb, setMaxProxyMb] = useState(() => toMb(initial.maxProxyBytes));
  const [maxList, setMaxList] = useState(() => String(initial.maxList));
  const [ttl, setTtl] = useState(() => String(initial.uploadUrlTtlSeconds));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    panelRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, []);

  const submit = useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (saving) return;

      const fileMb = parseInteger(maxFileMb);
      const proxyMb = parseInteger(maxProxyMb);
      const listCount = parseInteger(maxList);
      const ttlSeconds = parseInteger(ttl);

      const fileBytes = fileMb === null ? null : fileMb * BYTES_PER_MB;
      const proxyBytes = proxyMb === null ? null : proxyMb * BYTES_PER_MB;

      if (
        fileMb === null ||
        proxyMb === null ||
        listCount === null ||
        ttlSeconds === null ||
        fileBytes === null ||
        proxyBytes === null
      ) {
        setError("请填写整数。");
        return;
      }
      if (!inBounds(fileBytes, SETTINGS_BOUNDS.maxFileBytes)) {
        setError(
          `直传上限需要在 ${SETTINGS_BOUNDS.maxFileBytes.min / BYTES_PER_MB}–${
            SETTINGS_BOUNDS.maxFileBytes.max / BYTES_PER_MB
          } MB 之间。`,
        );
        return;
      }
      if (!inBounds(proxyBytes, SETTINGS_BOUNDS.maxProxyBytes)) {
        setError(
          `中转上限需要在 0–${SETTINGS_BOUNDS.maxProxyBytes.max / BYTES_PER_MB} MB 之间。`,
        );
        return;
      }
      if (proxyBytes !== 0 && proxyBytes > fileBytes) {
        setError("中转上限不能大于直传上限。");
        return;
      }
      if (!inBounds(listCount, SETTINGS_BOUNDS.maxList)) {
        setError(
          `列表上限需要在 ${SETTINGS_BOUNDS.maxList.min}–${SETTINGS_BOUNDS.maxList.max} 之间。`,
        );
        return;
      }
      if (!inBounds(ttlSeconds, SETTINGS_BOUNDS.uploadUrlTtlSeconds)) {
        setError(
          `链接有效期需要在 ${SETTINGS_BOUNDS.uploadUrlTtlSeconds.min}–${SETTINGS_BOUNDS.uploadUrlTtlSeconds.max} 秒之间。`,
        );
        return;
      }

      setSaving(true);
      setError(null);
      try {
        const { settings } = await updateSettings({
          maxFileBytes: fileBytes,
          maxProxyBytes: proxyBytes,
          maxList: listCount,
          uploadUrlTtlSeconds: ttlSeconds,
        });
        onSaved(settings);
      } catch (saveError) {
        setError(messageOf(saveError));
      } finally {
        setSaving(false);
      }
    },
    [maxFileMb, maxList, maxProxyMb, onSaved, saving, ttl],
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 px-4 py-8"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="w-full max-w-md rounded-card border border-line bg-surface p-6 shadow-lift"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="settings-title" className="font-display text-xl text-ink">
              设置
            </h2>
            <p className="mt-1 text-sm leading-6 text-ink-soft">
              保存后立即生效，对所有访问者生效。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="grid size-8 shrink-0 place-items-center rounded-full text-ink-muted transition-colors hover:bg-paper-deep hover:text-ink"
          >
            <IconClose className="size-4" />
          </button>
        </div>

        <form className="mt-6 space-y-4" onSubmit={submit}>
          <Field
            id="settings-max-file"
            label="单个文件上传上限"
            hint="1–25 MB，直传单文件大小"
            suffix="MB"
            value={maxFileMb}
            disabled={saving}
            onChange={setMaxFileMb}
          />
          <Field
            id="settings-max-proxy"
            label="服务端中转上限"
            hint="0–5 MB；填 0 表示关闭中转兜底"
            suffix="MB"
            value={maxProxyMb}
            disabled={saving}
            onChange={setMaxProxyMb}
          />
          <Field
            id="settings-max-list"
            label="列表最多展示"
            hint="1–500 条"
            suffix="条"
            value={maxList}
            disabled={saving}
            onChange={setMaxList}
          />
          <Field
            id="settings-ttl"
            label="上传链接有效期"
            hint="60–3600 秒"
            suffix="秒"
            value={ttl}
            disabled={saving}
            onChange={setTtl}
          />

          {error && (
            <p className="rounded-[12px] bg-accent-soft/70 px-3 py-2 text-sm leading-6 text-accent-deep">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-full px-4 py-2 text-sm text-ink-muted transition-colors hover:bg-paper hover:text-ink disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-deep disabled:opacity-60"
            >
              {saving ? "保存中" : "保存"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  suffix,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  suffix: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="flex items-baseline justify-between gap-3 text-sm text-ink">
        <span>{label}</span>
        <span className="text-xs text-ink-muted">{hint}</span>
      </label>
      <div className="mt-1.5 flex items-center gap-2">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          required
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="w-full rounded-[10px] border border-line bg-paper px-3 py-2 text-sm text-ink outline-none transition-colors focus:border-accent focus:bg-surface disabled:opacity-60"
        />
        <span className="shrink-0 text-xs text-ink-muted">{suffix}</span>
      </div>
    </div>
  );
}
