"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useRealtimeTables } from "@/lib/use-realtime";
import { formatINR } from "@/lib/utils";

export default function ShopkeeperReportsPage() {
  const [data, setData] = useState<{
    summary: {
      todaySalesCount: number;
      todayRevenue: number;
      todayTotalBills: number;
      monthlySalesCount: number;
      monthlyRevenue: number;
      pendingPayments: number;
    };
    charts: {
      paymentDistribution: Array<{ name: string; value: number }>;
    };
  } | null>(null);

  const load = useCallback(() => {
    fetch("/api/analytics", { cache: "no-store" }).then(async (r) => {
      if (r.ok) setData(await r.json());
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(["sales", "payments", "stock"], load);

  const cash = data?.charts.paymentDistribution.find((x) => x.name === "Cash")?.value ?? 0;
  const upi = data?.charts.paymentDistribution.find((x) => x.name === "Online UPI")?.value ?? 0;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">My Reports</h1>
        <p className="text-xs text-slate-500 mt-0.5">Summary of your personal billing performance.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card><CardHeader><CardTitle>Today&apos;s Summary</CardTitle></CardHeader><CardContent className="space-y-1 text-sm"><div className="flex justify-between"><span>Bills</span><span className="font-bold">{data?.summary.todaySalesCount ?? 0}</span></div><div className="flex justify-between"><span>Total Billed</span><span className="font-bold tabular-nums">{formatINR(data?.summary.todayTotalBills ?? 0)}</span></div><div className="flex justify-between"><span>Collected</span><span className="font-bold text-emerald-700 tabular-nums">{formatINR(data?.summary.todayRevenue ?? 0)}</span></div></CardContent></Card>
        <Card><CardHeader><CardTitle>Monthly Summary</CardTitle></CardHeader><CardContent className="space-y-1 text-sm"><div className="flex justify-between"><span>Bills</span><span className="font-bold">{data?.summary.monthlySalesCount ?? 0}</span></div><div className="flex justify-between"><span>Total Sales</span><span className="font-bold tabular-nums">{formatINR(data?.summary.monthlyRevenue ?? 0)}</span></div><div className="flex justify-between"><span>Pending</span><span className="font-bold text-amber-700 tabular-nums">{formatINR(data?.summary.pendingPayments ?? 0)}</span></div></CardContent></Card>
        <Card><CardHeader><CardTitle>Collection Breakdown</CardTitle></CardHeader><CardContent className="space-y-1 text-sm"><div className="flex justify-between"><span>Cash</span><span className="font-bold tabular-nums">{formatINR(cash)}</span></div><div className="flex justify-between"><span>Online UPI</span><span className="font-bold text-blue-700 tabular-nums">{formatINR(upi)}</span></div></CardContent></Card>
      </div>
    </div>
  );
}
