import { NextResponse } from "next/server";
import { getPendingAdminGoogleSession } from "@/lib/auth";
import { issueAdminOtpChallenge, maskEmail } from "@/lib/admin-otp";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function GET() {
  const pending = await getPendingAdminGoogleSession();
  if (!pending) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const adminClient = createSupabaseAdminClient();
  let expiresAt: string | null = null;
  let resendAvailableAt: string | null = null;
  let attemptsUsed = 0;
  let maxAttempts = 5;
  let status: string | null = null;

  if (adminClient) {
    const { data } = await adminClient
      .from("admin_login_challenges")
      .select("expires_at, resend_available_at, attempts_used, max_attempts, challenge_status")
      .eq("admin_user_id", pending.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (data) {
      expiresAt = data.expires_at;
      resendAvailableAt = data.resend_available_at;
      attemptsUsed = data.attempts_used;
      maxAttempts = data.max_attempts;
      status = data.challenge_status;
    }
  }

  return NextResponse.json({
    authenticated: true,
    email: pending.email,
    maskedEmail: maskEmail(pending.email),
    expiresAt,
    resendAvailableAt,
    attemptsUsed,
    maxAttempts,
    status,
  });
}

export async function POST() {
  const pending = await getPendingAdminGoogleSession();
  if (!pending) {
    return NextResponse.json(
      { error: "Google session expired or unauthorized. Please restart Admin Portal login." },
      { status: 401 }
    );
  }

  const result = await issueAdminOtpChallenge({
    adminUserId: pending.id,
    adminEmail: pending.email,
    enforceCooldown: true,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error || "Could not send verification code.",
        cooldownSeconds: result.cooldownSeconds,
      },
      { status: result.cooldownSeconds ? 429 : 503 }
    );
  }

  return NextResponse.json({
    ok: true,
    expiresAt: result.expiresAt,
    maskedEmail: maskEmail(pending.email),
  });
}
