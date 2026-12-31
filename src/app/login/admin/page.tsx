"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ShieldCheck, ArrowLeft, AlertCircle, Loader2 } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

function AdminLoginContent() {
  const searchParams = useSearchParams();
  const errorCode = searchParams.get("error");
  const blockedEmail = searchParams.get("email");
  const nextPath = searchParams.get("next") || "/admin";
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const errorMessage = (() => {
    if (localError) return localError;
    switch (errorCode) {
      case "unauthorized":
        return `Access denied for ${blockedEmail || "this Google account"}. Only explicitly authorized Admin email addresses can access the Admin Dashboard.`;
      case "not_configured":
        return "Supabase credentials are not configured yet. Please complete .env.local setup.";
      case "missing_service_key":
        return "SUPABASE_SERVICE_ROLE_KEY is missing on the server. Add it to verify Admin roles securely.";
      case "oauth_failed":
        return "Google Sign-In could not be completed. Please try again.";
      default:
        return null;
    }
  })();

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setLocalError(
        "Supabase is not configured. Copy .env.example to .env.local and add your project credentials."
      );
      return;
    }

    setLoading(true);
    const origin = window.location.origin;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${origin}/api/auth/callback?next=${encodeURIComponent(nextPath)}`,
        queryParams: {
          prompt: "select_account",
        },
      },
    });

    if (error) {
      setLocalError(error.message);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6fa] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to portal selection
        </Link>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-[#0f2042] px-6 py-6 text-white">
            <div className="flex items-center gap-3 mb-3">
              <div className="h-10 w-10 rounded-xl bg-blue-600 flex items-center justify-center">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-widest text-blue-200 font-semibold">
                  XOVER UNIFORM STORE
                </div>
                <h1 className="text-lg font-bold">Admin Sign In</h1>
              </div>
            </div>
            <p className="text-xs text-blue-100/80 leading-relaxed">
              Secure Google OAuth authentication. Only authorized administrator accounts listed in
              server configuration can sign in.
            </p>
          </div>

          <div className="p-6 space-y-5">
            {errorMessage && (
              <div className="flex items-start gap-2.5 rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <Button
              onClick={handleGoogleSignIn}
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
              <span>{loading ? "Redirecting to Google..." : "Continue with Google"}</span>
            </Button>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 space-y-1">
              <div className="font-semibold text-slate-800">Security Policy</div>
              <ul className="list-disc list-inside space-y-0.5">
                <li>No public Admin registration is available.</li>
                <li>Role verification is enforced on the server &amp; database (RLS).</li>
                <li>Shopkeepers should use the separate Shopkeeper POS login.</li>
              </ul>
            </div>

            <div className="text-center pt-1">
              <Link
                href="/login/shopkeeper"
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                Looking for Shopkeeper POS Login?
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f4f6fa]" />}>
      <AdminLoginContent />
    </Suspense>
  );
}
