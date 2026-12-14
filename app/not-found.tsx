import Link from "next/link";

import { Brand } from "@/components/Brand";

export default function NotFound() {
  return (
    <main className="page-wash flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-4xl px-5 pt-10 sm:px-8 sm:pt-14">
        <Brand subtitle="文件库" />
      </div>
      <div className="flex flex-1 items-center justify-center px-6 pb-24">
        <div className="flex max-w-md flex-col items-center text-center">
          <p className="font-display text-6xl tracking-tight text-ink">404</p>
          <p className="mt-4 text-base leading-7 text-ink-soft">
            这个页面不存在，可能已经被移动或删除。
          </p>
          <Link prefetch={false}
            href="/"
            className="mt-8 inline-flex items-center rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-deep"
          >
            回到文件库
          </Link>
        </div>
      </div>
    </main>
  );
}
