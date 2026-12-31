import { redirect } from "next/navigation";
import { getPendingAdminGoogleSession, getSessionUser } from "@/lib/auth";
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
    // If Google OAuth succeeded for an allowlisted Admin but Email OTP is not yet verified, send straight to OTP step!
    const pendingAdmin = await getPendingAdminGoogleSession();
    if (pendingAdmin) {
      redirect("/admin-access/verify-otp");
    }
    redirect("/admin-access");
  }

  if (user.role !== "admin") {
    redirect("/shopkeeper/dashboard");
  }

  return (
    <DashboardShell role="admin" profile={user.profile}>
      {children}
    </DashboardShell>
  );
}
