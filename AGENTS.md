<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:rstore-delivery-standards -->

## 交付标准（长期约定）

- 所有改动以「完整产品」标准交付，不以 Demo 交付：命名、文案、图标与品牌资源、页面元数据、空/错/加载状态、移动端与可访问性、构建与部署配置一并完成。
- 对外界面只出现产品名 **RStore** 与用户可理解的信息；厂商名、存储名、内部实现与调试提示只允许出现在 README、代码注释或开发环境控制台。
- 提交信息使用中文；提交前必须通过 `npm run build` 与 `npm run lint`。

<!-- END:rstore-delivery-standards -->
