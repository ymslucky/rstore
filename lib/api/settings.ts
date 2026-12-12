import type { AppSettings, SettingsResponse } from "../contracts";
import { request } from "./http";

export function getSettings(): Promise<SettingsResponse> {
  return request<SettingsResponse>("/api/settings", { cache: "no-store" });
}

export function updateSettings(settings: AppSettings): Promise<SettingsResponse> {
  return request<SettingsResponse>("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
}
