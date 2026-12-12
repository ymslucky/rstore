import { Brand } from "@/components/Brand";
import { FileManager } from "@/components/file-manager/FileManager";

export default function Home() {
  return (
    <main className="page-wash min-h-dvh">
      <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col px-5 pb-10 pt-10 sm:px-8 sm:pt-14">
        <header className="rise">
          <Brand />
          <h1 className="mt-11 max-w-2xl font-display text-4xl leading-[1.12] tracking-[-0.02em] text-ink sm:text-5xl">
            文件库
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-7 text-ink-soft">
            集中存放商品图片、设计素材与导出文件。上传、下载与整理，都在这一页完成。
          </p>
        </header>

        <FileManager />

        <footer className="mt-auto pt-14 text-xs text-ink-muted">
          <span>© RStore</span>
        </footer>
      </div>
    </main>
  );
}
