import { FileManager } from "@/components/FileManager";

export default function Home() {
  return (
    <main className="page-wash min-h-dvh">
      <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col px-5 pb-12 pt-10 sm:px-8 sm:pt-14">
        <header className="rise">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-[10px] bg-ink font-display text-lg leading-none text-surface">
                r
              </span>
              <span className="font-display text-xl tracking-tight text-ink">rstore</span>
              <span className="h-4 w-px bg-line-strong" aria-hidden />
              <span className="text-sm text-ink-muted">文件库</span>
            </div>
            <span className="hidden items-center gap-2 rounded-full border border-line bg-surface/80 px-3 py-1.5 text-xs text-ink-muted sm:inline-flex">
              <span className="size-1.5 rounded-full bg-jade" aria-hidden />
              EdgeOne Blob
            </span>
          </div>

          <h1 className="mt-11 max-w-2xl font-display text-4xl leading-[1.12] tracking-[-0.02em] text-ink sm:text-5xl">
            文件库
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-7 text-ink-soft">
            上传、下载、删除，一个页面完成。文件经预签名地址直传 EdgeOne Makers Blob，
            字节不经过业务函数。
          </p>
        </header>

        <FileManager />

        <footer className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-14 text-xs text-ink-muted">
          <span>存储：EdgeOne Makers Blob · rstore-files</span>
          <span className="text-line-strong" aria-hidden>
            /
          </span>
          <span>单文件上限 24 MB</span>
          <span className="text-line-strong" aria-hidden>
            /
          </span>
          <span>删除不可恢复</span>
        </footer>
      </div>
    </main>
  );
}
