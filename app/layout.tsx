import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "rstore 文件库",
  description: "基于 EdgeOne Makers Blob 的单页文件库：上传、下载、删除。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full">
      <body className="min-h-full antialiased">{children}</body>
    </html>
  );
}
