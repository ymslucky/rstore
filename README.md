# RStore

RStore 文件库：集中存放商品图片、设计素材与导出文件，随时上传、下载与整理。

## 功能

- **上传**：点击或拖拽，支持多选与逐文件进度；文件直传存储，不经过业务服务中转
  - 直传被网络策略或跨域限制拦截时，自动回退到服务端中转（单个文件 ≤ 4 MB）
- **列表**：按上传时间倒序展示文件名、大小与上传时间
- **下载**：服务端流式返回，中文文件名安全
- **删除**：单条删除，二次确认

## 界面与品牌

- 品牌名 **RStore**，正文使用衬线体标题、暖纸色背景与单一强调色
- 完整图标集：`app/favicon.ico`（16/32/48）、`app/icon.png`、`app/apple-icon.png`、`public/icons/*`（PWA）
- 社交分享图：`app/opengraph-image.png`、`app/twitter-image.png`
- 产品级状态页：`app/not-found.tsx`（404）、`app/error.tsx`（错误边界）
- Web App Manifest：`app/manifest.ts`

## 技术结构

```
app/                              页面、布局、元数据、状态页
components/FileManager.tsx        上传队列、文件列表、删除确认
components/Brand.tsx              品牌标记与字标
cloud-functions/api/files/        EdgeOne Cloud Functions（Node 运行时）
  index.ts        GET  /api/files             列出文件
                  DELETE /api/files?key=...   删除文件
  upload-url.ts   POST /api/files/upload-url  签发预签名上传地址
  complete.ts     POST /api/files/complete    校验并写入文件信息
  download.ts     GET  /api/files/download    流式返回文件
cloud-functions/_lib/blob-files.ts   存储访问与文件信息读写
```

存储约定：

- 命名空间 `rstore-files`，首次调用由平台自动创建
- 文件对象：`files/<年>/<月>/<uuid><扩展名>`
- 文件信息（原名、大小、类型、上传时间）：对象旁路的 `<key>.meta.json`
- 列表读取使用强一致模式，保证刚上传的文件立即可见

## 本地开发

`next dev` 只能看到界面，文件接口是 EdgeOne Functions，需要 CLI 启动全栈环境：

```powershell
cmd /c npm install -g edgeone
edgeone login                 # 中国站选 China
edgeone makers link           # 关联控制台项目
edgeone makers dev            # http://localhost:8088，页面与函数同端口
```

只调界面样式时可以用 `cmd /c npm run dev`（`http://localhost:3000`）。

## 构建与部署

```powershell
cmd /c npm run build          # 本地构建校验
edgeone makers build          # 按平台流程预构建（无需登录）
edgeone makers deploy -a chinese-mainland
```

控制台 Git 部署：构建命令 `npm run build`，输出目录 `.next`，Node 版本由 `edgeone.json` 锁定为 `22.11.0`。

社交分享图与 canonical 地址需要线上域名，部署时配置环境变量 `NEXT_PUBLIC_SITE_URL`（例如 `https://files.example.com`）；未配置时回退到 `http://localhost:3000`。

## 约束

- 单个文件不超过 24 MB
- 单页工作区，所有访问者共享同一份文件
- 不支持目录、搜索、批量操作与回收站
