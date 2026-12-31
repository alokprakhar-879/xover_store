export type ConfigIssue =
  | "missing_supabase_url"
  | "placeholder_supabase_url"
  | "dashboard_url_instead_of_api_url"
  | "invalid_supabase_url"
  | "missing_anon_key"
  | "placeholder_anon_key"
  | "missing_service_role_key"
  | "placeholder_service_role_key";

export function getSupabaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
}

export function getSupabaseAnonKey(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
}

export function getSupabaseServiceRoleKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
}

export function getSupabaseConfigIssues(): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const url = getSupabaseUrl();
  const anon = getSupabaseAnonKey();
  const service = getSupabaseServiceRoleKey();

  if (!url) {
    issues.push("missing_supabase_url");
  } else if (url.includes("YOUR_PROJECT_REF")) {
    issues.push("placeholder_supabase_url");
  } else if (url.includes("supabase.com/dashboard")) {
    issues.push("dashboard_url_instead_of_api_url");
  } else if (!url.startsWith("https://")) {
    issues.push("invalid_supabase_url");
  }

  if (!anon) {
    issues.push("missing_anon_key");
  } else if (anon.includes("YOUR_SUPABASE_ANON_KEY")) {
    issues.push("placeholder_anon_key");
  }

  if (!service) {
    issues.push("missing_service_role_key");
  } else if (service.includes("YOUR_SUPABASE_SERVICE_ROLE_KEY")) {
    issues.push("placeholder_service_role_key");
  }

  return issues;
}

export function isSupabaseConfigured(): boolean {
  const url = getSupabaseUrl();
  const anon = getSupabaseAnonKey();
  return Boolean(
    url &&
      anon &&
      url.startsWith("https://") &&
      !url.includes("YOUR_PROJECT_REF") &&
      !url.includes("supabase.com/dashboard") &&
      !anon.includes("YOUR_SUPABASE_ANON_KEY")
  );
}

export function isServiceRoleConfigured(): boolean {
  const key = getSupabaseServiceRoleKey();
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
  return (process.env.SHOPKEEPER_EMAIL_DOMAIN || "internal.xover.local").trim().toLowerCase();
}

export function getOtpConfig() {
  return {
    provider: (process.env.ADMIN_OTP_EMAIL_PROVIDER || "").trim().toLowerCase(),
    fromEmail: (process.env.ADMIN_OTP_FROM_EMAIL || "").trim(),
    apiKey: (process.env.ADMIN_OTP_EMAIL_API_KEY || "").trim(),
    hashSecret: (process.env.ADMIN_OTP_HASH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim(),
  };
}

export function isOtpEmailConfigured(): boolean {
  const cfg = getOtpConfig();
  return Boolean(cfg.provider && cfg.fromEmail && cfg.apiKey);
}
