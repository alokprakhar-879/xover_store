import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { SetupRequiredBanner } from "@/components/setup-required-banner";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured()) {
    return <SetupRequiredBanner title="Admin Portal — Connect Supabase First" />;
  }

  const user = await getSessionUser();
  if (!user) {
    redirect("/login/admin");
  }
  if (user.role !== "admin") {
    redirect("/shopkeeper");
  }

  return (
    <DashboardShell role="admin" profile={user.profile}>
      {children}
    </DashboardShell>
  );
}
