# RStore

RStore 文件库：集中存放商品图片、设计素材与导出文件，随时上传、下载与整理。

## 功能

- **上传**：点击或拖拽，支持多选与逐文件进度；文件直传存储，不经过业务服务中转
  - 直传被网络策略或跨域限制拦截时，自动回退到服务端中转（阈值可在设置里调整）
- **列表**：按上传时间倒序展示文件名、大小与上传时间
- **下载**：服务端流式返回，中文文件名安全
- **删除**：单条删除，二次确认
- **设置**：列表右上角「设置」，修改上传上限、中转上限、列表上限与链接有效期，保存即生效

## 界面与品牌

- 品牌名 **RStore**，正文使用衬线体标题、暖纸色背景与单一强调色
- 完整图标集：`app/favicon.ico`（16/32/48）、`app/icon.png`、`app/apple-icon.png`、`public/icons/*`（PWA）
- 社交分享图：`app/opengraph-image.png`、`app/twitter-image.png`
- 产品级状态页：`app/not-found.tsx`（404）、`app/error.tsx`（错误边界）
- Web App Manifest：`app/manifest.ts`

## 技术结构

依赖方向单向：**HTTP → service → repository → port ← adapter**；界面只依赖共享契约与 API 客户端。

```
lib/
  contracts.ts                     共享契约：文件模型、错误码、设置默认值与边界
  api/http.ts                      传输层：请求、错误模型
  api/files.ts                     文件 API：列表 / 签发 / 完成 / 中转 / 删除
  api/settings.ts                  设置 API
  upload/uploader.ts               上传编排：直传失败回退中转（可单测）
  upload/put.ts                    预签名直传（XHR 进度）
  utils/                           cn / format / id
components/
  file-manager/FileManager.tsx     页面组合（只做组装）
  file-manager/useFileLibrary.ts   列表、上传队列、删除与设置状态
  file-manager/UploadDropzone.tsx  拖拽/点击上传区
  file-manager/UploadQueue.tsx     上传进度队列
  file-manager/FileList.tsx        文件列表容器与空/错状态
  file-manager/FileRow.tsx         单行文件操作
  file-manager/SettingsDialog.tsx  应用内设置表单
  Brand.tsx / icons.tsx            品牌与图标
cloud-functions/api/               路由层（6 个薄 handler）
cloud-functions/_lib/
  http/handler.ts                  统一外壳：request id、错误信封、结构化日志
  services/                        用例：files-service / settings-service
  repositories/                    file-repository / settings-repository
  ports/file-store.ts              存储端口（不含任何厂商 API）
  adapters/                        edgeone-blob / memory（测试用）
  domain/                          纯函数：key/文件名/MIME、设置校验、错误模型
tests/                             50 个单元测试（node:test + tsx）
```

存储约定：

- 命名空间固定为 `rstore-files`，首次调用由平台自动创建
- 文件对象：`files/<年>/<月>/<uuid><扩展名>`；文件信息存放在同名 `<key>.meta.json`
- 应用设置：`settings/config.json`；读取有 5 秒进程内缓存，写入立即失效
- 列表读取强一致优先，不可用时自动降级；元信息读取并发上限 8
- 元信息缺失或损坏时用 key 兜底展示，不影响列表整体可用

## 应用内设置

页面列表右上角「设置」可修改（保存后立即生效、对所有访问者生效）：

| 设置项 | 范围 | 说明 |
| --- | --- | --- |
| 单个文件上传上限 | 1–25 MB | 直传单文件大小 |
| 服务端中转上限 | 0–5 MB | 填 0 关闭中转兜底 |
| 列表最多展示 | 1–500 条 | 单次列表上限 |
| 上传链接有效期 | 60–3600 秒 | 预签名地址有效期 |

设置存放在存储的 `settings/config.json`，**不需要环境变量**。部署期只有一项可选环境变量 `NEXT_PUBLIC_SITE_URL`（用于分享图与 canonical 地址）。

## 测试

```powershell
cmd /c npm test        # node:test + tsx，50 个用例
cmd /c npm run lint    # ESLint
cmd /c npm run build   # Next 构建 + TypeScript 检查
```

CI（`.github/workflows/ci.yml`）在 push / PR 上依次执行 lint、test、build。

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

## 约束

- 上传上限由应用内设置决定，默认 24 MB；中转默认 4 MB（可关闭）
- 单页工作区，所有访问者共享同一份文件
- 不支持目录、搜索、批量操作与回收站
