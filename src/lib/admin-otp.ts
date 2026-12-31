import crypto from "crypto";
import { cookies } from "next/headers";
import { getOtpConfig, getShopkeeperEmailDomain } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const ADMIN_OTP_SESSION_COOKIE = "xover_admin_otp_session";
export const ADMIN_EXPECTED_EMAIL_COOKIE = "xover_admin_expected_email";
export const OTP_EXPIRY_MINUTES = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_ATTEMPTS = 5;
export const ADMIN_SESSION_HOURS = 12;

/**
 * Generates a cryptographically secure 6-digit numeric OTP.
 * Never log or persist the returned plaintext value.
 */
export function generateSixDigitOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Computes HMAC-SHA256 hash of OTP scoped to challenge/user identity.
 */
export function hashOtp(otp: string, adminUserId: string, adminEmail: string): string {
  const { hashSecret } = getOtpConfig();
  if (!hashSecret) {
    throw new Error("ADMIN_OTP_HASH_SECRET is not configured on the server.");
  }
  return crypto
    .createHmac("sha256", hashSecret)
    .update(`${adminUserId}:${adminEmail.toLowerCase()}:${otp}`)
    .digest("hex");
}

/**
 * Constant-time hash comparison to prevent timing side-channels.
 */
export function verifyOtpHash(
  candidateOtp: string,
  storedHash: string,
  adminUserId: string,
  adminEmail: string
): boolean {
  const candidateHash = hashOtp(candidateOtp, adminUserId, adminEmail);
  const a = Buffer.from(candidateHash, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/**
 * Generates a non-guessable internal auth email for Supabase Auth Shopkeeper mapping.
 * Never derived from the human Login ID and never exposed to clients.
 */
export function generateInternalShopkeeperIdentity(): string {
  const token = crypto.randomUUID().replace(/-/g, "");
  return `sk_${token}@${getShopkeeperEmailDomain()}`;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const prefix = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${prefix}${"*".repeat(Math.max(3, Math.min(local.length - 2, 6)))}@${domain}`;
}

/**
 * Dispatches a real 6-digit OTP email through the configured transactional provider.
 * Supports: 'resend' and 'brevo'. Never fakes delivery or prints OTP to logs.
 */
export async function sendAdminOtpEmail(params: {
  to: string;
  otp: string;
  expiresMinutes?: number;
}): Promise<{ ok: boolean; error?: string }> {
  const { provider, fromEmail, apiKey } = getOtpConfig();
  const mins = params.expiresMinutes ?? OTP_EXPIRY_MINUTES;

  if (!provider || !fromEmail || !apiKey) {
    return {
      ok: false,
      error:
        "Email OTP provider is not configured. Set ADMIN_OTP_EMAIL_PROVIDER (resend or brevo), ADMIN_OTP_FROM_EMAIL, and ADMIN_OTP_EMAIL_API_KEY in server environment variables.",
    };
  }

  const subject = "XOVER UNIFORM STORE — Admin Verification Code";
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="background:#0f2042;color:#ffffff;padding:20px 24px;">
        <h2 style="margin:0;font-size:18px;letter-spacing:0.5px;">XOVER UNIFORM STORE</h2>
        <p style="margin:4px 0 0;font-size:12px;color:#bfdbfe;">Admin Portal Verification Code</p>
      </div>
      <div style="padding:24px;color:#0f172a;">
        <p style="margin:0 0 12px;font-size:14px;">Enter the following single-use 6-digit verification code to complete your Admin Portal sign-in:</p>
        <div style="background:#f1f5f9;border:1px solid #cbd5e1;border-radius:10px;padding:16px;text-align:center;margin:16px 0;">
          <span style="font-family:monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#0f2042;">${params.otp}</span>
        </div>
        <p style="margin:0;font-size:12px;color:#475569;">This code expires in <strong>${mins} minutes</strong> and can only be used once.</p>
        <p style="margin:12px 0 0;font-size:12px;color:#64748b;">If you did not initiate this Admin login, ignore this email and review your Google account security.</p>
      </div>
    </div>
  `;
  const text = `XOVER UNIFORM STORE Admin Verification Code: ${params.otp}. Valid for ${mins} minutes. Single-use only.`;

  try {
    if (provider === "resend") {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.to],
          subject,
          html,
          text,
        }),
      });
      if (!res.ok) {
        const bodyText = await res.text();
        console.error("Resend OTP delivery failed:", res.status, bodyText.slice(0, 200));
        return { ok: false, error: "Unable to send OTP email via Resend. Check sender domain & API key." };
      }
      return { ok: true };
    }

    if (provider === "brevo") {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { email: fromEmail, name: "XOVER UNIFORM STORE" },
          to: [{ email: params.to }],
          subject,
          htmlContent: html,
          textContent: text,
        }),
      });
      if (!res.ok) {
        const bodyText = await res.text();
        console.error("Brevo OTP delivery failed:", res.status, bodyText.slice(0, 200));
        return { ok: false, error: "Unable to send OTP email via Brevo. Check sender email & API key." };
      }
      return { ok: true };
    }

    return {
      ok: false,
      error: `Unsupported ADMIN_OTP_EMAIL_PROVIDER "${provider}". Use "resend" or "brevo".`,
    };
  } catch (err) {
    console.error("OTP email network error:", err);
    return { ok: false, error: "Network error while sending verification email." };
  }
}

/**
 * Creates a fresh OTP challenge for a verified Google Admin user,
 * superseding any prior pending challenges for that user.
 */
export async function issueAdminOtpChallenge(params: {
  adminUserId: string;
  adminEmail: string;
  enforceCooldown?: boolean;
}): Promise<{
  ok: boolean;
  error?: string;
  challengeId?: string;
  expiresAt?: string;
  cooldownSeconds?: number;
}> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is missing on the server." };
  }

  const email = params.adminEmail.trim().toLowerCase();

  // Check 60s resend cooldown if requested
  if (params.enforceCooldown) {
    const { data: latest } = await adminClient
      .from("admin_login_challenges")
      .select("resend_available_at, created_at")
      .eq("admin_user_id", params.adminUserId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latest?.resend_available_at) {
      const waitMs = new Date(latest.resend_available_at).getTime() - Date.now();
      if (waitMs > 0) {
        return {
          ok: false,
          cooldownSeconds: Math.ceil(waitMs / 1000),
          error: `Please wait ${Math.ceil(waitMs / 1000)} seconds before requesting a new OTP.`,
        };
      }
    }
  }

  const otp = generateSixDigitOtp();
  const otpHash = hashOtp(otp, params.adminUserId, email);
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000).toISOString();
  const resendAvailableAt = new Date(Date.now() + OTP_RESEND_COOLDOWN_SECONDS * 1000).toISOString();

  // Supersede previous pending challenges
  await adminClient
    .from("admin_login_challenges")
    .update({ challenge_status: "SUPERSEDED" })
    .eq("admin_user_id", params.adminUserId)
    .eq("challenge_status", "PENDING");

  const { data: created, error: insertErr } = await adminClient
    .from("admin_login_challenges")
    .insert({
      admin_user_id: params.adminUserId,
      admin_email: email,
      otp_hash: otpHash,
      expires_at: expiresAt,
      resend_available_at: resendAvailableAt,
      attempts_used: 0,
      max_attempts: OTP_MAX_ATTEMPTS,
      challenge_status: "PENDING",
    })
    .select("id, expires_at")
    .single();

  if (insertErr || !created) {
    console.error("Failed to create admin challenge:", insertErr?.message);
    return { ok: false, error: "Could not initialize OTP challenge. Ensure migration 005 has been run." };
  }

  const sent = await sendAdminOtpEmail({ to: email, otp, expiresMinutes: OTP_EXPIRY_MINUTES });
  if (!sent.ok) {
    // Expire failed challenge so it can't be abused
    await adminClient
      .from("admin_login_challenges")
      .update({ challenge_status: "EXPIRED" })
      .eq("id", created.id);
    return { ok: false, error: sent.error };
  }

  return { ok: true, challengeId: created.id, expiresAt: created.expires_at };
}

/**
 * Checks whether an email is authorized in admin_allowlist.
 * If admin_allowlist is completely empty and ADMIN_ALLOWED_EMAILS includes this email,
 * securely bootstraps it into admin_allowlist.
 */
export async function isEmailInAdminAllowlist(email: string, bootstrapAllowed: string[]): Promise<boolean> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) return false;
  const normalized = email.trim().toLowerCase();

  const { data: entry } = await adminClient
    .from("admin_allowlist")
    .select("id, active")
    .eq("email", normalized)
    .maybeSingle();

  if (entry) {
    return Boolean(entry.active);
  }

  // Secure initial bootstrap via server-side ADMIN_ALLOWED_EMAILS env var
  if (bootstrapAllowed.includes(normalized)) {
    await adminClient.from("admin_allowlist").upsert(
      {
        email: normalized,
        active: true,
        notes: "Bootstrapped from server-side ADMIN_ALLOWED_EMAILS",
      },
      { onConflict: "email" }
    );
    return true;
  }

  return false;
}

/**
 * Persists a hashed OTP-verified Admin session token in Postgres and returns the raw cookie value.
 */
export async function createAdminVerifiedSession(params: {
  adminUserId: string;
  adminEmail: string;
  challengeId: string;
}): Promise<{ token: string; expiresAt: Date }> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    throw new Error("Service role client unavailable.");
  }

  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + ADMIN_SESSION_HOURS * 60 * 60 * 1000);

  await adminClient.from("admin_verified_sessions").insert({
    token_hash: tokenHash,
    admin_user_id: params.adminUserId,
    admin_email: params.adminEmail.toLowerCase(),
    challenge_id: params.challengeId,
    expires_at: expiresAt.toISOString(),
  });

  return { token, expiresAt };
}

export async function hasValidAdminVerifiedSession(adminUserId: string): Promise<boolean> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) return false;

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(ADMIN_OTP_SESSION_COOKIE)?.value;
  if (!rawToken) return false;

  const tokenHash = hashSessionToken(rawToken);
  const { data } = await adminClient
    .from("admin_verified_sessions")
    .select("id, expires_at, revoked_at, admin_user_id")
    .eq("token_hash", tokenHash)
    .eq("admin_user_id", adminUserId)
    .is("revoked_at", null)
    .maybeSingle();

  if (!data) return false;
  return new Date(data.expires_at).getTime() > Date.now();
}

export async function revokeCurrentAdminVerifiedSession(): Promise<void> {
  try {
    const adminClient = createSupabaseAdminClient();
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(ADMIN_OTP_SESSION_COOKIE)?.value;
    if (adminClient && rawToken) {
      await adminClient
        .from("admin_verified_sessions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("token_hash", hashSessionToken(rawToken));
    }
  } catch {
    // ignore revocation errors on logout
  }
}
