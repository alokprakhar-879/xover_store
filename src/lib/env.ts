export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
      anon &&
      url.startsWith("https://") &&
      !url.includes("YOUR_PROJECT_REF") &&
      !anon.includes("YOUR_SUPABASE_ANON_KEY")
  );
}

export function isServiceRoleConfigured(): boolean {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(key && !key.includes("YOUR_SUPABASE_SERVICE_ROLE_KEY"));
}

export function getAllowedAdminEmails(): string[] {
  const raw = process.env.ADMIN_ALLOWED_EMAILS ?? "";
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function getShopkeeperEmailDomain(): string {
  return (process.env.SHOPKEEPER_EMAIL_DOMAIN || "shopkeeper.xover.internal").trim().toLowerCase();
}

export function usernameToSyntheticEmail(username: string): string {
  const clean = username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
  return `${clean}@${getShopkeeperEmailDomain()}`;
}
