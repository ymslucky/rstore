import type { Metadata } from "next";

import { AuthGate } from "@/components/auth/AuthGate";
import { SettingsView } from "@/components/settings/SettingsView";

export const metadata: Metadata = {
  title: "设置 · RStore",
  description: "访问密码、上传上限与分享配置",
};

export default function SettingsPage() {
  return (
    <main className="min-h-dvh bg-canvas">
      <AuthGate>
        <SettingsView />
      </AuthGate>
    </main>
  );
}
