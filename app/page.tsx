import { AuthGate } from "@/components/auth/AuthGate";
import { Workbench } from "@/components/workbench/Workbench";

export default function Home() {
  return (
    <main className="h-dvh overflow-hidden">
      <AuthGate>
        <Workbench />
      </AuthGate>
    </main>
  );
}