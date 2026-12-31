import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";
import { HomeLogin } from "@/components/home-login";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const configured = isSupabaseConfigured();
  if (configured) {
    const user = await getSessionUser();
    if (user?.role === "admin") redirect("/admin/dashboard");
    if (user?.role === "shopkeeper") redirect("/shopkeeper/dashboard");
  }

  return <HomeLogin configured={configured} />;
}
