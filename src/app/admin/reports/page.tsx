"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRealtimeTables } from "@/lib/use-realtime";
import { downloadCsv, formatINR } from "@/lib/utils";

interface ReportPayload {
  summary: {
    todayRevenue: number;
    todaySalesCount: number;
    monthlyRevenue: number;
    monthlySalesCount: number;
    pendingPayments: number;
    totalStockUnits: number;
    totalStockValue: number;
    lowStockCount: number;
  };
  charts: {
    schoolSales: Array<{ school: string; revenue: number }>;
    productSales: Array<{ name: string; qty: number; revenue: number }>;
    sizeSales?: Array<{ size: string; qty: number; revenue: number }>;
    schoolProductSales?: Array<{ school: string; product: string; qty: number; revenue: number }>;
    shopkeeperSales: Array<{
      name: string;
      bills: number;
      units: number;
      total: number;
      cash: number;
      upi: number;
      pending: number;
    }>;
    paymentDistribution: Array<{ name: string; value: number }>;
  };
  lowStockList: Array<{ sku: string; product: string; school: string; size: string; qty: number; min: number }>;
}

export default function AdminReportsPage() {
  const [data, setData] = useState<ReportPayload | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    const res = await fetch(`/api/analytics?${qs.toString()}`, { cache: "no-store" });
    if (res.ok) setData(await res.json());
  }, [from, to]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(["sales", "payments", "stock", "school_product_variants", "schools", "products"], load);

  const exportShopkeeperCsv = () => {
    if (!data) return;
    downloadCsv(
      "xover-shopkeeper-report.csv",
      ["Shopkeeper", "Bills", "Units Sold", "Total Sales", "Cash", "UPI", "Pending Balance"],
      data.charts.shopkeeperSales.map((s) => [s.name, s.bills, s.units, s.total, s.cash, s.upi, s.pending])
    );
  };

  const exportProductsCsv = () => {
    if (!data) return;
    downloadCsv(
      "xover-product-performance.csv",
      ["Product", "Units Sold", "Revenue (INR)"],
      data.charts.productSales.map((p) => [p.name, p.qty, p.revenue])
    );
  };

  const exportLowStockCsv = () => {
    if (!data) return;
    downloadCsv(
      "xover-low-stock-report.csv",
      ["SKU", "School", "Product", "Size", "Current Stock", "Min Alert Level"],
      data.lowStockList.map((i) => [i.sku, i.school, i.product, i.size, i.qty, i.min])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Reports &amp; Analytics</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            All figures are calculated dynamically from live PostgreSQL records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-36 h-9" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-36 h-9" />
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print Report
          </Button>
        </div>
      </div>

      {/* Headline Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card><CardContent className="p-4"><div className="text-[11px] text-slate-500">Today&apos;s Revenue</div><div className="text-xl font-bold tabular-nums">{formatINR(data?.summary.todayRevenue ?? 0)}</div><div className="text-[11px] text-slate-400">{data?.summary.todaySalesCount ?? 0} bills</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-[11px] text-slate-500">Monthly Revenue</div><div className="text-xl font-bold tabular-nums">{formatINR(data?.summary.monthlyRevenue ?? 0)}</div><div className="text-[11px] text-slate-400">{data?.summary.monthlySalesCount ?? 0} bills</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-[11px] text-slate-500">Godown Stock Value</div><div className="text-xl font-bold tabular-nums">{formatINR(data?.summary.totalStockValue ?? 0)}</div><div className="text-[11px] text-slate-400">{data?.summary.totalStockUnits ?? 0} units</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-[11px] text-slate-500">Pending Balances</div><div className="text-xl font-bold tabular-nums text-amber-700">{formatINR(data?.summary.pendingPayments ?? 0)}</div><div className="text-[11px] text-slate-400">{data?.summary.lowStockCount ?? 0} low stock items</div></CardContent></Card>
      </div>

      {/* Shopkeeper Performance Table */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle>Shopkeeper Performance Report</CardTitle>
          <Button size="sm" variant="outline" onClick={exportShopkeeperCsv} className="no-print">
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">Shopkeeper</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Bills</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Units Sold</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Total Sales</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Cash</th>
                  <th className="text-right px-3 py-2.5 font-semibold">UPI</th>
                  <th className="text-right px-4 py-2.5 font-semibold">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.charts.shopkeeperSales.length ?? 0) === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400">No data in range.</td></tr>
                ) : (
                  data?.charts.shopkeeperSales.map((s) => (
                    <tr key={s.name}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{s.name}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{s.bills}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{s.units}</td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums">{formatINR(s.total)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(s.cash)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(s.upi)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-red-700">{formatINR(s.pending)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Product & Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle>Product Performance</CardTitle>
            <Button size="sm" variant="outline" onClick={exportProductsCsv} className="no-print">
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">Product</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Units</th>
                  <th className="text-right px-4 py-2.5 font-semibold">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.charts.productSales.length ?? 0) === 0 ? (
                  <tr><td colSpan={3} className="px-4 py-6 text-center text-slate-400">No product sales yet.</td></tr>
                ) : (
                  data?.charts.productSales.map((p) => (
                    <tr key={p.name}>
                      <td className="px-4 py-2.5 font-medium">{p.name}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{p.qty}</td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatINR(p.revenue)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle>Low / Out of Stock Inventory</CardTitle>
            <Button size="sm" variant="outline" onClick={exportLowStockCsv} className="no-print">
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">School / Product</th>
                  <th className="text-center px-2 py-2.5 font-semibold">Size</th>
                  <th className="text-right px-4 py-2.5 font-semibold">Stock / Min</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.lowStockList.length ?? 0) === 0 ? (
                  <tr><td colSpan={3} className="px-4 py-6 text-center text-emerald-700">All variants healthy.</td></tr>
                ) : (
                  data?.lowStockList.map((i) => (
                    <tr key={i.sku}>
                      <td className="px-4 py-2.5"><div className="font-medium">{i.product}</div><div className="text-[10px] text-slate-500">{i.school}</div></td>
                      <td className="px-2 py-2.5 text-center font-mono">{i.size}</td>
                      <td className="px-4 py-2.5 text-right font-bold tabular-nums text-red-700">{i.qty} / {i.min}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
      {/* Size-wise Sales & School-wise Product Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Size-wise Sales</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">Size</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Units Sold</th>
                  <th className="text-right px-4 py-2.5 font-semibold">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.charts.sizeSales?.length ?? 0) === 0 ? (
                  <tr><td colSpan={3} className="px-4 py-6 text-center text-slate-400">No size sales yet.</td></tr>
                ) : (
                  data?.charts.sizeSales?.map((sz) => (
                    <tr key={sz.size}>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#0f2042]">Size {sz.size}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{sz.qty}</td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatINR(sz.revenue)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>School-wise Product Performance</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">School / Product</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Units</th>
                  <th className="text-right px-4 py-2.5 font-semibold">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.charts.schoolProductSales?.length ?? 0) === 0 ? (
                  <tr><td colSpan={3} className="px-4 py-6 text-center text-slate-400">No sales yet.</td></tr>
                ) : (
                  data?.charts.schoolProductSales?.map((row) => (
                    <tr key={`${row.school}-${row.product}`}>
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{row.product}</div>
                        <div className="text-[10px] text-slate-500">{row.school}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{row.qty}</td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatINR(row.revenue)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
