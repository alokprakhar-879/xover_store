"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ShoppingCart, IndianRupee, Receipt, Clock, PackageSearch, ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PaymentStatusBadge } from "@/components/ui/badge";
import { formatDateTimeIN, formatINR } from "@/lib/utils";
import { useRealtimeTables } from "@/lib/use-realtime";

export default function ShopkeeperDashboardPage() {
  const [data, setData] = useState<{
    summary: {
      todaySalesCount: number;
      todayRevenue: number;
      todayTotalBills: number;
      pendingPayments: number;
      pendingUpiCount: number;
    };
    recentSales: Array<{
      id: string;
      sale_number: string;
      grand_total: number;
      payment_method: string;
      payment_status: string;
      created_at: string;
      school?: { name?: string };
      invoices?: Array<{ invoice_number: string }>;
    }>;
  } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/analytics", { cache: "no-store" });
    if (res.ok) setData(await res.json());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(["sales", "payments", "stock"], load);

  const s = data?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Shopkeeper Dashboard</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Fast school uniform billing connected live to the central godown.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/shopkeeper/stock">
            <Button variant="outline">
              <PackageSearch className="h-4 w-4" />
              Check Stock
            </Button>
          </Link>
          <Link href="/shopkeeper/new-sale">
            <Button variant="primary" size="lg">
              <ShoppingCart className="h-4 w-4" />
              Start New Sale
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-500">Today&apos;s Sales</div>
              <div className="text-xl font-bold tabular-nums mt-1">{formatINR(s?.todayTotalBills ?? 0)}</div>
            </div>
            <div className="h-9 w-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
              <Receipt className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-500">Today&apos;s Collection</div>
              <div className="text-xl font-bold tabular-nums text-emerald-700 mt-1">{formatINR(s?.todayRevenue ?? 0)}</div>
            </div>
            <div className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <IndianRupee className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-500">Number of Bills</div>
              <div className="text-xl font-bold tabular-nums mt-1">{s?.todaySalesCount ?? 0}</div>
            </div>
            <div className="h-9 w-9 rounded-lg bg-slate-100 text-[#0f2042] flex items-center justify-center">
              <ShoppingCart className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-500">Pending Balances</div>
              <div className="text-xl font-bold tabular-nums text-amber-700 mt-1">{formatINR(s?.pendingPayments ?? 0)}</div>
            </div>
            <div className="h-9 w-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <Clock className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
      </div>

      {(s?.pendingUpiCount ?? 0) > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-900">
          <span>
            You have <strong>{s?.pendingUpiCount}</strong> UPI payment(s) awaiting bank verification.
          </span>
          <Link href="/shopkeeper/payments" className="font-semibold underline inline-flex items-center gap-1">
            Verify Now <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle>Recent Sales</CardTitle>
          <Link href="/shopkeeper/sales" className="text-xs font-semibold text-blue-700 hover:underline">
            Sales History
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">Invoice</th>
                  <th className="text-left px-3 py-2.5 font-semibold">School</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Time</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Total</th>
                  <th className="text-center px-3 py-2.5 font-semibold">Method</th>
                  <th className="text-center px-4 py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.recentSales.length ?? 0) === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      No bills created today. Click &ldquo;Start New Sale&rdquo; to begin billing!
                    </td>
                  </tr>
                ) : (
                  data?.recentSales.map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                        {sale.invoices?.[0]?.invoice_number || sale.sale_number}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{sale.school?.name}</td>
                      <td className="px-3 py-2.5 text-slate-500 tabular-nums">{formatDateTimeIN(sale.created_at)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{formatINR(sale.grand_total)}</td>
                      <td className="px-3 py-2.5 text-center font-medium">{sale.payment_method}</td>
                      <td className="px-4 py-2.5 text-center"><PaymentStatusBadge status={sale.payment_status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
