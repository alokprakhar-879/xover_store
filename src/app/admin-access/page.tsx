"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  ArrowLeft,
  AlertCircle,
  Loader2,
  Lock,
  MailCheck,
  RefreshCw,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

function AdminAccessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const errorCode = searchParams.get("error");
  const expectedEmailParam = searchParams.get("expected");

  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Inline OTP state — ONLY shown after Google OAuth verifies an allowlisted Admin email
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [maskedEmail, setMaskedEmail] = useState<string>("");
  const [otp, setOtp] = useState("");
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);

  const checkPendingGoogleSession = useCallback(async () => {
    try {
      const res = await fetch("/api/admin-auth/send-otp", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.authenticated && data.email) {
        setVerifiedEmail(data.email);
        setEmail(data.email);
        setMaskedEmail(data.maskedEmail || data.email);
        setExpiresAt(data.expiresAt || null);
        setResendAt(data.resendAvailableAt || null);
      }
    } catch {
      // No active Google session yet — keep Step 1 Google button shown
    }
  }, []);

  useEffect(() => {
    checkPendingGoogleSession();
  }, [checkPendingGoogleSession]);

  useEffect(() => {
    if (!verifiedEmail) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [verifiedEmail]);

  const expiryLeftSec = expiresAt ? Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000)) : 0;
  const resendLeftSec = resendAt ? Math.max(0, Math.ceil((new Date(resendAt).getTime() - nowMs) / 1000)) : 0;

  const formatMmSs = (sec: number) =>
    `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

  const errorMessage = (() => {
    if (localError) return localError;
    switch (errorCode) {
      case "unauthorized":
        return "Access denied. This Google account is not on the authorized Admin allowlist.";
      case "email_mismatch":
        return `Authenticated Google account did not match the entered email${expectedEmailParam ? ` (${expectedEmailParam})` : ""}. Please try again.`;
      case "email_unverified":
        return "Your Google email address is not verified. Use a verified Google account.";
      case "not_configured":
        return "Supabase credentials are not configured yet. Update environment variables and redeploy.";
      case "missing_service_key":
        return "SUPABASE_SERVICE_ROLE_KEY is missing on the server.";
      case "oauth_failed":
        return "Google authentication could not be completed. Please try again.";
      case "missing_code":
        return "Missing OAuth authorization code. Start sign-in from this page.";
      default:
        return null;
    }
  })();

  const handleContinueWithGoogle = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setLocalError("Enter your registered Google Admin email address.");
      return;
    }

    setLoading(true);
    try {
      // Server validates allowlist & stores expected email in short-lived HttpOnly cookie.
      // For unauthorized emails, NOTHING is sent and NO OTP field is shown.
      const prep = await fetch("/api/admin-auth/prepare-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
      });
      if (!prep.ok) {
        const prepData = await prep.json().catch(() => ({}));
        setLocalError(prepData.error || "This email is not authorized for Admin Portal access.");
        setLoading(false);
        return;
      }

      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setLocalError("Supabase client is not configured.");
        setLoading(false);
        return;
      }

      const origin = window.location.origin;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${origin}/admin-access/auth/callback`,
          queryParams: {
            login_hint: trimmedEmail,
            prompt: "select_account",
          },
        },
      });

      if (error) {
        setLocalError(error.message);
        setLoading(false);
      }
    } catch {
      setLocalError("Network error. Please try again.");
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const cleaned = otp.replace(/\D/g, "").slice(0, 6);
    if (cleaned.length !== 6) {
      setLocalError("Enter the 6-digit numeric OTP sent to your email.");
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch("/api/admin-auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ otp: cleaned }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLocalError(data.error || "Invalid or expired OTP.");
        setVerifying(false);
        return;
      }
      toast.success("Admin Authentication Successful.");
      router.push(data.redirectTo || "/admin/dashboard");
      router.refresh();
    } catch {
      setLocalError("Network error while verifying OTP.");
      setVerifying(false);
    }
  };

  const handleResendOtp = async () => {
    setLocalError(null);
    setResending(true);
    try {
      const res = await fetch("/api/admin-auth/send-otp", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setLocalError(data.error || "Could not send verification code.");
        return;
      }
      toast.success("A new 6-digit OTP has been sent to your email.");
      setOtp("");
      setExpiresAt(data.expiresAt || null);
      setResendAt(new Date(Date.now() + 60 * 1000).toISOString());
    } finally {
      setResending(false);
    }
  };

  const handleSwitchAccount = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setVerifiedEmail(null);
    setMaskedEmail("");
    setOtp("");
    setEmail("");
    setLocalError(null);
  };

  return (
    <div className="min-h-screen bg-[#f4f6fa] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Home Login
        </Link>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-[#0f2042] px-6 py-6 text-white">
            <div className="flex items-center gap-3 mb-2">
              <div className="bg-white rounded-xl px-2 py-1.5 shrink-0 shadow-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo.png"
                  alt="XOVER UNIFORM STORE"
                  className="h-9 w-auto object-contain"
                />
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-widest text-blue-200 font-semibold flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3" />
                  {verifiedEmail ? "Step 2 of 2 — Email OTP" : "Step 1 of 2 — Google OAuth"}
                </div>
                <h1 className="text-base font-bold tracking-tight">
                  XOVER UNIFORM STORE — ADMIN PORTAL
                </h1>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {errorMessage && (
              <div className="flex items-start gap-2.5 rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Admin Email Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="admin_email">Registered Admin Email Address</Label>
                {verifiedEmail && (
                  <button
                    type="button"
                    onClick={handleSwitchAccount}
                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Change
                  </button>
                )}
              </div>
              <Input
                id="admin_email"
                type="email"
                autoComplete="email"
                placeholder="admin@example.com"
                value={email}
                onChange={(e) => {
                  if (!verifiedEmail) {
                    setEmail(e.target.value);
                    setLocalError(null);
                  }
                }}
                readOnly={Boolean(verifiedEmail)}
                required
                className={`h-11 ${verifiedEmail ? "bg-emerald-50 border-emerald-300 font-medium text-emerald-950" : ""}`}
              />
            </div>

            {/* Inline 6-digit OTP box — ONLY appears after Google verifies the authorized Admin email */}
            {verifiedEmail ? (
              <form onSubmit={handleVerifyOtp} className="space-y-4 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <MailCheck className="h-4 w-4 text-emerald-600" />
                    Google verified ({maskedEmail})
                  </span>
                  {expiresAt && (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums ${
                        expiryLeftSec === 0 ? "text-red-600" : "text-slate-600"
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {expiryLeftSec === 0 ? "Expired" : formatMmSs(expiryLeftSec)}
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="otp_code">Enter 6-Digit Email OTP</Label>
                  <Input
                    id="otp_code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="000000"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    required
                    autoFocus
                    className="h-14 text-center text-2xl font-mono font-bold tracking-[0.5em]"
                  />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="w-full h-12 font-semibold"
                  disabled={verifying || otp.length !== 6}
                >
                  {verifying && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{verifying ? "Verifying OTP..." : "Verify OTP & Open Dashboard"}</span>
                </Button>

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-slate-500">Need a new code?</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleResendOtp}
                    disabled={resending || resendLeftSec > 0}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`} />
                    {resendLeftSec > 0 ? `Resend in ${resendLeftSec}s` : "Send / Resend OTP"}
                  </Button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleContinueWithGoogle} className="space-y-4">
                <Button
                  type="submit"
                  disabled={loading}
                  variant="outline"
                  size="lg"
                  className="w-full h-12 font-semibold border-slate-300 hover:bg-slate-50 text-slate-900"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                  )}
                  <span>{loading ? "Connecting to Google..." : "Continue with Google"}</span>
                </Button>

                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 flex items-start gap-2">
                  <Lock className="h-3.5 w-3.5 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    After Google verifies an authorized Admin email, the 6-digit Email OTP box
                    appears right here. Unauthorized emails never trigger an OTP.
                  </span>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminAccessPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f4f6fa]" />}>
      <AdminAccessContent />
    </Suspense>
  );
}
