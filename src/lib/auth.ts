import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { getAllowedAdminEmails } from "@/lib/env";
import {
  hasValidAdminVerifiedSession,
  isEmailInAdminAllowlist,
} from "@/lib/admin-otp";
import type { AppRole, Profile } from "@/types/database";

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  role: AppRole;
  profile: Profile;
}

export interface PendingAdminGoogleSession {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
}

/**
 * Returns the authenticated Google OAuth user ONLY IF their email is verified
 * and present as active in admin_allowlist (or bootstrap ADMIN_ALLOWED_EMAILS).
 * Does NOT grant Admin dashboard access — OTP verification is still required.
 */
export async function getPendingAdminGoogleSession(): Promise<PendingAdminGoogleSession | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user || !user.email) return null;

  // Verify user authenticated via Google OAuth & email is verified
  const provider = user.app_metadata?.provider;
  const identities = user.identities ?? [];
  const hasGoogle = provider === "google" || identities.some((i) => i.provider === "google");
  if (!hasGoogle) return null;

  const emailVerified = Boolean(user.email_confirmed_at || user.user_metadata?.email_verified);
  if (!emailVerified) return null;

  const email = user.email.toLowerCase();
  const allowed = await isEmailInAdminAllowlist(email, getAllowedAdminEmails());
  if (!allowed) return null;

  return {
    id: user.id,
    email,
    fullName:
      (user.user_metadata?.full_name as string | undefined) ||
      (user.user_metadata?.name as string | undefined) ||
      email.split("@")[0],
    avatarUrl: (user.user_metadata?.avatar_url as string | undefined) || null,
  };
}

/**
 * Strictly verifies the authenticated session AND server-side role from Postgres.
 * - For ADMIN: requires Google OAuth + active admin_allowlist + active profile +
 *   active 'admin' role + valid OTP-verified HttpOnly session token.
 * - For SHOPKEEPER: requires active profile + active 'shopkeeper' role.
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

  if (roleRow.role === "admin") {
    const userEmail = (user.email ?? "").toLowerCase();
    const allowlisted = await isEmailInAdminAllowlist(userEmail, getAllowedAdminEmails());
    if (!allowlisted) return null;

    // MANDATORY: Google OAuth alone NEVER grants Admin access without Email OTP verification
    const otpVerified = await hasValidAdminVerifiedSession(user.id);
    if (!otpVerified) return null;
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
