/**
 * 存储端口：业务代码只依赖这个接口，不依赖任何厂商 SDK。
 * 适配器（EdgeOne Blob / 内存 / 未来的 S3）负责实现细节。
 */

export type StoredObject = { key: string };

export type ListOptions = {
  limit: number;
  cursor?: string;
};

export type ListResult = {
  objects: StoredObject[];
  nextCursor?: string;
};

/** 存在性三态：未知用于「存储不提供校验能力」的降级场景 */
export type Existence = 'present' | 'absent' | 'unknown';

export type PutOptions = { contentType?: string };

export type PresignOptions = { contentType?: string; expireSeconds?: number };

export type PresignResult = { url: string; expiresAt: number };

export interface FileStore {
  list(prefix: string, options: ListOptions): Promise<ListResult>;
  head(key: string): Promise<Existence>;
  put(key: string, body: ArrayBuffer | ReadableStream, options?: PutOptions): Promise<void>;
  open(key: string): Promise<ReadableStream | null>;
  readJson(key: string): Promise<unknown | null>;
  writeJson(key: string, value: unknown): Promise<void>;
  remove(keys: string[]): Promise<void>;
  /** 可选能力：不支持直传的存储实现可以不提供 */
  presignPut?(key: string, options?: PresignOptions): Promise<PresignResult>;
}
