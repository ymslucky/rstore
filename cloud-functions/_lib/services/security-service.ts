import {
  createPasswordHash,
  generateSessionSecret,
  issueSession,
  loginRateLimited,
  readSecurityConfig,
  signDownload,
  validatePassword,
  verifyPassword,
  verifySession,
  writeSecurityConfig,
  type SecurityConfig,
  type SecurityStore,
} from '../auth/security';
import type { FileItem } from '../../../lib/contracts';
import { AppError } from '../domain/errors';

const LEGACY_PASSWORD_ENV = 'RSTORE_ACCESS_PASSWORD';

export type AuthStatus = {
  hasPassword: boolean;
  authenticated: boolean;
  /** 首次初始化时是否需要先验证旧的环境变量密码 */
  setupRequiresLegacy: boolean;
};

/** 鉴权用例：密码只存在应用存储里，环境变量最多用于首次迁移 */
export function createSecurityService(
  store: SecurityStore,
  storeName: string,
  context: { env?: Record<string, string | undefined> } = {},
) {
  const legacy = context.env?.[LEGACY_PASSWORD_ENV] ?? process.env[LEGACY_PASSWORD_ENV];
  const load = () => readSecurityConfig(store, storeName);

  async function requireConfig(): Promise<SecurityConfig> {
    const config = await load();
    if (!config) {
      throw new AppError('SETUP_REQUIRED', '还没有设置访问密码，请先完成初始化。', 428);
    }
    return config;
  }

  function issue(config: SecurityConfig) {
    return issueSession(config.sessionSecret);
  }

  function tokenOf(request: Request): string | undefined {
    const header = request.headers.get('authorization') ?? '';
    return /^Bearer\s+(.+)$/i.exec(header.trim())?.[1];
  }

  return {
    async status(request: Request): Promise<AuthStatus> {
      const config = await load();
      if (!config) {
        return { hasPassword: false, authenticated: false, setupRequiresLegacy: Boolean(legacy) };
      }
      return {
        hasPassword: true,
        authenticated: verifySession(config.sessionSecret, tokenOf(request)),
        setupRequiresLegacy: false,
      };
    },

    /** 首次初始化：若部署时仍保留环境变量密码，必须校验它，避免被抢注 */
    async setup(input: { password?: unknown; legacyPassword?: unknown }) {
      if (await load()) {
        throw new AppError('SETUP_DONE', '访问密码已经设置过了。', 409);
      }
      if (legacy && input.legacyPassword !== legacy) {
        throw new AppError('LEGACY_PASSWORD_REQUIRED', '请先输入当前环境变量中的旧密码。', 403);
      }
      const password = validatePassword(input.password);
      const { hash, salt } = await createPasswordHash(password);
      const config: SecurityConfig = {
        version: 1,
        passwordHash: hash,
        salt,
        sessionSecret: generateSessionSecret(),
        updatedAt: Date.now(),
      };
      await writeSecurityConfig(store, storeName, config);
      return issue(config);
    },

    async login(input: { password?: unknown }, ip: string) {
      if (loginRateLimited(ip)) {
        throw new AppError('TOO_MANY_ATTEMPTS', '尝试次数过多，请稍后再试。', 429);
      }
      const config = await requireConfig();
      if (!(await verifyPassword(input.password, config))) {
        throw new AppError('INVALID_PASSWORD', '密码不正确。', 401);
      }
      return issue(config);
    },

    async requireSession(request: Request): Promise<void> {
      if (process.env.RSTORE_AUTH_DISABLED === '1') return;
      const config = await requireConfig();
      if (!verifySession(config.sessionSecret, tokenOf(request))) {
        throw new AppError('UNAUTHORIZED', '登录已失效，请重新登录。', 401);
      }
    },

    async changePassword(input: { currentPassword?: unknown; newPassword?: unknown }) {
      const config = await requireConfig();
      if (!(await verifyPassword(input.currentPassword, config))) {
        throw new AppError('INVALID_PASSWORD', '当前密码不正确。', 401);
      }
      const password = validatePassword(input.newPassword);
      const { hash, salt } = await createPasswordHash(password);
      const next: SecurityConfig = {
        ...config,
        passwordHash: hash,
        salt,
        // 轮换会话密钥，使旧会话全部失效
        sessionSecret: generateSessionSecret(),
        updatedAt: Date.now(),
      };
      await writeSecurityConfig(store, storeName, next);
      return issue(next);
    },

    /** 为列表里的文件生成短时签名下载地址，避免依赖 Cookie */
    async signFiles(files: FileItem[], storage: string): Promise<FileItem[]> {
      const config = await load();
      if (!config) return files;
      return files.map((file) => ({ ...file, downloadUrl: signDownload(config.sessionSecret, storage, file.key) }));
    },

    /** 分享链接使用的签名密钥（与登录会话同源，但用途隔离在令牌前缀中） */
    async signingSecret(): Promise<string> {
      const config = await requireConfig();
      return config.sessionSecret;
    },

    async verifyDownload(request: Request, storage: string, key: string): Promise<boolean> {
      const config = await load();
      if (!config) return false;
      const url = new URL(request.url);
      if (
        verifySignedDownload(
          config.sessionSecret,
          storage,
          key,
          url.searchParams.get('exp'),
          url.searchParams.get('sig'),
        )
      ) {
        return true;
      }
      return verifySession(config.sessionSecret, tokenOf(request));
    },
  };
}

import { verifyDownload as verifySignedDownload } from '../auth/security';

export type SecurityService = ReturnType<typeof createSecurityService>;
