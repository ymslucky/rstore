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

依赖方向单向：**HTTP → service → repository → port ← adapter**；界面只依赖共享契约与 API 客户端。

```
lib/contracts.ts                   客户端与服务端共享：文件模型、错误码、限额
lib/client-api.ts                  类型化 API 调用、直传与兜底上传
components/FileManager.tsx         界面与上传编排
cloud-functions/api/files/*.ts     5 个路由：解析请求 → 调 service → 返回响应
cloud-functions/_lib/
  http/handler.ts                  统一外壳：request id、错误信封、结构化日志
  services/files-service.ts        用例：列表 / 签发 / 中转 / 完成 / 删除 / 下载
  repositories/file-repository.ts  元信息旁路、列表装配、读取并发上限
  ports/file-store.ts              存储端口（不含任何厂商 API）
  adapters/edgeone-blob.ts         EdgeOne Blob 适配器（一致性降级、SDK 错误翻译）
  adapters/memory.ts               测试用内存适配器
  domain/                          纯函数：key / 文件名 / MIME、错误模型
  config.ts                        env 配置（RSTORE_*，均有默认值）
tests/                             单元测试（node:test + tsx）
```

存储约定：

- 命名空间默认 `rstore-files`（`RSTORE_STORE_NAME` 可覆盖），首次调用由平台自动创建
- 文件对象：`files/<年>/<月>/<uuid><扩展名>`；文件信息存放在同名 `<key>.meta.json`
- 列表读取强一致优先，不可用时自动降级；元信息读取并发上限 8
- 元信息缺失或损坏时用 key 兜底展示，不影响列表整体可用

## 测试

```powershell
cmd /c npm test        # node:test + tsx
cmd /c npm run lint    # ESLint
cmd /c npm run build   # Next 构建 + TypeScript 检查
```

CI（`.github/workflows/ci.yml`）在 push / PR 上依次执行 lint、test、build。

## 配置

复制 `.env.example` 为 `.env.local`，或直接在 EdgeOne 控制台配置环境变量（全部可选）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `RSTORE_STORE_NAME` | `rstore-files` | Blob 命名空间 |
| `RSTORE_MAX_FILE_BYTES` | `25165824`（24 MiB） | 直传单文件上限 |
| `RSTORE_MAX_PROXY_BYTES` | `4194304`（4 MiB） | 服务端中转单文件上限 |
| `RSTORE_MAX_LIST` | `200` | 单次列表最多返回文件数 |
| `RSTORE_UPLOAD_URL_TTL` | `600` | 预签名地址有效期（秒） |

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

- 单个文件不超过 24 MB（可配置），服务端中转通道不超过 4 MB（可配置）
- 单页工作区，所有访问者共享同一份文件
- 不支持目录、搜索、批量操作与回收站
