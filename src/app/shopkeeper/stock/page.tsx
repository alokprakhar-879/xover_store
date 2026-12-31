"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, RefreshCw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { StockStatusBadge } from "@/components/ui/badge";
import { formatINR } from "@/lib/utils";
import { useRealtimeTables } from "@/lib/use-realtime";

interface StockRow {
  id: string;
  sku: string;
  size_label: string;
  color: string;
  selling_price: number;
  min_stock_level: number;
  quantity: number;
  available_quantity: number;
  school?: { name?: string };
  product?: { name?: string; category?: { name?: string } };
  season?: { name?: string };
}

export default function ShopkeeperStockPage() {
  const [items, setItems] = useState<StockRow[]>([]);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/inventory", { cache: "no-store" });
    if (res.ok) setItems((await res.json()).items ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(["stock", "school_product_variants"], load);

  const filtered = items.filter((it) => {
    const q = search.toLowerCase();
    return (
      (it.school?.name ?? "").toLowerCase().includes(q) ||
      (it.product?.name ?? "").toLowerCase().includes(q) ||
      it.size_label.toLowerCase().includes(q) ||
      it.sku.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Available Stock</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live read-only view of the central godown. Updates made by Admin sync automatically.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={load}>
          <RefreshCw className="h-3.5 w-3.5" />
          Sync Stock
        </Button>
      </div>

      <div className="relative max-w-md">
        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <Input
          placeholder="Search school, product, size, or SKU..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 bg-white"
        />
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">School</th>
                  <th className="text-left px-3 py-3 font-semibold">Product</th>
                  <th className="text-center px-2 py-3 font-semibold">Size</th>
                  <th className="text-left px-3 py-3 font-semibold">Colour</th>
                  <th className="text-right px-3 py-3 font-semibold">Selling Price</th>
                  <th className="text-right px-3 py-3 font-semibold">Available</th>
                  <th className="text-center px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-400">No inventory found.</td></tr>
                ) : (
                  filtered.map((it) => (
                    <tr key={it.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-medium text-slate-900">{it.school?.name}</td>
                      <td className="px-3 py-2.5 text-slate-700">{it.product?.name}</td>
                      <td className="px-2 py-2.5 text-center font-mono font-bold text-[#0f2042]">{it.size_label}</td>
                      <td className="px-3 py-2.5 text-slate-500">{it.color}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{formatINR(it.selling_price)}</td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums text-blue-700">{it.available_quantity}</td>
                      <td className="px-4 py-2.5 text-center">
                        <StockStatusBadge qty={it.available_quantity} minLevel={it.min_stock_level} />
                      </td>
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
