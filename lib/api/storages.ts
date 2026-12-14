import type {
  StorageSaveRequest,
  StorageTestResult,
  StoragesResponse,
} from "../contracts";
import { request } from "./http";

export function getStorages(): Promise<StoragesResponse> {
  return request<StoragesResponse>("/api/storages", { cache: "no-store" });
}

export function saveStorage(input: StorageSaveRequest): Promise<StoragesResponse> {
  return request<StoragesResponse>("/api/storages", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function removeStorage(id: string): Promise<StoragesResponse> {
  return request<StoragesResponse>(`/api/storages?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function testStorage(id: string): Promise<StorageTestResult> {
  return request<StorageTestResult>("/api/storages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
}
