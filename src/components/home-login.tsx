"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  ArrowRight,
  Warehouse,
  ReceiptIndianRupee,
  QrCode,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { InstallAppPrompt } from "@/components/install-app-prompt";

export function HomeLogin({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/shopkeeper-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login_id: loginId.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid Login ID or password.");
        setLoading(false);
        return;
      }
      router.push(data.redirectTo || "/shopkeeper/dashboard");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6fa] flex flex-col">
      {/* Slim Top Brand Header */}
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="XOVER UNIFORM STORE"
            className="h-11 w-auto object-contain"
          />
          <div className="hidden sm:block leading-tight border-l border-slate-200 pl-3">
            <div className="font-bold text-sm tracking-wide text-[#0f2042]">
              XOVER UNIFORM STORE
            </div>
            <div className="text-[11px] text-slate-500">
              Smart Uniforms. Better Tomorrow.
            </div>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-slate-600">
          <Lock className="h-3.5 w-3.5 text-emerald-600" />
          <span>Authorized Staff Access Only</span>
        </div>
      </header>

      {/* Main Dual-Option Login Stage */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-4xl">
          {!configured && (
            <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start justify-between gap-4">
              <div>
                <span className="font-semibold">Setup pending:</span> Configure Supabase keys in{" "}
                <code className="bg-amber-100 px-1 rounded font-mono">.env.local</code> / Vercel
                Environment Variables to activate live authentication.
              </div>
              <Link href="/setup" className="shrink-0 font-semibold underline hover:text-amber-950">
                Setup Guide
              </Link>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* SECTION A — PRIMARY: SHOPKEEPER LOGIN */}
            <section className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              <div className="bg-[#0f2042] px-6 sm:px-8 py-6 text-white">
                <div className="flex items-center gap-4">
                  <div className="bg-white rounded-xl px-2.5 py-1.5 shadow-sm shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/logo.png"
                      alt="XOVER UNIFORM STORE"
                      className="h-11 w-auto object-contain"
                    />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-widest text-blue-200">
                      XOVER UNIFORM STORE
                    </div>
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Welcome Back</h1>
                  </div>
                </div>
              </div>

              <form onSubmit={handleLogin} className="p-6 sm:p-8 space-y-5 flex-1 flex flex-col justify-between">
                <div className="space-y-4">
                  {error && (
                    <div className="flex items-start gap-2.5 rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800">
                      <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="login_id">Login ID</Label>
                    <Input
                      id="login_id"
                      name="login_id"
                      autoComplete="username"
                      placeholder="e.g. rahul01"
                      value={loginId}
                      onChange={(e) => setLoginId(e.target.value)}
                      required
                      className="h-11"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="password">Password</Label>
                    <div className="relative">
                      <Input
                        id="password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        placeholder="Enter Password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        className="h-11 pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-4 pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    className="w-full h-12 text-sm font-semibold"
                    disabled={loading}
                  >
                    {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>{loading ? "Signing in..." : "Login"}</span>
                  </Button>

                  <div className="text-center text-[11px] text-slate-500">
                    Shopkeeper accounts are created exclusively by the Admin. No self-registration.
                  </div>
                </div>
              </form>
            </section>

            {/* SECTION B — SECONDARY: ADMIN PORTAL */}
            <aside className="lg:col-span-4 flex flex-col justify-between gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col justify-between h-full">
                <div>
                  <div className="h-10 w-10 rounded-xl bg-slate-100 border border-slate-200 text-[#0f2042] flex items-center justify-center mb-4">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Store Management
                  </div>
                  <h2 className="text-lg font-bold text-[#0f2042] mt-1">Administrator Access</h2>
                </div>

                {/* Centered Brand Logo in card body */}
                <div className="my-5 flex items-center justify-center rounded-xl bg-slate-50/70 border border-slate-100 p-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/logo.png"
                    alt="XOVER UNIFORM STORE"
                    className="w-full max-w-[200px] h-auto object-contain"
                  />
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <Link href="/admin-access" className="block">
                    <Button variant="default" className="w-full h-11 font-semibold">
                      <Lock className="h-4 w-4" />
                      <span>ADMIN PORTAL</span>
                      <ArrowRight className="h-4 w-4 ml-auto" />
                    </Button>
                  </Link>
                </div>
              </div>
            </aside>
          </div>

          {/* System Capabilities Strip */}
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { icon: Warehouse, label: "Central Godown", sub: "School-wise sizes 20–44" },
              { icon: ReceiptIndianRupee, label: "Cash & UPI Only", sub: "Atomic stock deduction" },
              { icon: QrCode, label: "Dynamic Merchant QR", sub: "A4 & 80mm thermal bills" },
            ].map(({ icon: Icon, label, sub }) => (
              <div
                key={label}
                className="rounded-xl bg-white border border-slate-200/80 px-4 py-3 flex items-center gap-3"
              >
                <Icon className="h-4 w-4 text-blue-700 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">{label}</div>
                  <div className="text-[11px] text-slate-500">{sub}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>

      <footer className="py-4 text-center text-xs text-slate-500 border-t border-slate-200 bg-white flex flex-wrap items-center justify-center gap-3 px-4">
        <span>XOVER UNIFORM STORE • INR (₹) • IST</span>
        <span>•</span>
        <Link href="/download" className="font-semibold text-blue-700 hover:underline">
          Install App (Android / iPhone / PC)
        </Link>
      </footer>
      <InstallAppPrompt />
    </div>
  );
}
