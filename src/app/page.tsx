import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ShieldCheck,
  Store,
  ArrowRight,
  Warehouse,
  ReceiptIndianRupee,
  QrCode,
  BarChart3,
  Lock,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const configured = isSupabaseConfigured();
  if (configured) {
    const user = await getSessionUser();
    if (user?.role === "admin") redirect("/admin");
    if (user?.role === "shopkeeper") redirect("/shopkeeper");
  }

  return (
    <div className="min-h-screen bg-[#f4f6fa] flex flex-col">
      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-[#0f2042] text-white flex items-center justify-center font-bold text-sm">
            XO
          </div>
          <div>
            <div className="font-bold text-sm tracking-wide text-[#0f2042]">
              XOVER UNIFORM STORE
            </div>
            <div className="text-[11px] text-slate-500">
              Internal Godown Inventory &amp; POS System
            </div>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-slate-600">
          <Lock className="h-3.5 w-3.5 text-emerald-600" />
          <span>Authorized Staff Access Only</span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-12">
        <div className="max-w-4xl w-full">
          {!configured && (
            <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start justify-between gap-4">
              <div>
                <span className="font-semibold">Database setup pending:</span> Copy{" "}
                <code className="bg-amber-100 px-1 rounded font-mono">.env.example</code> to{" "}
                <code className="bg-amber-100 px-1 rounded font-mono">.env.local</code> and run the
                Supabase SQL migrations to activate live authentication &amp; inventory sync.
              </div>
              <Link
                href="/setup"
                className="shrink-0 font-semibold underline hover:text-amber-950"
              >
                Setup Guide
              </Link>
            </div>
          )}

          <div className="text-center mb-10">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800 mb-4">
              Central Godown Management &amp; Retail Billing
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0f2042]">
              XOVER UNIFORM STORE
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-600 max-w-2xl mx-auto">
              Unified school-wise uniform inventory, size 20–44 variant control, real-time stock
              deduction, Cash &amp; Merchant UPI QR billing, and automated invoicing.
            </p>
          </div>

          {/* Two Distinct Role Portals */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
            {/* Admin Portal Card */}
            <Link
              href="/login/admin"
              className="group rounded-2xl bg-white border border-slate-200 hover:border-[#0f2042] p-7 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div>
                <div className="h-12 w-12 rounded-xl bg-[#0f2042] text-white flex items-center justify-center mb-5">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div className="text-xs font-semibold uppercase tracking-wider text-blue-700 mb-1">
                  Google OAuth Required
                </div>
                <h2 className="text-xl font-bold text-slate-900">Admin Portal</h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Control schools, uniform seasons, categories, size-wise pricing, central godown
                  stock, shopkeeper accounts, payment verification, returns, and reports.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-semibold text-[#0f2042]">
                <span>Sign in with Google</span>
                <ArrowRight className="h-4 w-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            {/* Shopkeeper POS Portal Card */}
            <Link
              href="/login/shopkeeper"
              className="group rounded-2xl bg-white border border-slate-200 hover:border-blue-700 p-7 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div>
                <div className="h-12 w-12 rounded-xl bg-blue-700 text-white flex items-center justify-center mb-5">
                  <Store className="h-6 w-6" />
                </div>
                <div className="text-xs font-semibold uppercase tracking-wider text-blue-700 mb-1">
                  Staff Login ID &amp; Password
                </div>
                <h2 className="text-xl font-bold text-slate-900">Shopkeeper POS</h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Fast school uniform billing desk: search active schools, check live godown stock,
                  collect Cash or verified UPI QR payments, and print A4 or 80mm bills.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-semibold text-blue-700">
                <span>Open Shopkeeper Login</span>
                <ArrowRight className="h-4 w-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
          </div>

          {/* Core Capabilities Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { icon: Warehouse, label: "Central Godown", sub: "Sizes 20–44 & Alpha" },
              { icon: ReceiptIndianRupee, label: "Cash & UPI Only", sub: "Zero COD Policy" },
              { icon: QrCode, label: "Dynamic UPI QR", sub: "UTR Verification" },
              { icon: BarChart3, label: "Live Analytics", sub: "A4 & 80mm Invoices" },
            ].map(({ icon: Icon, label, sub }) => (
              <div
                key={label}
                className="rounded-xl bg-white border border-slate-200/80 px-4 py-3 flex items-center gap-3"
              >
                <Icon className="h-5 w-5 text-blue-700 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">{label}</div>
                  <div className="text-[11px] text-slate-500 truncate">{sub}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>

      <footer className="py-4 text-center text-xs text-slate-500 border-t border-slate-200 bg-white">
        XOVER UNIFORM STORE • Central Inventory &amp; Point of Sale Management • INR (₹) • Asia/Kolkata
      </footer>
    </div>
  );
}
