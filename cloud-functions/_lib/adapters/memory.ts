import type {
  Existence,
  FileStore,
  ListOptions,
  ListResult,
  PresignOptions,
  PresignResult,
} from '../ports/file-store';

type Entry = { body?: ArrayBuffer; json?: unknown };

/**
 * 内存实现：用于单元测试与本地契约验证。
 * 刻意保持行为与 EdgeOne 适配器一致（列表排序、元信息缺失兜底由 repository 负责）。
 */
export class MemoryFileStore implements FileStore {
  private readonly entries = new Map<string, Entry>();
  private readonly config: {
    presign?: boolean;
    failPut?: Error;
    failList?: Error;
  };

  constructor(config: { presign?: boolean; failPut?: Error; failList?: Error } = {}) {
    this.config = config;
  }

  async list(prefix: string, options: ListOptions): Promise<ListResult> {
    if (this.config.failList) throw this.config.failList;
    const all = [...this.entries.keys()].filter((key) => key.startsWith(prefix));
    const offset = options.cursor ? Number(options.cursor) : 0;
    const page = all.slice(offset, offset + options.limit);
    const nextOffset = offset + options.limit;
    return {
      objects: page.map((key) => ({ key })),
      nextCursor: nextOffset < all.length ? String(nextOffset) : undefined,
    };
  }
  async head(key: string): Promise<Existence> {
    return this.entries.has(key) ? 'present' : 'absent';
  }

  async put(key: string, body: ArrayBuffer | ReadableStream): Promise<void> {
    if (this.config.failPut) throw this.config.failPut;
    if (body instanceof ArrayBuffer) {
      this.entries.set(key, { body });
      return;
    }
    const chunks = new Uint8Array(await new Response(body).arrayBuffer());
    this.entries.set(key, { body: chunks.buffer });
  }

  async open(key: string): Promise<ReadableStream | null> {
    const entry = this.entries.get(key);
    if (!entry?.body) return null;
    return new Blob([entry.body]).stream();
  }

  async readJson(key: string): Promise<unknown | null> {
    return this.entries.get(key)?.json ?? null;
  }

  async writeJson(key: string, value: unknown): Promise<void> {
    const entry = this.entries.get(key) ?? {};
    this.entries.set(key, { ...entry, json: value });
  }

  async remove(keys: string[]): Promise<void> {
    for (const key of keys) this.entries.delete(key);
  }

  async presignPut(key: string, options: PresignOptions = {}): Promise<PresignResult> {
    if (this.config.presign === false) throw new Error('presign unsupported');
    const expiresIn = options.expireSeconds ?? 600;
    return { url: `memory://presign/${encodeURIComponent(key)}`, expiresAt: Date.now() + expiresIn * 1000 };
  }

  /** 测试辅助：直接写入对象 */
  seedBinary(key: string, body: ArrayBuffer | string): void {
    const buffer = typeof body === 'string' ? new TextEncoder().encode(body).buffer : body;
    this.entries.set(key, { body: buffer });
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }
}
