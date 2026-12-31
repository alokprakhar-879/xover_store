import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { SetupRequiredBanner } from "@/components/setup-required-banner";
import { InstallAppPrompt } from "@/components/install-app-prompt";

export const dynamic = "force-dynamic";

export default async function ShopkeeperLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured()) {
    return <SetupRequiredBanner title="Shopkeeper POS — Connect Supabase First" />;
  }

  const user = await getSessionUser();
  if (!user) {
    redirect("/");
  }
  if (user.role !== "shopkeeper" && user.role !== "admin") {
    redirect("/");
  }

  return (
    <DashboardShell role="shopkeeper" profile={user.profile}>
      {children}
      <InstallAppPrompt />
    </DashboardShell>
  );
}
