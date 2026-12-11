# rstore

基于 **EdgeOne Makers Blob** 的单页文件库：上传、列表、下载、删除。

## 功能

- 点击或拖拽上传（支持多选），带逐文件进度与失败原因
- 文件列表：名称、大小、上传时间，按时间倒序
- 下载（服务端流式代理，中文文件名安全）
- 单条删除，二次确认（物理删除，不可恢复）
- 上传走**预签名直传**：浏览器直接把字节 PUT 到 Blob，云函数只签发 URL 与写元信息

## 技术结构

```
app/page.tsx                     单页界面（客户端交互）
components/FileManager.tsx       上传队列 / 列表 / 删除确认
cloud-functions/api/files/       EdgeOne Cloud Functions（Node 运行时）
  index.ts        GET  /api/files             列出文件
                  DELETE /api/files?key=...   删除文件
  upload-url.ts   POST /api/files/upload-url  签发预签名上传地址
  complete.ts     POST /api/files/complete    校验并写入元信息
  download.ts     GET  /api/files/download    流式代理下载
cloud-functions/_lib/blob-files.ts   Blob 访问与元信息读写
```

存储细节：

- Blob 命名空间 `rstore-files`，首次调用由平台自动创建；
- 业务对象：`files/<年>/<月>/<uuid><扩展名>`；
- 元信息：与对象同名的 `<key>.meta.json`，因为 `list()` 只返回 key 与 etag；
- 读取使用 `consistency: "strong"`，避免「刚上传完列表里看不到」。

## 本地开发

`next dev` 只能看到界面，文件接口是 EdgeOne Functions，需要用 CLI 启动全栈环境：

```powershell
cmd /c npm install -g edgeone
edgeone login                 # 中国站选 China
edgeone makers link           # 关联控制台项目
edgeone makers dev            # http://localhost:8088，页面与函数同端口
```

如果只想看 UI，可以 `cmd /c npm run dev`（`http://localhost:3000`），文件接口会提示「接口还没有启动」。

## 部署

```powershell
# 部署前预演（不需要登录），产物会写到 .edgeone/
edgeone makers build

# 正式部署（中国站注意 -a）
edgeone makers deploy -a chinese-mainland
```

或在控制台用 Git 导入仓库：构建命令 `npm run build`，输出目录 `.next`，Node 版本按 `edgeone.json` 的 `22.11.0`。

首次部署后访问一次页面，控制台「Blob 存储」里就会出现 `rstore-files` 命名空间。

## 约束

- 单文件 ≤ 24 MB（Blob 单值上限约 25 MB，留了余量）；
- 无登录、无多租户：所有访问者共享同一份文件列表；
- 不支持目录、搜索、批量操作、回收站。
