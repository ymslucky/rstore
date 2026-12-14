/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useState } from "react";

import { getStorages, removeStorage, saveStorage, testStorage } from "@/lib/api/storages";
import { messageOf } from "@/lib/api/http";
import { DEFAULT_S3_MAX_FILE_BYTES, type StorageSummary } from "@/lib/contracts";

type StorageForm = {
  id?: string;
  name: string;
  maxFileMb: string;
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
};

const EMPTY_FORM: StorageForm = {
  name: "",
  maxFileMb: "",
  endpoint: "",
  region: "auto",
  bucket: "",
  accessKeyId: "",
  secretAccessKey: "",
  forcePathStyle: true,
};

/** 存储管理：内置 Blob + 任意 S3 兼容端点，密钥不回显 */
export function StoragesSection() {
  const [storages, setStorages] = useState<StorageSummary[]>([]);
  const [form, setForm] = useState<StorageForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await getStorages();
      setStorages(response.storages);
    } catch (loadError) {
      setError(messageOf(loadError));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const edit = (storage: StorageSummary) => {
    setError(null);
    setMessage(null);
    setConfirmingDelete(null);
    setForm({
      id: storage.id,
      name: storage.name,
      maxFileMb: storage.maxFileBytes ? String(Math.round(storage.maxFileBytes / 1024 / 1024)) : "",
      endpoint: storage.s3?.endpoint ?? "",
      region: storage.s3?.region ?? "auto",
      bucket: storage.s3?.bucket ?? "",
      accessKeyId: storage.s3 ? "" : "",
      secretAccessKey: "",
      forcePathStyle: storage.s3?.forcePathStyle ?? true,
    });
  };

  const editingBuiltin = form?.id === "blob";
  const maxFileBytes = form
    ? form.maxFileMb.trim() === ""
      ? null
      : Math.round(Number(form.maxFileMb) * 1024 * 1024)
    : null;
  const save = async () => {
    if (!form) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      if (editingBuiltin) {
        const response = await saveStorage({
          id: "blob",
          name: form.name,
          kind: "blob",
          maxFileBytes,
        });
        setStorages(response.storages);
        setForm(null);
        setMessage("已保存");
        return;
      }
      const response = await saveStorage({
        id: form.id,
        name: form.name,
        kind: "s3",
        maxFileBytes,
        s3: {
          endpoint: form.endpoint,
          region: form.region,
          bucket: form.bucket,
          accessKeyId: form.accessKeyId,
          ...(form.secretAccessKey ? { secretAccessKey: form.secretAccessKey } : {}),
          forcePathStyle: form.forcePathStyle,
        },
      });
      setStorages(response.storages);
      setForm(null);
      setMessage("已保存，返回文件库即可在侧栏看到该存储");
    } catch (saveError) {
      setError(messageOf(saveError));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const response = await removeStorage(id);
      setStorages(response.storages);
      setConfirmingDelete(null);
      setMessage("已删除存储（其中的文件不会被删除）");
    } catch (removeError) {
      setError(messageOf(removeError));
    } finally {
      setBusy(false);
    }
  };

  const test = async (id: string) => {
    setTesting(id);
    setError(null);
    setMessage(null);
    try {
      const result = await testStorage(id);
      if (result.ok) setMessage(`连接正常，可列出 ${result.objects ?? 0} 个对象`);
      else setError(`连接失败：${result.message}`);
    } catch (testError) {
      setError(messageOf(testError));
    } finally {
      setTesting(null);
    }
  };

  return (
    <section className="mt-4 rounded-panel border border-line bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">存储</h2>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            每个存储会作为侧栏根节点出现，可同时使用。内置本地存储不可删除；S3 支持 B2、AWS、R2、MinIO、COS、OSS 等兼容接口。瀏览器直传还要求存储桶 CORS 允许本站 Origin 的 PUT 请求；「测试连接」只验证服务端访问。
          </p>
        </div>
        {form === null && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setMessage(null);
              setConfirmingDelete(null);
              setForm({ ...EMPTY_FORM });
            }}
            className="shrink-0 rounded-md border border-line px-3 py-1.5 text-xs text-ink-soft hover:bg-raise"
          >
            添加 S3 存储
          </button>
        )}
      </div>

      <ul className="mt-4 divide-y divide-line">
        {storages.map((storage) => (
          <li key={storage.id} className="flex flex-wrap items-center gap-2 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-ink">
                {storage.name}
                <span className="ml-2 rounded bg-raise px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                  {storage.builtin ? "内置" : "S3"}
                </span>
              </p>
              {storage.s3 && (
                <p className="truncate font-mono text-[11px] text-ink-muted">
                  {storage.s3.bucket} @ {storage.s3.endpoint.replace(/^https:\/\//, "")}
                </p>
              )}
              <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                单文件上限：
                {storage.maxFileBytes
                  ? `${Math.round(storage.maxFileBytes / 1024 / 1024)} MB`
                  : storage.builtin
                    ? "跟随全局设置"
                    : `${Math.round(DEFAULT_S3_MAX_FILE_BYTES / 1024 / 1024)} MB（默认）`}
              </p>
            </div>
            {storage.s3 && (
              <button
                type="button"
                onClick={() => void test(storage.id)}
                disabled={testing === storage.id}
                className="rounded-md border border-line px-2.5 py-1.5 text-xs text-ink-soft hover:bg-raise disabled:opacity-60"
              >
                {testing === storage.id ? "测试中…" : "测试连接"}
              </button>
            )}
            <button
              type="button"
              onClick={() => edit(storage)}
              className="rounded-md border border-line px-2.5 py-1.5 text-xs text-ink-soft hover:bg-raise"
            >
              编辑
            </button>
            {!storage.builtin && (
              confirmingDelete === storage.id ? (
                <span className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void remove(storage.id)}
                    disabled={busy}
                    className="rounded-md bg-danger px-2.5 py-1.5 text-xs text-white disabled:opacity-60"
                  >
                    确认删除
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(null)}
                    className="rounded-md px-2 py-1.5 text-xs text-ink-muted hover:bg-raise"
                  >
                    取消
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(storage.id)}
                  className="rounded-md px-2.5 py-1.5 text-xs text-danger hover:bg-danger-soft"
                >
                  删除
                </button>
              )
            )}
          </li>
        ))}
      </ul>

      {form && (
        <div className="mt-4 rounded-md border border-line bg-canvas p-4">
          <p className="text-xs font-medium text-ink">
            {form.id ? "编辑存储" : "添加 S3 存储"}
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs text-ink-soft">显示名称</span>
              <input
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="例如：素材库"
                className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
              />
            </label>
            <label className="block">
              <span className="text-xs text-ink-soft">单文件上限</span>
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={form.maxFileMb}
                  onChange={(event) => setForm({ ...form, maxFileMb: event.target.value })}
                  placeholder={
                    editingBuiltin
                      ? "留空跟随全局设置"
                      : `留空使用默认 ${Math.round(DEFAULT_S3_MAX_FILE_BYTES / 1024 / 1024)} MB`
                  }
                  className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                />
                <span className="text-[10px] text-ink-muted">MB</span>
              </div>
            </label>
            {!editingBuiltin && (
              <>
                <label className="block">
                  <span className="text-xs text-ink-soft">Endpoint</span>
              <input
                value={form.endpoint}
                onChange={(event) => setForm({ ...form, endpoint: event.target.value })}
                placeholder="https://s3.us-west-004.backblazeb2.com"
                className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
              />
            </label>
            <label className="block">
              <span className="text-xs text-ink-soft">Region</span>
              <input
                value={form.region}
                onChange={(event) => setForm({ ...form, region: event.target.value })}
                placeholder="例如 us-west-004"
                className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
              />
            </label>
            <label className="block">
              <span className="text-xs text-ink-soft">Bucket</span>
              <input
                value={form.bucket}
                onChange={(event) => setForm({ ...form, bucket: event.target.value })}
                className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
              />
            </label>
                <label className="block">
                  <span className="text-xs text-ink-soft">Access Key ID</span>
                  <input
                    value={form.accessKeyId}
                    onChange={(event) => setForm({ ...form, accessKeyId: event.target.value })}
                    placeholder={form.id ? "留空表示保留原 Access Key" : ""}
                    autoComplete="off"
                    className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-ink-soft">Secret Access Key</span>
                  <input
                    type="password"
                    value={form.secretAccessKey}
                    onChange={(event) => setForm({ ...form, secretAccessKey: event.target.value })}
                    placeholder={form.id ? "留空表示保留原密钥" : ""}
                    autoComplete="new-password"
                    className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
              </>
            )}
          </div>
          {!editingBuiltin && (
            <label className="mt-3 flex items-center gap-2 text-xs text-ink-soft">
              <input
                type="checkbox"
                checked={form.forcePathStyle}
                onChange={(event) => setForm({ ...form, forcePathStyle: event.target.checked })}
              />
              使用 path-style 访问（MinIO/R2/COS/OSS 通常需要）
            </label>
          )}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy}
              className="rounded-md bg-brand px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
            >
              {busy ? "保存中…" : "保存存储"}
            </button>
            <button
              type="button"
              onClick={() => setForm(null)}
              className="rounded-md border border-line px-3 py-2 text-xs text-ink-soft hover:bg-raise"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {error && <p className="mt-3 text-xs text-danger">{error}</p>}
      {message && <p className="mt-3 text-xs text-brand-deep">{message}</p>}
    </section>
  );
}
