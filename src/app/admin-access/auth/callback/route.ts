import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { getAllowedAdminEmails, isSupabaseConfigured } from "@/lib/env";
import {
  ADMIN_EXPECTED_EMAIL_COOKIE,
  isEmailInAdminAllowlist,
  issueAdminOtpChallenge,
} from "@/lib/admin-otp";

function getRequestOrigin(request: Request): string {
  const { origin } = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https";
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return origin;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = getRequestOrigin(request);
  const code = searchParams.get("code");

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/admin-access?error=not_configured`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/admin-access?error=missing_code`);
  }

  const supabase = await createSupabaseServerClient();
  const adminClient = createSupabaseAdminClient();
  if (!supabase || !adminClient) {
    return NextResponse.redirect(`${origin}/admin-access?error=missing_service_key`);
  }

  // Exchange authorization code for Supabase session (PKCE / Auth Code Flow)
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user || !data.user.email) {
    return NextResponse.redirect(`${origin}/admin-access?error=oauth_failed`);
  }

  const user = data.user;
  const email = (user.email ?? "").toLowerCase();

  // Verify Google provider + verified email
  const provider = user.app_metadata?.provider;
  const hasGoogle = provider === "google" || (user.identities ?? []).some((i) => i.provider === "google");
  const emailVerified = Boolean(user.email_confirmed_at || user.user_metadata?.email_verified);
  if (!hasGoogle || !emailVerified) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/admin-access?error=email_unverified`);
  }

  // Verify authenticated Google email matches the initially entered email (if cookie present)
  const cookieStore = await cookies();
  const expectedEmail = cookieStore.get(ADMIN_EXPECTED_EMAIL_COOKIE)?.value?.toLowerCase();
  if (expectedEmail && expectedEmail !== email) {
    await supabase.auth.signOut();
    return NextResponse.redirect(
      `${origin}/admin-access?error=email_mismatch&expected=${encodeURIComponent(expectedEmail)}`
    );
  }

  // Strictly check Admin Allowlist (never let arbitrary Google accounts proceed!)
  const allowlisted = await isEmailInAdminAllowlist(email, getAllowedAdminEmails());
  if (!allowlisted) {
    await supabase.auth.signOut();
    await adminClient.from("audit_logs").insert({
      actor_name: email,
      actor_role: "anonymous",
      action_type: "ADMIN_ACCESS_DENIED",
      entity_type: "auth",
      new_value: { email, reason: "not_in_admin_allowlist" },
    });
    return NextResponse.redirect(`${origin}/admin-access?error=unauthorized`);
  }

  // Stage 1 succeeded — dispatch Stage 2 real 6-digit Email OTP to the SAME verified email
  const otpResult = await issueAdminOtpChallenge({
    adminUserId: user.id,
    adminEmail: email,
    enforceCooldown: false,
  });

  if (!otpResult.ok) {
    // Do NOT grant dashboard access if real email OTP failed to send!
    return NextResponse.redirect(
      `${origin}/admin-access/verify-otp?otp_error=${encodeURIComponent(
        otpResult.error || "Failed to send verification code."
      )}`
    );
  }

  const res = NextResponse.redirect(`${origin}/admin-access/verify-otp`);
  res.cookies.delete(ADMIN_EXPECTED_EMAIL_COOKIE);
  return res;
}
