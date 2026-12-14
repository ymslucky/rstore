/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useState } from "react";

import { readToken, saveSession, clearSession } from "@/lib/auth/token";
import { messageOf } from "@/lib/api/http";

type Mode = "loading" | "setup" | "locked" | "unlocked";

type AuthResponse = { token: string; expiresAt: number };

async function postJson(url: string, body: unknown): Promise<AuthResponse> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as
    | { error?: { code?: string; message?: string } }
    | null;
  if (!response.ok) {
    const error = new Error(data?.error?.message ?? "操作失败，请重试。") as Error & {
      code?: string;
    };
    error.code = data?.error?.code;
    throw error;
  }
  return data as AuthResponse;
}

/** 会话门禁：未设置密码时引导初始化，未登录时要求登录 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>("loading");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [legacy, setLegacy] = useState("");
  const [needLegacy, setNeedLegacy] = useState(false);
  const [legacyRequired, setLegacyRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const token = readToken();
    try {
      const response = await fetch("/api/auth/status", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: "no-store",
      });
      const status = (await response.json()) as {
        hasPassword: boolean;
        authenticated: boolean;
      };
      if (!status.hasPassword) setMode("setup");
      else setMode(status.authenticated ? "unlocked" : "locked");
    } catch {
      setMode("locked");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onUnauthorized = () => {
      clearSession();
      setMode("locked");
    };
    window.addEventListener("rstore:unauthorized", onUnauthorized);
    return () => window.removeEventListener("rstore:unauthorized", onUnauthorized);
  }, [refresh]);

  const finish = useCallback(async (session: AuthResponse) => {
    saveSession(session.token, session.expiresAt);
    // 立即验证令牌可用，避免出现「登录成功但刷新又要求登录」
    const response = await fetch("/api/auth/status", {
      headers: { Authorization: `Bearer ${session.token}` },
      cache: "no-store",
    });
    const status = (await response.json()) as { authenticated: boolean };
    if (!status.authenticated) throw new Error("登录状态未能保存，请重试。");
    setPassword("");
    setConfirm("");
    setMode("unlocked");
  }, []);

  const submit = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === "setup") {
        if (password !== confirm) throw new Error("两次输入的密码不一致。");
        const session = await postJson("/api/auth/setup", {
          password,
          ...(legacy ? { legacyPassword: legacy } : {}),
        });
        await finish(session);
      } else if (mode === "locked") {
        const session = await postJson("/api/auth/login", { password });
        await finish(session);
      }
    } catch (submitError) {
      const code = (submitError as Error & { code?: string }).code;
      if (code === "LEGACY_PASSWORD_REQUIRED") setNeedLegacy(true);
      setError(messageOf(submitError));
    } finally {
      setBusy(false);
    }
  }, [confirm, finish, legacy, mode, password]);

  if (mode === "loading") {
    return <div className="grid h-dvh place-items-center text-sm text-ink-muted">加载中…</div>;
  }

  if (mode === "unlocked") return <>{children}</>;

  const setup = mode === "setup";
  return (
    <div className="grid h-dvh place-items-center bg-canvas p-6">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (password.trim()) void submit();
        }}
        className="w-full max-w-sm rounded-panel border border-line bg-surface p-6 shadow-float"
      >
        <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">RStore</p>
        <h1 className="mt-1 text-lg font-semibold text-ink">
          {setup ? "设置访问密码" : "输入访问密码"}
        </h1>
        <p className="mt-1 text-xs leading-5 text-ink-muted">
          {setup ? "密码保存在应用内，之后可在「设置」页修改。" : "此空间仅授权成员可访问。"}
        </p>

        {(needLegacy || legacyRequired) && (
          <input
            type="password"
            value={legacy}
            onChange={(event) => setLegacy(event.target.value)}
            placeholder="当前环境变量中的旧密码"
            aria-label="旧密码"
            className="mt-4 w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-brand"
          />
        )}
        <input
          autoFocus
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={setup ? "新密码（至少 8 位）" : "访问密码"}
          aria-label="访问密码"
          className="mt-4 w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-brand"
        />
        {setup && (
          <input
            type="password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            placeholder="再输一次"
            aria-label="确认密码"
            className="mt-2 w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-brand"
          />
        )}
        {error && <p className="mt-2 text-xs text-danger">{error}</p>}
        <button
          type="submit"
          disabled={busy || password.trim().length === 0}
          className="mt-4 w-full rounded-md bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {busy ? "处理中…" : setup ? "设置并进入" : "进入"}
        </button>
      </form>
    </div>
  );
}
