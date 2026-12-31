"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Plus,
  SlidersHorizontal,
  History,
  Search,
  Loader2,
  RefreshCw,
  School as SchoolIcon,
  ArrowRight,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Badge, StockStatusBadge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { formatDateTimeIN, formatINR } from "@/lib/utils";
import { useRealtimeTables, emitDataChanged } from "@/lib/use-realtime";
import { ALPHA_SIZES, FREE_SIZES, NUMERIC_SIZES, type School } from "@/types/database";

interface AssignedProductRow {
  id: string;
  school_id: string;
  product_id: string;
  custom_name: string | null;
  custom_color: string | null;
  product: {
    id: string;
    name: string;
    sku_prefix: string;
    size_format: "NUMERIC" | "ALPHA" | "FREE" | "CUSTOM";
    default_color: string | null;
    cost_price?: number;
  };
}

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

function sizeSortVal(sz: string): number {
  if (/^\d+$/.test(sz)) return Number(sz);
  const alphaOrder = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];
  const idx = alphaOrder.indexOf(sz.toUpperCase());
  return idx >= 0 ? 100 + idx : 500;
}

export default function AdminInventoryPage() {
  const [items, setItems] = useState<InventoryRow[]>([]);
  const [assignedProducts, setAssignedProducts] = useState<AssignedProductRow[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>("ALL");
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [tab, setTab] = useState<"stock" | "movements">("stock");
  const [filter, setFilter] = useState<"all" | "low" | "out">("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  // Add / Adjust Stock modal with cascading School -> Product -> Size selectors
  const [stockModal, setStockModal] = useState<{
    mode: "ADD" | "ADJUST";
  } | null>(null);
  const [modalSchoolId, setModalSchoolId] = useState("");
  const [modalProductId, setModalProductId] = useState("");
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [selectedSizeLabel, setSelectedSizeLabel] = useState("");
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
      const [invRes, schRes] = await Promise.all([
        fetch(`/api/inventory?movements=true&filter=${filter}`, { cache: "no-store" }),
        fetch("/api/schools", { cache: "no-store" }),
      ]);
      if (invRes.ok) {
        const data = await invRes.json();
        setItems(data.items ?? []);
        setAssignedProducts(data.assigned_products ?? []);
        setMovements(data.movements ?? []);
      }
      if (schRes.ok) {
        const schData = await schRes.json();
        setSchools(schData.schools ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  // Real-time sync for newly created schools, products, assignments, variants, stock & movements
  useRealtimeTables(
    ["schools", "products", "school_products", "school_product_variants", "stock", "stock_movements"],
    load
  );

  // Cascading lists inside Add/Adjust Stock Modal — INCLUDES freshly assigned products with 0 configured sizes!
  const modalSchoolProducts = useMemo(() => {
    const map = new Map<string, { id: string; name: string; size_format?: string }>();
    for (const sp of assignedProducts) {
      if (sp.school_id === modalSchoolId && sp.product?.id) {
        map.set(sp.product.id, {
          id: sp.product.id,
          name: sp.custom_name || sp.product.name,
          size_format: sp.product.size_format,
        });
      }
    }
    for (const it of items) {
      if (it.school?.id === modalSchoolId && it.product?.id && !map.has(it.product.id)) {
        map.set(it.product.id, { id: it.product.id, name: it.product.name });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [items, assignedProducts, modalSchoolId]);

  const modalSizes = useMemo(() => {
    return items
      .filter((it) => it.school?.id === modalSchoolId && it.product?.id === modalProductId)
      .sort((a, b) => sizeSortVal(a.size_label) - sizeSortVal(b.size_label));
  }, [items, modalSchoolId, modalProductId]);

  const modalFallbackSizes = useMemo(() => {
    const prodMeta = modalSchoolProducts.find((p) => p.id === modalProductId);
    if (prodMeta?.size_format === "ALPHA") return [...ALPHA_SIZES];
    if (prodMeta?.size_format === "FREE") return [...FREE_SIZES];
    return [...NUMERIC_SIZES];
  }, [modalSchoolProducts, modalProductId]);

  const selectedVariantObj = useMemo(
    () => items.find((it) => it.id === selectedVariantId) ?? null,
    [items, selectedVariantId]
  );

  const openAddStock = (v?: InventoryRow) => {
    const initialSchoolId =
      v?.school?.id ||
      (selectedSchoolId !== "ALL" ? selectedSchoolId : items[0]?.school?.id || schools[0]?.id || "");
    const firstProd =
      v?.product?.id ||
      items.find((it) => it.school?.id === initialSchoolId)?.product?.id ||
      "";
    const firstVar =
      v?.id ||
      items.find((it) => it.school?.id === initialSchoolId && it.product?.id === firstProd)?.id ||
      "";

    setStockModal({ mode: "ADD" });
    setModalSchoolId(initialSchoolId);
    setModalProductId(firstProd);
    setSelectedVariantId(firstVar);
    setQty("10");
    setMovementType("PURCHASE_ENTRY");
    setPurchaseCost(v?.cost_price ? String(v.cost_price) : "");
    setSupplierName("");
    setReason("");
    setNotes("");
  };

  const openAdjustStock = (v: InventoryRow) => {
    setStockModal({ mode: "ADJUST" });
    setModalSchoolId(v.school?.id || "");
    setModalProductId(v.product?.id || "");
    setSelectedVariantId(v.id);
    setQty("-1");
    setMovementType("MANUAL_ADJUSTMENT");
    setPurchaseCost("");
    setSupplierName("");
    setReason("");
    setNotes("");
  };

  const handleModalSchoolChange = (newSchoolId: string) => {
    setModalSchoolId(newSchoolId);
    const firstAssigned = assignedProducts.find((sp) => sp.school_id === newSchoolId)?.product?.id;
    const firstVarProd = items.find((it) => it.school?.id === newSchoolId)?.product?.id;
    const nextProd = firstAssigned || firstVarProd || "";
    setModalProductId(nextProd);
    const firstVar = items.find((it) => it.school?.id === newSchoolId && it.product?.id === nextProd);
    setSelectedVariantId(firstVar?.id || "");
    setSelectedSizeLabel(firstVar?.size_label || "28");
  };

  const handleModalProductChange = (newProductId: string) => {
    setModalProductId(newProductId);
    const sizes = items
      .filter((it) => it.school?.id === modalSchoolId && it.product?.id === newProductId)
      .sort((a, b) => sizeSortVal(a.size_label) - sizeSortVal(b.size_label));
    setSelectedVariantId(sizes[0]?.id || "");
    setSelectedSizeLabel(sizes[0]?.size_label || "28");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVariantId && (!modalSchoolId || !modalProductId || !selectedSizeLabel)) {
      toast.error("Select a specific School, Product, and Size first.");
      return;
    }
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
          school_product_variant_id: selectedVariantId || null,
          school_id: modalSchoolId || null,
          product_id: modalProductId || null,
          size_label: selectedSizeLabel || null,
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
      emitDataChanged(["stock", "school_product_variants", "stock_movements"]);
      setStockModal(null);
      load();
    } finally {
      setSubmitting(false);
    }
  };

  // School summary stats (includes schools with 0 assigned products or 0 stock!)
  const schoolStats = useMemo(() => {
    const map = new Map<string, { productIds: Set<string>; variantCount: number; totalUnits: number }>();
    for (const it of items) {
      const sid = it.school?.id;
      if (!sid) continue;
      const entry = map.get(sid) ?? { productIds: new Set<string>(), variantCount: 0, totalUnits: 0 };
      if (it.product?.id) entry.productIds.add(it.product.id);
      entry.variantCount += 1;
      entry.totalUnits += Number(it.quantity ?? 0);
      map.set(sid, entry);
    }
    return map;
  }, [items]);

  const matchingSchools = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        items.some(
          (it) =>
            it.school?.id === s.id &&
            ((it.product?.name ?? "").toLowerCase().includes(q) ||
              it.sku.toLowerCase().includes(q) ||
              it.size_label.toLowerCase().includes(q))
        )
    );
  }, [schools, items, search]);

  const selectedSchoolObj = schools.find((s) => s.id === selectedSchoolId) ?? null;

  const filtered = items.filter((it) => {
    if (selectedSchoolId !== "ALL" && it.school?.id !== selectedSchoolId) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      it.sku.toLowerCase().includes(q) ||
      (it.product?.name ?? "").toLowerCase().includes(q) ||
      (it.school?.name ?? "").toLowerCase().includes(q) ||
      (it.school?.code ?? "").toLowerCase().includes(q) ||
      it.size_label.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0f2042]">
            Central Godown Inventory
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Every school &amp; zero-stock variant stays visible here. Live synced with Manage Schools, Manage Products &amp; POS.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={load}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Sync
          </Button>
          <Button onClick={() => openAddStock()} disabled={schools.length === 0}>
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
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Search school, product, size, SKU..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9 bg-white w-full sm:w-64"
              />
            </div>
            <Select
              value={selectedSchoolId}
              onChange={(e) => setSelectedSchoolId(e.target.value)}
              className="h-9 w-full sm:w-52 bg-white"
            >
              <option value="ALL">All Schools ({schools.length})</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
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

      {/* Live Schools Directory — shows EVERY school including 0-stock newly added schools */}
      {tab === "stock" && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 flex items-center gap-1.5">
              <SchoolIcon className="h-3.5 w-3.5 text-blue-700" />
              Schools ({matchingSchools.length}) — tap a school to view &amp; restock its products
            </span>
            {selectedSchoolId !== "ALL" && (
              <button
                type="button"
                onClick={() => setSelectedSchoolId("ALL")}
                className="text-blue-700 font-semibold hover:underline cursor-pointer"
              >
                Show All Schools
              </button>
            )}
          </div>
          {matchingSchools.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-5 text-center text-xs text-slate-500">
              No schools match &ldquo;{search}&rdquo;.{" "}
              <Link href="/admin/schools" className="text-blue-700 font-semibold underline">
                Manage Schools
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {matchingSchools.map((s) => {
                const stat = schoolStats.get(s.id) ?? {
                  productIds: new Set<string>(),
                  variantCount: 0,
                  totalUnits: 0,
                };
                const isSelected = selectedSchoolId === s.id;
                return (
                  <div
                    key={s.id}
                    onClick={() => setSelectedSchoolId(isSelected ? "ALL" : s.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") setSelectedSchoolId(isSelected ? "ALL" : s.id);
                    }}
                    className={`rounded-xl border p-3 transition-all cursor-pointer ${
                      isSelected
                        ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/20"
                        : "border-slate-200 bg-white hover:border-blue-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] font-bold text-blue-700">{s.code}</div>
                        <div className="font-bold text-sm text-slate-900 truncate">{s.name}</div>
                      </div>
                      <Badge variant={stat.totalUnits > 0 ? "success" : "warning"}>
                        {stat.totalUnits} pcs
                      </Badge>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        {stat.productIds.size} product(s) • {stat.variantCount} sizes
                      </span>
                      <Link
                        href={`/admin/schools/${s.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-0.5 font-semibold text-blue-700 hover:underline"
                      >
                        Manage <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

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
                      <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                        {selectedSchoolObj ? (
                          <div className="space-y-2">
                            <p>
                              <strong>{selectedSchoolObj.name}</strong> has no assigned products or stock matching this filter yet.
                            </p>
                            <Link href={`/admin/schools/${selectedSchoolObj.id}`}>
                              <Button size="sm" variant="primary">
                                Assign Products &amp; Sizes for {selectedSchoolObj.name}
                                <ArrowRight className="h-3.5 w-3.5" />
                              </Button>
                            </Link>
                          </div>
                        ) : (
                          "No variants found. Tap a school above or assign products & sizes first."
                        )}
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

      {/* Add / Adjust Stock Modal — Cascading School → Product → Specific Size */}
      <Modal
        open={Boolean(stockModal)}
        onClose={() => setStockModal(null)}
        title={stockModal?.mode === "ADD" ? "Add Godown Stock" : "Authorized Stock Adjustment"}
        description="Select a School, Product, and specific Size to update only that variant's inventory."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>School Name *</Label>
              <Select
                value={modalSchoolId}
                onChange={(e) => handleModalSchoolChange(e.target.value)}
                required
              >
                <option value="">Select school...</option>
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Product Name *</Label>
              <Select
                value={modalProductId}
                onChange={(e) => handleModalProductChange(e.target.value)}
                disabled={!modalSchoolId || modalSchoolProducts.length === 0}
                required
              >
                {modalSchoolProducts.length === 0 ? (
                  <option value="">No assigned products yet</option>
                ) : (
                  modalSchoolProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                )}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Select Size *</Label>
              {modalSizes.length > 0 ? (
                <Select
                  value={selectedVariantId}
                  onChange={(e) => setSelectedVariantId(e.target.value)}
                  required
                >
                  {modalSizes.map((sz) => (
                    <option key={sz.id} value={sz.id}>
                      Size {sz.size_label} ({sz.color}) — Current: {sz.quantity} pcs
                    </option>
                  ))}
                </Select>
              ) : (
                <Select
                  value={selectedSizeLabel}
                  onChange={(e) => {
                    setSelectedVariantId("");
                    setSelectedSizeLabel(e.target.value);
                  }}
                  required
                >
                  {modalFallbackSizes.map((sz) => (
                    <option key={sz} value={sz}>
                      Size {sz} (new — 0 pcs)
                    </option>
                  ))}
                </Select>
              )}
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

          {selectedVariantObj && (
            <div className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="text-blue-900">
                <strong>{selectedVariantObj.school?.name}</strong> →{" "}
                <strong>{selectedVariantObj.product?.name}</strong> →{" "}
                <strong className="font-mono">Size {selectedVariantObj.size_label}</strong>
              </span>
              <span className="font-bold text-[#0f2042] tabular-nums">
                Current: {selectedVariantObj.quantity} pcs • {formatINR(selectedVariantObj.selling_price)}
              </span>
            </div>
          )}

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
            <Button type="submit" disabled={submitting || (!selectedVariantId && !selectedSizeLabel)}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Stock Update
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
