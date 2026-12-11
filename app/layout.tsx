import type { Metadata, Viewport } from "next";
import "./globals.css";

const description =
  "RStore 文件库：集中存放商品图片、设计素材与导出文件，随时上传、下载与整理。";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  applicationName: "RStore",
  title: {
    default: "RStore",
    template: "%s · RStore",
  },
  description,
  robots: {
    index: false,
    follow: false,
  },
  openGraph: {
    type: "website",
    siteName: "RStore",
    title: "RStore",
    description,
    locale: "zh_CN",
  },
  twitter: {
    card: "summary_large_image",
    title: "RStore",
    description,
  },
};

export const viewport: Viewport = {
  themeColor: "#f7f3ec",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full">
      <body className="min-h-full antialiased">{children}</body>
    </html>
  );
}
