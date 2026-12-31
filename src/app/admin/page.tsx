"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  School,
  Shirt,
  Layers,
  Warehouse,
  ReceiptIndianRupee,
  IndianRupee,
  TrendingUp,
  Clock,
  AlertTriangle,
  Users,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PaymentStatusBadge } from "@/components/ui/badge";
import { formatDateTimeIN, formatINR } from "@/lib/utils";
import { useRealtimeTables } from "@/lib/use-realtime";

interface AnalyticsData {
  summary: {
    totalSchools: number;
    totalProducts: number;
    totalVariants: number;
    totalStockUnits: number;
    totalStockValue: number;
    todaySalesCount: number;
    todayRevenue: number;
    todayTotalBills: number;
    monthlySalesCount: number;
    monthlyRevenue: number;
    pendingPayments: number;
    pendingUpiCount: number;
    lowStockCount: number;
    activeShopkeepers: number;
  };
  charts: {
    dailySales: Array<{ date: string; revenue: number }>;
    monthlySales: Array<{ month: string; revenue: number }>;
    schoolSales: Array<{ school: string; revenue: number }>;
    productSales: Array<{ name: string; qty: number; revenue: number }>;
    shopkeeperSales: Array<{ name: string; bills: number; total: number }>;
    paymentDistribution: Array<{ name: string; value: number }>;
  };
  lowStockList: Array<{
    id: string;
    sku: string;
    product: string;
    school: string;
    size: string;
    qty: number;
    min: number;
  }>;
  recentSales: Array<{
    id: string;
    sale_number: string;
    grand_total: number;
    payment_method: string;
    payment_status: string;
    created_at: string;
    school?: { name?: string };
    shopkeeper?: { full_name?: string };
    invoices?: Array<{ invoice_number: string }>;
  }>;
  recentAudits: Array<{
    id: string;
    actor_name: string;
    action_type: string;
    entity_type: string;
    reason: string | null;
    created_at: string;
  }>;
}

const PIE_COLORS = ["#0f2042", "#2563eb"];

export default function AdminDashboardPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/analytics", { cache: "no-store" });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(
    ["stock", "sales", "payments", "schools", "products", "school_product_variants", "audit_logs"],
    load
  );

  const s = data?.summary;

  const kpis = [
    { label: "Total Schools", value: s?.totalSchools ?? 0, icon: School, href: "/admin/schools", color: "text-navy-900 bg-slate-100" },
    { label: "Total Products", value: s?.totalProducts ?? 0, icon: Shirt, href: "/admin/products", color: "text-blue-700 bg-blue-50" },
    { label: "Product Variants", value: s?.totalVariants ?? 0, icon: Layers, href: "/admin/inventory", color: "text-indigo-700 bg-indigo-50" },
    { label: "Available Stock", value: (s?.totalStockUnits ?? 0).toLocaleString("en-IN"), icon: Warehouse, href: "/admin/inventory", color: "text-emerald-700 bg-emerald-50" },
    { label: "Today's Sales", value: s?.todaySalesCount ?? 0, icon: ReceiptIndianRupee, href: "/admin/sales", color: "text-blue-700 bg-blue-50" },
    { label: "Today's Revenue", value: formatINR(s?.todayRevenue ?? 0), icon: IndianRupee, href: "/admin/payments", color: "text-emerald-700 bg-emerald-50" },
    { label: "Monthly Revenue", value: formatINR(s?.monthlyRevenue ?? 0), icon: TrendingUp, href: "/admin/reports", color: "text-navy-900 bg-slate-100" },
    { label: "Pending Payments", value: formatINR(s?.pendingPayments ?? 0), icon: Clock, href: "/admin/payments", color: "text-amber-700 bg-amber-50" },
    { label: "Low Stock Alerts", value: s?.lowStockCount ?? 0, icon: AlertTriangle, href: "/admin/inventory?filter=low", color: (s?.lowStockCount ?? 0) > 0 ? "text-red-700 bg-red-50" : "text-slate-600 bg-slate-100" },
    { label: "Active Shopkeepers", value: s?.activeShopkeepers ?? 0, icon: Users, href: "/admin/shopkeepers", color: "text-blue-700 bg-blue-50" },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Admin Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live central godown inventory, sales, payments, and store activity.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Link href="/admin/inventory">
            <Button size="sm">Add Godown Stock</Button>
          </Link>
        </div>
      </div>

      {/* Summary KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <Link key={k.label} href={k.href}>
              <Card className="hover:border-blue-300 transition-colors h-full">
                <CardContent className="p-4 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500 truncate">{k.label}</div>
                    <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums truncate">
                      {loading ? "—" : k.value}
                    </div>
                  </div>
                  <div className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${k.color}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Pending UPI Verification Callout */}
      {(s?.pendingUpiCount ?? 0) > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-amber-900">
            <Clock className="h-4 w-4 text-amber-700 shrink-0" />
            <span>
              <strong>{s?.pendingUpiCount}</strong> UPI payment(s) awaiting verification. Stock is reserved until confirmed or expired.
            </span>
          </div>
          <Link href="/admin/payments">
            <Button size="sm" variant="outline" className="border-amber-400 text-amber-900 hover:bg-amber-100">
              Review Payments
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Daily Sales Trend</CardTitle>
            <CardDescription>Recent completed revenue (INR)</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {(data?.charts.dailySales.length ?? 0) === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No sales recorded yet. Complete your first sale to view the chart.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.charts.dailySales}>
                  <defs>
                    <linearGradient id="xoverRev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip formatter={(val: number) => [formatINR(val), "Revenue"]} />
                  <Area type="monotone" dataKey="revenue" stroke="#1d4ed8" strokeWidth={2} fill="url(#xoverRev)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Payment Methods</CardTitle>
            <CardDescription>Cash vs Online UPI collections</CardDescription>
          </CardHeader>
          <CardContent className="h-64 flex flex-col items-center justify-center">
            {((data?.charts.paymentDistribution ?? []).reduce((a, b) => a + b.value, 0)) === 0 ? (
              <div className="text-xs text-slate-400">No payments recorded yet.</div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height="80%">
                  <PieChart>
                    <Pie
                      data={data?.charts.paymentDistribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={78}
                      paddingAngle={3}
                    >
                      {(data?.charts.paymentDistribution ?? []).map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: number) => formatINR(val)} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex items-center gap-5 text-xs">
                  {(data?.charts.paymentDistribution ?? []).map((item, idx) => (
                    <div key={item.name} className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="text-slate-600">{item.name}:</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatINR(item.value)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* School-wise & Product-wise Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>School-wise Sales</CardTitle>
            <CardDescription>Top performing schools by revenue</CardDescription>
          </CardHeader>
          <CardContent className="h-60">
            {(data?.charts.schoolSales.length ?? 0) === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No school sales yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.charts.schoolSales} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis dataKey="school" type="category" width={110} tick={{ fontSize: 11, fill: "#334155" }} />
                  <Tooltip formatter={(val: number) => [formatINR(val), "Revenue"]} />
                  <Bar dataKey="revenue" fill="#0f2042" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Shopkeeper Performance</CardTitle>
            <CardDescription>Sales volume per counter / staff</CardDescription>
          </CardHeader>
          <CardContent className="h-60">
            {(data?.charts.shopkeeperSales.length ?? 0) === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No shopkeeper sales yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.charts.shopkeeperSales}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#334155" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip formatter={(val: number) => [formatINR(val), "Total Sales"]} />
                  <Bar dataKey="total" fill="#2563eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom Tables: Recent Sales & Low Stock */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent Invoices &amp; Sales</CardTitle>
              <CardDescription>Live stream from POS counters</CardDescription>
            </div>
            <Link href="/admin/sales" className="text-xs font-semibold text-blue-700 hover:underline">
              View All
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Invoice</th>
                    <th className="text-left px-3 py-2.5 font-semibold">School</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Amount</th>
                    <th className="text-center px-3 py-2.5 font-semibold">Method</th>
                    <th className="text-center px-4 py-2.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.recentSales.length ?? 0) === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                        No sales recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data?.recentSales.map((sale) => (
                      <tr key={sale.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                          {sale.invoices?.[0]?.invoice_number || sale.sale_number}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 max-w-[160px] truncate">
                          {sale.school?.name || "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                          {formatINR(sale.grand_total)}
                        </td>
                        <td className="px-3 py-2.5 text-center font-medium text-slate-600">
                          {sale.payment_method}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <PaymentStatusBadge status={sale.payment_status} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Low Stock Overview</CardTitle>
              <CardDescription>Variants at or below minimum threshold</CardDescription>
            </div>
            <Link href="/admin/inventory" className="text-xs font-semibold text-blue-700 hover:underline">
              Restock
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Product</th>
                    <th className="text-left px-3 py-2.5 font-semibold">School</th>
                    <th className="text-center px-2 py-2.5 font-semibold">Size</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Stock</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Min</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.lowStockList.length ?? 0) === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-emerald-700">
                        All configured variants are above minimum stock levels.
                      </td>
                    </tr>
                  ) : (
                    data?.lowStockList.slice(0, 8).map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-medium text-slate-900">{item.product}</td>
                        <td className="px-3 py-2.5 text-slate-600 max-w-[150px] truncate">{item.school}</td>
                        <td className="px-2 py-2.5 text-center font-mono">{item.size}</td>
                        <td
                          className={`px-3 py-2.5 text-right font-bold tabular-nums ${
                            item.qty === 0 ? "text-red-700" : "text-amber-700"
                          }`}
                        >
                          {item.qty}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-500 tabular-nums">{item.min}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Audit Activity */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Latest audited actions across the store</CardDescription>
          </div>
          <Link href="/admin/audit-logs" className="text-xs font-semibold text-blue-700 hover:underline">
            Full Audit Log
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          <div className="divide-y divide-slate-100">
            {(data?.recentAudits.length ?? 0) === 0 ? (
              <div className="px-5 py-6 text-xs text-slate-400 text-center">No activity logged yet.</div>
            ) : (
              data?.recentAudits.slice(0, 6).map((a) => (
                <div key={a.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900">{a.actor_name}</span>{" "}
                    <span className="text-slate-600">performed</span>{" "}
                    <span className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-[#0f2042]">
                      {a.action_type}
                    </span>
                    {a.reason && <span className="text-slate-500 ml-2">— {a.reason}</span>}
                  </div>
                  <div className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                    {formatDateTimeIN(a.created_at)}
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
