"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, SlidersHorizontal, History, Search, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Badge, StockStatusBadge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { formatDateTimeIN, formatINR } from "@/lib/utils";
import { useRealtimeTables } from "@/lib/use-realtime";

interface InventoryRow {
  id: string;
  sku: string;
  size_label: string;
  color: string;
  selling_price: number;
  cost_price: number;
  min_stock_level: number;
  quantity: number;
  reserved_quantity: number;
  damaged_quantity: number;
  available_quantity: number;
  school?: { id: string; name: string; code: string } | null;
  product?: { id: string; name: string; category?: { name: string } | null } | null;
  season?: { id: string; name: string } | null;
}

interface MovementRow {
  id: string;
  movement_type: string;
  quantity_change: number;
  previous_stock: number;
  new_stock: number;
  purchase_cost: number | null;
  reason: string | null;
  notes: string | null;
  created_at: string;
  variant?: {
    sku: string;
    size_label: string;
    color: string;
    school?: { name: string };
    product?: { name: string };
  };
  actor?: { full_name: string };
}

export default function AdminInventoryPage() {
  const [items, setItems] = useState<InventoryRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [tab, setTab] = useState<"stock" | "movements">("stock");
  const [filter, setFilter] = useState<"all" | "low" | "out">("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [stockModal, setStockModal] = useState<{
    mode: "ADD" | "ADJUST";
    variant?: InventoryRow;
  } | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [qty, setQty] = useState("10");
  const [movementType, setMovementType] = useState<
    "PURCHASE_ENTRY" | "OPENING_STOCK" | "MANUAL_ADJUSTMENT" | "DAMAGE"
  >("PURCHASE_ENTRY");
  const [purchaseCost, setPurchaseCost] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/inventory?movements=true&filter=${filter}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setItems(data.items ?? []);
        setMovements(data.movements ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(["stock", "school_product_variants"], load);

  const openAddStock = (v?: InventoryRow) => {
    setStockModal({ mode: "ADD", variant: v });
    setSelectedVariantId(v?.id || items[0]?.id || "");
    setQty("10");
    setMovementType("PURCHASE_ENTRY");
    setPurchaseCost(v?.cost_price ? String(v.cost_price) : "");
    setSupplierName("");
    setReason("");
    setNotes("");
  };

  const openAdjustStock = (v: InventoryRow) => {
    setStockModal({ mode: "ADJUST", variant: v });
    setSelectedVariantId(v.id);
    setQty("-1");
    setMovementType("MANUAL_ADJUSTMENT");
    setPurchaseCost("");
    setSupplierName("");
    setReason("");
    setNotes("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVariantId) return;
    const change = Number(qty);
    if (!change || Number.isNaN(change)) {
      toast.error("Enter a valid non-zero quantity.");
      return;
    }
    if (stockModal?.mode === "ADJUST" && !reason.trim()) {
      toast.error("A reason is required for stock adjustments and damage records.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          school_product_variant_id: selectedVariantId,
          quantity_change: stockModal?.mode === "ADD" ? Math.abs(change) : change,
          movement_type: movementType,
          purchase_cost: purchaseCost ? Number(purchaseCost) : null,
          supplier_name: supplierName || null,
          purchase_date: purchaseDate || null,
          reason: reason || null,
          notes: notes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update stock");
        return;
      }
      toast.success(
        `Stock updated: ${data.result.previous_stock} → ${data.result.new_stock} pcs`
      );
      setStockModal(null);
      load();
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = items.filter((it) => {
    const q = search.toLowerCase();
    return (
      it.sku.toLowerCase().includes(q) ||
      (it.product?.name ?? "").toLowerCase().includes(q) ||
      (it.school?.name ?? "").toLowerCase().includes(q) ||
      it.size_label.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">
            Central Godown Inventory
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Single source of truth shared across Admin and all Shopkeeper POS counters. Zero negative stock enforced.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={load}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Sync
          </Button>
          <Button onClick={() => openAddStock()} disabled={items.length === 0}>
            <Plus className="h-4 w-4" />
            Add Stock Entry
          </Button>
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant={tab === "stock" ? "default" : "outline"} onClick={() => setTab("stock")}>
            Live Stock ({items.length})
          </Button>
          <Button
            size="sm"
            variant={tab === "movements" ? "default" : "outline"}
            onClick={() => setTab("movements")}
          >
            <History className="h-3.5 w-3.5" />
            Movement History
          </Button>
        </div>

        {tab === "stock" && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Search school, product, size, SKU..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9 bg-white w-64"
              />
            </div>
            {(["all", "low", "out"] as const).map((f) => (
              <Button
                key={f}
                size="sm"
                variant={filter === f ? "primary" : "outline"}
                onClick={() => setFilter(f)}
              >
                {f === "all" ? "All" : f === "low" ? "Low Stock" : "Out of Stock"}
              </Button>
            ))}
          </div>
        )}
      </div>

      {tab === "stock" ? (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">SKU / Product</th>
                    <th className="text-left px-3 py-3 font-semibold">School</th>
                    <th className="text-center px-2 py-3 font-semibold">Size</th>
                    <th className="text-right px-3 py-3 font-semibold">Price</th>
                    <th className="text-right px-3 py-3 font-semibold">Godown Qty</th>
                    <th className="text-right px-3 py-3 font-semibold">Reserved</th>
                    <th className="text-right px-3 py-3 font-semibold">Available</th>
                    <th className="text-center px-3 py-3 font-semibold">Status</th>
                    <th className="text-right px-4 py-3 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                        No variants found. Assign products &amp; sizes to a school first.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((it) => (
                      <tr key={it.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-slate-900">{it.product?.name}</div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {it.sku} • {it.color}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">{it.school?.name}</td>
                        <td className="px-2 py-2.5 text-center font-mono font-bold text-[#0f2042]">
                          {it.size_label}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                          {formatINR(it.selling_price)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums text-slate-900">
                          {it.quantity}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">
                          {it.reserved_quantity}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums text-blue-700">
                          {it.available_quantity}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <StockStatusBadge qty={it.quantity} minLevel={it.min_stock_level} />
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button size="sm" variant="primary" onClick={() => openAddStock(it)}>
                              <Plus className="h-3 w-3" />
                              Add
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => openAdjustStock(it)}>
                              <SlidersHorizontal className="h-3 w-3" />
                              Adjust
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Date &amp; Time</th>
                    <th className="text-left px-3 py-3 font-semibold">Type</th>
                    <th className="text-left px-3 py-3 font-semibold">Item / Size</th>
                    <th className="text-right px-3 py-3 font-semibold">Prev</th>
                    <th className="text-right px-3 py-3 font-semibold">Change</th>
                    <th className="text-right px-3 py-3 font-semibold">New</th>
                    <th className="text-left px-3 py-3 font-semibold">Reason / Ref</th>
                    <th className="text-left px-4 py-3 font-semibold">By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                        No stock movements recorded yet.
                      </td>
                    </tr>
                  ) : (
                    movements.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 text-slate-500 tabular-nums whitespace-nowrap">
                          {formatDateTimeIN(m.created_at)}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={m.quantity_change > 0 ? "success" : m.quantity_change < 0 ? "danger" : "default"}>
                            {m.movement_type}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-900">
                            {m.variant?.product?.name} (Size {m.variant?.size_label})
                          </div>
                          <div className="text-[10px] text-slate-500">{m.variant?.school?.name}</div>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{m.previous_stock}</td>
                        <td
                          className={`px-3 py-2.5 text-right font-bold tabular-nums ${
                            m.quantity_change > 0
                              ? "text-emerald-700"
                              : m.quantity_change < 0
                              ? "text-red-700"
                              : "text-slate-500"
                          }`}
                        >
                          {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums">{m.new_stock}</td>
                        <td className="px-3 py-2.5 text-slate-600 max-w-[200px] truncate">
                          {m.reason || m.notes || "—"}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">{m.actor?.full_name || "System"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Add / Adjust Stock Modal */}
      <Modal
        open={Boolean(stockModal)}
        onClose={() => setStockModal(null)}
        title={stockModal?.mode === "ADD" ? "Add Godown Stock" : "Authorized Stock Adjustment"}
        description={
          stockModal?.mode === "ADD"
            ? "Record opening stock or new supplier purchase entry."
            : "Every manual adjustment or damage entry requires a reason and is permanently audited."
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <Label>School / Product / Size Variant *</Label>
            <Select
              value={selectedVariantId}
              onChange={(e) => setSelectedVariantId(e.target.value)}
              disabled={Boolean(stockModal?.variant)}
              required
            >
              {items.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.school?.name} — {it.product?.name} (Size {it.size_label}, {it.color}) [Qty: {it.quantity}]
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Movement Type</Label>
              <Select
                value={movementType}
                onChange={(e) => setMovementType(e.target.value as typeof movementType)}
              >
                {stockModal?.mode === "ADD" ? (
                  <>
                    <option value="PURCHASE_ENTRY">New Purchase Entry</option>
                    <option value="OPENING_STOCK">Opening Stock</option>
                  </>
                ) : (
                  <>
                    <option value="MANUAL_ADJUSTMENT">Manual Adjustment</option>
                    <option value="DAMAGE">Damage / Unsellable</option>
                  </>
                )}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>
                {stockModal?.mode === "ADD" ? "Quantity to Add *" : "Quantity Change (+/-) *"}
              </Label>
              <Input
                type="number"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                required
              />
            </div>
          </div>

          {stockModal?.mode === "ADD" && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label>Purchase Cost (₹)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={purchaseCost}
                  onChange={(e) => setPurchaseCost(e.target.value)}
                  placeholder="Optional"
                />
              </div>
              <div className="space-y-1">
                <Label>Supplier</Label>
                <Input
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Optional"
                />
              </div>
              <div className="space-y-1">
                <Label>Purchase Date</Label>
                <Input
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <Label>Reason {stockModal?.mode === "ADJUST" ? "*" : "(optional)"}</Label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required={stockModal?.mode === "ADJUST"}
              placeholder={
                stockModal?.mode === "ADJUST"
                  ? "e.g. Physical count correction / torn fabric"
                  : "e.g. Batch #204 received"
              }
            />
          </div>

          <div className="space-y-1">
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStockModal(null)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Stock Update
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
