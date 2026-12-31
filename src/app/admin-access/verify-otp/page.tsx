"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  MailCheck,
  ShieldCheck,
  AlertCircle,
  Loader2,
  RefreshCw,
  ArrowLeft,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

function VerifyOtpContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialOtpErr = searchParams.get("otp_error");

  const [loading, setLoading] = useState(true);
  const [maskedEmail, setMaskedEmail] = useState("");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(initialOtpErr);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/admin-auth/send-otp", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/admin-access?error=oauth_failed");
        return;
      }
      const data = await res.json();
      setMaskedEmail(data.maskedEmail || "");
      setEmail(data.email || "");
      setExpiresAt(data.expiresAt || null);
      setResendAt(data.resendAvailableAt || null);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const expiryLeftSec = expiresAt ? Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000)) : 0;
  const resendLeftSec = resendAt ? Math.max(0, Math.ceil((new Date(resendAt).getTime() - nowMs) / 1000)) : 0;

  const formatMmSs = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleaned = otp.replace(/\D/g, "").slice(0, 6);
    if (cleaned.length !== 6) {
      setError("Enter the 6-digit numeric OTP sent to your email.");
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
        setError(data.error || "Invalid or expired OTP.");
        setVerifying(false);
        return;
      }
      toast.success("Admin Authentication Successful.");
      router.push(data.redirectTo || "/admin/dashboard");
      router.refresh();
    } catch {
      setError("Network error while verifying OTP.");
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    setResending(true);
    try {
      const res = await fetch("/api/admin-auth/send-otp", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not resend OTP.");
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

  const handleCancel = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/admin-access");
  };

  return (
    <div className="min-h-screen bg-[#f4f6fa] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md">
        <button
          type="button"
          onClick={handleCancel}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-6 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Cancel &amp; return to Admin Portal
        </button>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-[#0f2042] px-6 py-6 text-white">
            <div className="flex items-center gap-3 mb-2">
              <div className="h-10 w-10 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
                <MailCheck className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-widest text-blue-200 font-semibold">
                  Step 2 of 2 — Email OTP Verification
                </div>
                <h1 className="text-lg font-bold tracking-tight">Verify One-Time Password</h1>
              </div>
            </div>
            <p className="text-xs text-blue-100/85">
              A single-use 6-digit code was sent to your verified Google email address.
            </p>
          </div>

          {loading ? (
            <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Checking verified Google session...
            </div>
          ) : (
            <form onSubmit={handleVerify} className="p-6 space-y-5">
              <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 flex items-center justify-between gap-2 text-xs">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-700">
                    Verified Admin Email
                  </div>
                  <div className="font-mono font-bold text-[#0f2042] mt-0.5">
                    {maskedEmail || email}
                  </div>
                </div>
                <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
              </div>

              {error && (
                <div className="flex items-start gap-2.5 rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800">
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="otp_code">6-Digit OTP Code</Label>
                  {expiresAt && (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums ${
                        expiryLeftSec === 0 ? "text-red-600" : "text-slate-600"
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {expiryLeftSec === 0 ? "Expired" : `Expires in ${formatMmSs(expiryLeftSec)}`}
                    </span>
                  )}
                </div>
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
                <p className="text-[11px] text-slate-500">
                  Valid for 5 minutes • Single-use • Max 5 failed attempts.
                </p>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full h-12 font-semibold"
                disabled={verifying || otp.length !== 6}
              >
                {verifying && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{verifying ? "Verifying OTP..." : "Verify OTP"}</span>
              </Button>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-500">Didn&apos;t receive the code?</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResend}
                  disabled={resending || resendLeftSec > 0}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`} />
                  {resendLeftSec > 0 ? `Resend in ${resendLeftSec}s` : "Resend OTP"}
                </Button>
              </div>

              <div className="text-center text-[10px] text-slate-400">
                <Link href="/" className="hover:underline">
                  Return to Store Homepage
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function VerifyOtpPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f4f6fa]" />}>
      <VerifyOtpContent />
    </Suspense>
  );
}
