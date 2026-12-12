"use client";

import { useCallback, useEffect, useState } from "react";

import { messageOf } from "@/lib/api/http";

/** 会话门禁：未登录时显示密码页，登录后渲染应用 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<"loading" | "locked" | "unlocked">("loading");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((response) => alive && setStatus(response.ok ? "unlocked" : "locked"))
      .catch(() => alive && setStatus("locked"));
    const onUnauthorized = () => setStatus("locked");
    window.addEventListener("rstore:unauthorized", onUnauthorized);
    return () => {
      alive = false;
      window.removeEventListener("rstore:unauthorized", onUnauthorized);
    };
  }, []);

  const submit = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(data?.error?.message ?? "登录失败，请重试。");
      }
      setPassword("");
      setStatus("unlocked");
    } catch (loginError) {
      setError(messageOf(loginError));
    } finally {
      setBusy(false);
    }
  }, [password]);

  if (status === "loading") {
    return <div className="grid h-dvh place-items-center text-sm text-ink-muted">加载中…</div>;
  }

  if (status === "locked") {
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
          <h1 className="mt-1 text-lg font-semibold text-ink">输入访问密码</h1>
          <p className="mt-1 text-xs leading-5 text-ink-muted">此空间仅授权成员可访问。</p>
          <input
            autoFocus
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="访问密码"
            aria-label="访问密码"
            className="mt-4 w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-brand"
          />
          {error && <p className="mt-2 text-xs text-danger">{error}</p>}
          <button
            type="submit"
            disabled={busy || password.trim().length === 0}
            className="mt-4 w-full rounded-md bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            {busy ? "登录中…" : "进入"}
          </button>
        </form>
      </div>
    );
  }

  return <>{children}</>;
}