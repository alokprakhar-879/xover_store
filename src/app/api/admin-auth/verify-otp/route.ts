import { NextResponse } from "next/server";
import { z } from "zod";
import { getPendingAdminGoogleSession } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  ADMIN_OTP_SESSION_COOKIE,
  ADMIN_EXPECTED_EMAIL_COOKIE,
  createAdminVerifiedSession,
  verifyOtpHash,
} from "@/lib/admin-otp";

const schema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit numeric OTP code"),
});

export async function POST(request: Request) {
  const pending = await getPendingAdminGoogleSession();
  if (!pending) {
    return NextResponse.json(
      { error: "Unauthorized or expired Google session. Please sign in again." },
      { status: 401 }
    );
  }

  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid OTP format." },
      { status: 400 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return NextResponse.json({ error: "Server configuration missing." }, { status: 503 });
  }

  // Load latest PENDING challenge belonging strictly to this authenticated Google Admin
  const { data: challenge } = await adminClient
    .from("admin_login_challenges")
    .select("*")
    .eq("admin_user_id", pending.id)
    .eq("admin_email", pending.email)
    .eq("challenge_status", "PENDING")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!challenge) {
    return NextResponse.json(
      { error: "No active OTP challenge found. Please click Resend OTP." },
      { status: 400 }
    );
  }

  // Reject expired OTP
  if (new Date(challenge.expires_at).getTime() <= Date.now()) {
    await adminClient
      .from("admin_login_challenges")
      .update({ challenge_status: "EXPIRED" })
      .eq("id", challenge.id);
    return NextResponse.json(
      { error: "This OTP has expired. Please request a new code." },
      { status: 400 }
    );
  }

  // Reject locked challenge (>= max attempts)
  if (challenge.attempts_used >= challenge.max_attempts) {
    await adminClient
      .from("admin_login_challenges")
      .update({ challenge_status: "LOCKED" })
      .eq("id", challenge.id);
    return NextResponse.json(
      { error: "Maximum verification attempts exceeded. Please request a new OTP." },
      { status: 429 }
    );
  }

  // Constant-time HMAC OTP verification
  const valid = verifyOtpHash(parsed.data.otp, challenge.otp_hash, pending.id, pending.email);
  if (!valid) {
    const nextAttempts = challenge.attempts_used + 1;
    const isNowLocked = nextAttempts >= challenge.max_attempts;

    await adminClient
      .from("admin_login_challenges")
      .update({
        attempts_used: nextAttempts,
        challenge_status: isNowLocked ? "LOCKED" : "PENDING",
      })
      .eq("id", challenge.id);

    await adminClient.from("audit_logs").insert({
      actor_id: pending.id,
      actor_name: pending.fullName,
      actor_role: "admin",
      action_type: "ADMIN_OTP_FAILED",
      entity_type: "auth",
      entity_id: challenge.id,
      new_value: { attempts_used: nextAttempts, locked: isNowLocked },
    });

    const remaining = Math.max(0, challenge.max_attempts - nextAttempts);
    return NextResponse.json(
      {
        error: isNowLocked
          ? "Maximum attempts reached. Please click Resend OTP for a new code."
          : `Incorrect OTP. ${remaining} attempt(s) remaining.`,
      },
      { status: 400 }
    );
  }

  // Single-use atomic consume (only succeeds if still PENDING)
  const nowIso = new Date().toISOString();
  const { data: consumed } = await adminClient
    .from("admin_login_challenges")
    .update({
      challenge_status: "CONSUMED",
      verified_at: nowIso,
      consumed_at: nowIso,
    })
    .eq("id", challenge.id)
    .eq("challenge_status", "PENDING")
    .select("id")
    .maybeSingle();

  if (!consumed) {
    return NextResponse.json(
      { error: "This OTP has already been used. Please request a new code." },
      { status: 400 }
    );
  }

  // Ensure Admin profile & role exist and are active
  await adminClient.from("profiles").upsert(
    {
      id: pending.id,
      email: pending.email,
      full_name: pending.fullName,
      avatar_url: pending.avatarUrl,
      is_active: true,
      can_apply_discount: true,
      can_edit_price: true,
      can_approve_returns: true,
      last_login_at: nowIso,
    },
    { onConflict: "id" }
  );

  await adminClient.from("user_roles").upsert(
    {
      user_id: pending.id,
      role: "admin",
      is_active: true,
    },
    { onConflict: "user_id,role" }
  );

  // Create HttpOnly OTP-verified Admin session token
  const session = await createAdminVerifiedSession({
    adminUserId: pending.id,
    adminEmail: pending.email,
    challengeId: challenge.id,
  });

  await adminClient.from("audit_logs").insert({
    actor_id: pending.id,
    actor_name: pending.fullName,
    actor_role: "admin",
    action_type: "ADMIN_LOGIN_VERIFIED",
    entity_type: "auth",
    entity_id: pending.id,
    new_value: { email: pending.email, method: "google_oauth_plus_email_otp" },
  });

  const res = NextResponse.json({
    ok: true,
    message: "Admin Authentication Successful.",
    redirectTo: "/admin/dashboard",
  });

  res.cookies.set(ADMIN_OTP_SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: session.expiresAt,
  });
  res.cookies.delete(ADMIN_EXPECTED_EMAIL_COOKIE);

  return res;
}
