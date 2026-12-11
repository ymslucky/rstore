export type FileItem = {
  key: string;
  name: string;
  size: number;
  type: string;
  uploadedAt: number;
  etag?: string;
};

export type ApiFailure = { error: { code: string; message: string } };
