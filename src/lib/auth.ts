import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { getAllowedAdminEmails } from "@/lib/env";
import type { AppRole, Profile } from "@/types/database";

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  role: AppRole;
  profile: Profile;
}

/**
 * Strictly verifies the authenticated session AND server-side role from Postgres.
 * Never trusts client-supplied role values.
 */
export async function getSessionUser(): Promise<AuthenticatedUser | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;

  const adminClient = createSupabaseAdminClient() ?? supabase;

  const { data: profile } = await adminClient
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || !profile.is_active) return null;

  const { data: roleRow } = await adminClient
    .from("user_roles")
    .select("role, is_active")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (!roleRow) return null;

  // Extra safeguard for Admin: check ADMIN_ALLOWED_EMAILS if configured
  if (roleRow.role === "admin") {
    const allowed = getAllowedAdminEmails();
    const userEmail = (user.email ?? "").toLowerCase();
    if (allowed.length > 0 && !allowed.includes(userEmail)) {
      return null;
    }
  }

  return {
    id: user.id,
    email: user.email ?? null,
    role: roleRow.role as AppRole,
    profile: { ...(profile as Profile), role: roleRow.role as AppRole },
  };
}

export async function requireAuth(allowedRoles?: AppRole[]) {
  const user = await getSessionUser();
  if (!user) {
    return {
      user: null,
      response: NextResponse.json({ error: "Unauthorized. Please sign in." }, { status: 401 }),
    };
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      user: null,
      response: NextResponse.json({ error: "Forbidden. Insufficient permissions." }, { status: 403 }),
    };
  }
  return { user, response: null };
}

export function dbClientForUser() {
  const admin = createSupabaseAdminClient();
  if (!admin) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured on the server.");
  }
  return admin;
}
