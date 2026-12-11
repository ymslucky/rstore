"use client";

import { useEffect } from "react";

import { Brand } from "@/components/Brand";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[RStore] 页面渲染失败", error);
  }, [error]);

  return (
    <main className="page-wash flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-4xl px-5 pt-10 sm:px-8 sm:pt-14">
        <Brand subtitle="文件库" />
      </div>
      <div className="flex flex-1 items-center justify-center px-6 pb-24">
        <div className="flex max-w-md flex-col items-center text-center">
          <p className="font-display text-2xl tracking-tight text-ink">出了点问题</p>
          <p className="mt-3 text-base leading-7 text-ink-soft">
            页面没能正常加载，请稍后再试一次。
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-8 inline-flex items-center rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-deep"
          >
            重新加载
          </button>
        </div>
      </div>
    </main>
  );
}
