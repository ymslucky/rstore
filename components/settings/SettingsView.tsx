"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { messageOf, request } from "@/lib/api/http";
import { getSettings, updateSettings } from "@/lib/api/settings";
import { saveSession, clearSession } from "@/lib/auth/token";
import { SETTINGS_BOUNDS, type AppSettings } from "@/lib/contracts";
import { StoragesSection } from "./StoragesSection";

type Session = { token: string; expiresAt: number };

const LIMIT_FIELDS = [
  { key: "maxFileMb", label: "本地存储默认上限", unit: "MB", hint: "1–25；S3 在存储里单独配置" },
  { key: "proxyMb", label: "服务端中转上限", unit: "MB", hint: "0–5，0 表示关闭" },
  { key: "maxList", label: "每页加载数量", unit: "个", hint: "1–500" },
  { key: "ttl", label: "上传链接有效期", unit: "秒", hint: "60–3600" },
] as const;

type LimitForm = Record<(typeof LIMIT_FIELDS)[number]["key"], string>;

function toForm(settings: AppSettings): LimitForm {
  return {
    maxFileMb: String(Math.round(settings.maxFileBytes / 1024 / 1024)),
    proxyMb: String(Math.round(settings.maxProxyBytes / 1024 / 1024)),
    maxList: String(settings.maxList),
    ttl: String(settings.uploadUrlTtlSeconds),
  };
}

function parseForm(form: LimitForm): AppSettings {
  const maxFileMb = Number(form.maxFileMb);
  const proxyMb = Number(form.proxyMb);
  const maxList = Number(form.maxList);
  const ttl = Number(form.ttl);
  if (![maxFileMb, proxyMb, maxList, ttl].every((value) => Number.isInteger(value))) {
    throw new Error("请填写整数。");
  }
  if (
    maxFileMb * 1024 * 1024 < SETTINGS_BOUNDS.maxFileBytes.min ||
    maxFileMb * 1024 * 1024 > SETTINGS_BOUNDS.maxFileBytes.max ||
    proxyMb < 0 ||
    proxyMb > SETTINGS_BOUNDS.maxProxyBytes.max / 1024 / 1024 ||
    (proxyMb > 0 && proxyMb > maxFileMb) ||
    maxList < SETTINGS_BOUNDS.maxList.min ||
    maxList > SETTINGS_BOUNDS.maxList.max ||
    ttl < SETTINGS_BOUNDS.uploadUrlTtlSeconds.min ||
    ttl > SETTINGS_BOUNDS.uploadUrlTtlSeconds.max
  ) {
    throw new Error("数值超出允许范围。");
  }
  return {
    maxFileBytes: maxFileMb * 1024 * 1024,
    maxProxyBytes: proxyMb * 1024 * 1024,
    maxList,
    uploadUrlTtlSeconds: ttl,
  };
}

/** 独立设置页：访问密码 + 上传与列表参数 */
export function SettingsView() {
  const [form, setForm] = useState<LimitForm | null>(null);
  const [limitsBusy, setLimitsBusy] = useState(false);
  const [limitsMessage, setLimitsMessage] = useState<string | null>(null);
  const [limitsError, setLimitsError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    getSettings()
      .then((response) => setForm(toForm(response.settings)))
      .catch((error: unknown) => setLimitsError(messageOf(error)));
  }, []);

  const saveLimits = useCallback(async () => {
    if (!form) return;
    setLimitsBusy(true);
    setLimitsError(null);
    setLimitsMessage(null);
    try {
      const settings = parseForm(form);
      const response = await updateSettings(settings);
      setForm(toForm(response.settings));
      setLimitsMessage("已保存");
    } catch (error) {
      setLimitsError(messageOf(error));
    } finally {
      setLimitsBusy(false);
    }
  }, [form]);

  const changePassword = useCallback(async () => {
    setPasswordBusy(true);
    setPasswordError(null);
    setPasswordMessage(null);
    try {
      if (newPassword.length < 8) throw new Error("新密码至少需要 8 个字符。");
      if (newPassword !== confirmPassword) throw new Error("两次输入的新密码不一致。");
      const session = await request<Session>("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      saveSession(session.token, session.expiresAt);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage("密码已更新，其他设备需要重新登录");
    } catch (error) {
      setPasswordError(messageOf(error));
    } finally {
      setPasswordBusy(false);
    }
  }, [confirmPassword, currentPassword, newPassword]);

  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-8">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/" prefetch={false} className="font-mono text-xs text-ink-muted hover:text-ink">
            ← 返回文件库
          </Link>
          <h1 className="mt-2 font-display text-2xl text-ink">设置</h1>
        </div>
        <button
          type="button"
          onClick={() => {
            clearSession();
            window.location.href = "/";
          }}
          className="rounded-md border border-line px-3 py-1.5 text-xs text-ink-soft hover:bg-raise"
        >
          退出登录
        </button>
      </div>

      <section className="mt-6 rounded-panel border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold text-ink">访问密码</h2>
        <p className="mt-1 text-xs text-ink-muted">密码保存在应用内，修改后其他设备需要重新登录。</p>
        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="text-xs text-ink-soft">当前密码</span>
            <input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              className="mt-1 w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-brand"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs text-ink-soft">新密码</span>
              <input
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                className="mt-1 w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-brand"
              />
            </label>
            <label className="block">
              <span className="text-xs text-ink-soft">确认新密码</span>
              <input
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="mt-1 w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-brand"
              />
            </label>
          </div>
        </div>
        {passwordError && <p className="mt-3 text-xs text-danger">{passwordError}</p>}
        {passwordMessage && <p className="mt-3 text-xs text-brand-deep">{passwordMessage}</p>}
        <button
          type="button"
          onClick={() => void changePassword()}
          disabled={passwordBusy}
          className="mt-4 rounded-md bg-brand px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
        >
          {passwordBusy ? "保存中…" : "修改密码"}
        </button>
      </section>

      <StoragesSection />

      <section className="mt-4 rounded-panel border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold text-ink">上传与列表</h2>
        <p className="mt-1 text-xs text-ink-muted">保存后对所有访问者生效。</p>
        {form === null ? (
          <p className="mt-4 text-xs text-ink-muted">加载中…</p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {LIMIT_FIELDS.map((field) => (
              <label key={field.key} className="block">
                <span className="flex items-baseline justify-between text-xs text-ink-soft">
                  <span>{field.label}</span>
                  <span className="text-[10px] text-ink-muted">{field.hint}</span>
                </span>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="number"
                    value={form[field.key]}
                    onChange={(event) =>
                      setForm((previous) =>
                        previous ? { ...previous, [field.key]: event.target.value } : previous,
                      )
                    }
                    className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                  <span className="text-[10px] text-ink-muted">{field.unit}</span>
                </div>
              </label>
            ))}
          </div>
        )}
        {limitsError && <p className="mt-3 text-xs text-danger">{limitsError}</p>}
        {limitsMessage && <p className="mt-3 text-xs text-brand-deep">{limitsMessage}</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => form && setForm(toForm({ maxFileBytes: 24 * 1024 * 1024, maxProxyBytes: 4 * 1024 * 1024, maxList: 200, uploadUrlTtlSeconds: 600 }))}
            className="rounded-md border border-line px-3 py-2 text-xs text-ink-soft hover:bg-raise"
          >
            恢复默认
          </button>
          <button
            type="button"
            onClick={() => void saveLimits()}
            disabled={limitsBusy || form === null}
            className="rounded-md bg-brand px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
          >
            {limitsBusy ? "保存中…" : "保存"}
          </button>
        </div>
      </section>
    </div>
  );
}
