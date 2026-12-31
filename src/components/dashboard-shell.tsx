"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  School,
  CalendarRange,
  Tags,
  Shirt,
  Warehouse,
  Users,
  ReceiptIndianRupee,
  Wallet,
  RotateCcw,
  BarChart3,
  Settings,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  ShoppingCart,
  PackageSearch,
  History,
  CreditCard,
  FileBarChart2,
  UserCircle,
  Globe,
  Radio,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language-provider";
import type { Profile } from "@/types/database";

interface NavItem {
  labelKey:
    | "dashboard"
    | "schools"
    | "seasons"
    | "categories"
    | "products"
    | "inventory"
    | "shopkeepers"
    | "sales"
    | "payments"
    | "returns"
    | "reports"
    | "settings"
    | "auditLogs"
    | "newSale"
    | "availableStock"
    | "salesHistory"
    | "paymentHistory"
    | "myReports"
    | "myProfile";
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_NAV: NavItem[] = [
  { labelKey: "dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
  { labelKey: "schools", href: "/admin/schools", icon: School },
  { labelKey: "seasons", href: "/admin/seasons", icon: CalendarRange },
  { labelKey: "categories", href: "/admin/categories", icon: Tags },
  { labelKey: "products", href: "/admin/products", icon: Shirt },
  { labelKey: "inventory", href: "/admin/inventory", icon: Warehouse },
  { labelKey: "shopkeepers", href: "/admin/shopkeepers", icon: Users },
  { labelKey: "sales", href: "/admin/sales", icon: ReceiptIndianRupee },
  { labelKey: "payments", href: "/admin/payments", icon: Wallet },
  { labelKey: "returns", href: "/admin/returns", icon: RotateCcw },
  { labelKey: "reports", href: "/admin/reports", icon: BarChart3 },
  { labelKey: "settings", href: "/admin/settings", icon: Settings },
  { labelKey: "auditLogs", href: "/admin/audit-logs", icon: ShieldCheck },
];

const SHOPKEEPER_NAV: NavItem[] = [
  { labelKey: "dashboard", href: "/shopkeeper/dashboard", icon: LayoutDashboard },
  { labelKey: "newSale", href: "/shopkeeper/new-sale", icon: ShoppingCart },
  { labelKey: "availableStock", href: "/shopkeeper/stock", icon: PackageSearch },
  { labelKey: "salesHistory", href: "/shopkeeper/sales", icon: History },
  { labelKey: "paymentHistory", href: "/shopkeeper/payments", icon: CreditCard },
  { labelKey: "myReports", href: "/shopkeeper/reports", icon: FileBarChart2 },
  { labelKey: "myProfile", href: "/shopkeeper/profile", icon: UserCircle },
];

interface DashboardShellProps {
  role: "admin" | "shopkeeper";
  profile: Profile;
  realtimeConnected?: boolean;
  children: React.ReactNode;
}

export function DashboardShell({
  role,
  profile,
  realtimeConnected = true,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang, toggleLang, tr } = useLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = role === "admin" ? ADMIN_NAV : SHOPKEEPER_NAV;

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push(role === "admin" ? "/admin-access" : "/");
    router.refresh();
  };

  const isActive = (href: string) => {
    if (href === "/admin/dashboard") return pathname === "/admin" || pathname === "/admin/dashboard";
    if (href === "/shopkeeper/dashboard") return pathname === "/shopkeeper" || pathname === "/shopkeeper/dashboard";
    if (href === "/shopkeeper/new-sale") return pathname === "/shopkeeper/new-sale" || pathname === "/shopkeeper/pos";
    return pathname.startsWith(href);
  };

  return (
    <div className="min-h-screen flex bg-[#f4f6fa]">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden no-print"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-64 bg-[#0f2042] text-white flex flex-col transition-transform duration-200 lg:translate-x-0 lg:static lg:z-auto no-print shrink-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
          <Link href={role === "admin" ? "/admin/dashboard" : "/shopkeeper/dashboard"} className="flex items-center gap-2.5 min-w-0">
            <div className="bg-white rounded-lg px-1.5 py-1 shadow-xs shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="XOVER"
                className="h-7 w-auto object-contain"
              />
            </div>
            <div className="leading-tight min-w-0">
              <div className="font-bold text-sm tracking-wide truncate">XOVER</div>
              <div className="text-[10px] text-blue-200/80 uppercase tracking-widest truncate">
                {role === "admin" ? tr("adminPortal") : tr("shopkeeperPortal")}
              </div>
            </div>
          </Link>
          <button
            className="lg:hidden p-1 rounded-md text-blue-200 hover:bg-white/10"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-blue-100/80 hover:bg-white/10 hover:text-white"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{tr(item.labelKey)}</span>
              </Link>
            );
          })}
        </nav>

        {/* Footer / Logout */}
        <div className="p-3 border-t border-white/10">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-blue-100/80 hover:bg-red-600/20 hover:text-red-200 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>{tr("logout")}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#0f2042] truncate">{tr("brand")}</div>
              <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-500">
                <Radio
                  className={cn(
                    "h-3 w-3",
                    realtimeConnected ? "text-emerald-600" : "text-amber-500"
                  )}
                />
                <span>{realtimeConnected ? tr("liveSynced") : "Connecting..."}</span>
                <span>•</span>
                <span>INR (₹) • IST</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {role === "shopkeeper" && (
              <Link
                href="/shopkeeper/new-sale"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-3 py-1.5 text-xs font-semibold transition-colors"
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                {tr("newSale")}
              </Link>
            )}

            <button
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
              title="Toggle English / Hindi"
            >
              <Globe className="h-3.5 w-3.5 text-blue-700" />
              {lang === "en" ? "हिंदी" : "EN"}
            </button>

            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="h-8 w-8 rounded-full bg-[#0f2042] text-white flex items-center justify-center text-xs font-bold uppercase shrink-0">
                {(profile.full_name || "U").slice(0, 2)}
              </div>
              <div className="hidden md:block leading-tight">
                <div className="text-xs font-semibold text-slate-900 max-w-[140px] truncate">
                  {profile.full_name}
                </div>
                <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                  {role}
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
