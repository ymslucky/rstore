import { EdgeOneBlobStore } from '../adapters/edgeone-blob';
import { S3FileStore } from '../adapters/s3';
import { STORE_NAME } from '../config';
import type { FileStore } from '../ports/file-store';
import type { StoredStorage } from '../repositories/storages-repository';

/** 按存储配置创建适配器；控制面（设置/密码/存储表）始终使用 EdgeOne Blob */
export function fileStoreFor(storage: StoredStorage): FileStore {
  if (storage.kind === 's3' && storage.s3) {
    return new S3FileStore({
      endpoint: storage.s3.endpoint,
      region: storage.s3.region,
      bucket: storage.s3.bucket,
      accessKeyId: storage.s3.accessKeyId,
      secretAccessKey: storage.s3.secretAccessKey,
      forcePathStyle: storage.s3.forcePathStyle,
    });
  }
  return new EdgeOneBlobStore(STORE_NAME);
}
