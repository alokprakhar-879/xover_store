"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Search,
  CheckCircle2,
  SlidersHorizontal,
  Trash2,
  Power,
  Warehouse,
  Loader2,
  PackageCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import {
  ALPHA_SIZES,
  FREE_SIZES,
  NUMERIC_SIZES,
  type Category,
  type Product,
  type School,
  type Season,
} from "@/types/database";
import { formatINR } from "@/lib/utils";
import { useRealtimeTables, emitDataChanged } from "@/lib/use-realtime";

interface AssignedItem {
  id: string;
  school_id: string;
  product_id: string;
  season_id: string | null;
  custom_name: string | null;
  custom_color: string | null;
  is_active: boolean;
  pricing_status: "PENDING" | "ACTIVE" | "OUT_OF_STOCK" | "INACTIVE";
  total_available: number;
  product: {
    id: string;
    name: string;
    sku_prefix: string;
    size_format: "NUMERIC" | "ALPHA" | "FREE" | "CUSTOM";
    default_color: string | null;
    category?: { id: string; name: string } | null;
  };
  season?: { id: string; name: string } | null;
  variants: Array<{
    id: string;
    sku: string;
    size_label: string;
    color: string;
    selling_price: number;
    available_quantity: number;
    quantity: number;
    is_active: boolean;
  }>;
}

export default function SchoolDetailsPage() {
  const { id } = useParams<{ id: string }>();

  const [school, setSchool] = useState<School | null>(null);
  const [masterProducts, setMasterProducts] = useState<Product[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [assigned, setAssigned] = useState<AssignedItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Multi-select Assign Products state
  const [showAssignPanel, setShowAssignPanel] = useState(false);
  const [assignSearch, setAssignSearch] = useState("");
  const [assignCat, setAssignCat] = useState("");
  const [assignSeason, setAssignSeason] = useState("");
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [savingAssign, setSavingAssign] = useState(false);

  // Size-wise Pricing Configuration modal
  const [configTarget, setConfigTarget] = useState<AssignedItem | null>(null);
  const [configSeasonId, setConfigSeasonId] = useState("");
  const [configColor, setConfigColor] = useState("Standard");
  const [sizeFormat, setSizeFormat] = useState<"NUMERIC" | "ALPHA" | "FREE">("NUMERIC");
  const [sizeMap, setSizeMap] = useState<Record<string, { enabled: boolean; price: string }>>({});
  const [savingConfig, setSavingConfig] = useState(false);
  const [seedingAll, setSeedingAll] = useState(false);

  const handleSeedAllCategories = async () => {
    if (
      !confirm(
        `Assign ALL categories & active Master Products to "${school?.name}" with every size (20–44 / XS–XXL / Free Size) and set stock to 10 pcs per size?`
      )
    ) {
      return;
    }
    setSeedingAll(true);
    try {
      const res = await fetch(`/api/schools/${id}/seed-all-categories`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to populate categories & stock.");
        return;
      }
      toast.success(
        `Done! ${data.assigned_products} products (${data.total_variants} size variants) configured with 10 pcs each.`
      );
      loadAll();
    } finally {
      setSeedingAll(false);
    }
  };

  const loadAll = useCallback(async () => {
    if (!id) return;
    try {
      const [sRes, pRes, seRes, cRes, catRes] = await Promise.all([
        fetch(`/api/schools/${id}`, { cache: "no-store" }),
        fetch("/api/products", { cache: "no-store" }),
        fetch("/api/seasons", { cache: "no-store" }),
        fetch("/api/categories", { cache: "no-store" }),
        fetch(`/api/school-catalogue?school_id=${id}`, { cache: "no-store" }),
      ]);
      if (sRes.ok) setSchool((await sRes.json()).school);
      if (pRes.ok) setMasterProducts((await pRes.json()).products ?? []);
      if (seRes.ok) setSeasons((await seRes.json()).seasons ?? []);
      if (cRes.ok) setCategories((await cRes.json()).categories ?? []);
      if (catRes.ok) {
        const items: AssignedItem[] = (await catRes.json()).items ?? [];
        setAssigned(items);
        if (items.length === 0) setShowAssignPanel(true);
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useRealtimeTables(
    ["schools", "products", "categories", "seasons", "school_products", "school_product_variants", "stock"],
    loadAll
  );

  const assignedProductIds = useMemo(
    () => new Set(assigned.map((a) => a.product_id)),
    [assigned]
  );

  const filteredMaster = masterProducts.filter((p) => {
    const q = assignSearch.toLowerCase();
    if (
      q &&
      !p.name.toLowerCase().includes(q) &&
      !p.sku_prefix.toLowerCase().includes(q) &&
      !(p.category?.name ?? "").toLowerCase().includes(q)
    ) {
      return false;
    }
    if (assignCat && p.category_id !== assignCat) return false;
    if (assignSeason && p.season_id !== assignSeason) return false;
    return true;
  });

  const toggleProductCheck = (pid: string) => {
    if (assignedProductIds.has(pid)) return;
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });
  };

  const handleSaveSelected = async () => {
    if (checkedIds.size === 0) {
      toast.error("Select at least one unassigned product first.");
      return;
    }
    setSavingAssign(true);
    try {
      const res = await fetch("/api/school-catalogue/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          school_id: id,
          product_ids: Array.from(checkedIds),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to assign products.");
        return;
      }
      toast.success(
        `${data.assigned_count} product(s) assigned! Now configure sizes & selling prices for each.`
      );
      emitDataChanged(["school_products", "school_product_variants", "stock"]);
      setCheckedIds(new Set());
      setShowAssignPanel(false);
      loadAll();
    } finally {
      setSavingAssign(false);
    }
  };

  const openConfigModal = (item: AssignedItem) => {
    setConfigTarget(item);
    setConfigSeasonId(item.season_id || "");
    setConfigColor(item.custom_color || item.product.default_color || "Standard");

    const fmt: "NUMERIC" | "ALPHA" | "FREE" =
      item.variants.length > 0
        ? item.variants.some((v) => /^\d+$/.test(v.size_label))
          ? "NUMERIC"
          : item.variants.some((v) => v.size_label.toLowerCase().includes("free"))
          ? "FREE"
          : "ALPHA"
        : item.product.size_format === "ALPHA"
        ? "ALPHA"
        : item.product.size_format === "FREE"
        ? "FREE"
        : "NUMERIC";

    setSizeFormat(fmt);
    const list = fmt === "NUMERIC" ? NUMERIC_SIZES : fmt === "ALPHA" ? ALPHA_SIZES : FREE_SIZES;
    const existingBySize = new Map(item.variants.map((v) => [v.size_label, v]));
    setSizeMap(
      Object.fromEntries(
        list.map((sz) => {
          const ex = existingBySize.get(sz);
          return [
            sz,
            {
              enabled: Boolean(ex?.is_active),
              price: ex ? String(ex.selling_price) : "",
            },
          ];
        })
      )
    );
  };

  const switchFormat = (fmt: "NUMERIC" | "ALPHA" | "FREE") => {
    setSizeFormat(fmt);
    const list = fmt === "NUMERIC" ? NUMERIC_SIZES : fmt === "ALPHA" ? ALPHA_SIZES : FREE_SIZES;
    setSizeMap(Object.fromEntries(list.map((sz) => [sz, { enabled: false, price: "" }])));
  };

  const handleSaveConfiguration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configTarget) return;

    const chosen = Object.entries(sizeMap)
      .filter(([, v]) => v.enabled)
      .map(([size_label, v], idx) => ({
        size_label,
        color: configColor.trim() || "Standard",
        selling_price: Number(v.price || 0),
        sort_order: idx,
        is_active: true,
      }));

    if (chosen.length === 0) {
      toast.error("Enable at least one size.");
      return;
    }
    if (chosen.some((c) => c.selling_price <= 0)) {
      toast.error("Enter a valid selling price (₹) for every enabled size.");
      return;
    }

    setSavingConfig(true);
    try {
      const res = await fetch("/api/school-catalogue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          school_id: id,
          product_id: configTarget.product_id,
          season_id: configSeasonId || null,
          custom_color: configColor.trim() || "Standard",
          variants: chosen,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save configuration.");
        return;
      }
      toast.success("Product configuration saved & active on Shopkeeper POS!");
      emitDataChanged(["school_products", "school_product_variants", "stock"]);
      setConfigTarget(null);
      loadAll();
    } finally {
      setSavingConfig(false);
    }
  };

  const toggleActive = async (item: AssignedItem) => {
    const res = await fetch("/api/school-catalogue/assign", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ school_product_id: item.id, is_active: !item.is_active }),
    });
    if (res.ok) {
      toast.success(item.is_active ? "Assignment deactivated" : "Assignment activated");
      loadAll();
    }
  };

  const removeAssignment = async (item: AssignedItem) => {
    if (!confirm(`Remove "${item.product.name}" from ${school?.name}? The Master Product will NOT be deleted.`)) return;
    const res = await fetch(`/api/school-catalogue/assign?id=${item.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Could not remove assignment.");
      return;
    }
    toast.success(
      data.deactivated
        ? "Historical sales exist — assignment deactivated safely."
        : "Product assignment removed (Master Product preserved)."
    );
    loadAll();
  };

  const renderStatusBadge = (status: AssignedItem["pricing_status"]) => {
    switch (status) {
      case "ACTIVE":
        return <Badge variant="success">ACTIVE</Badge>;
      case "PENDING":
        return <Badge variant="warning">CONFIG PENDING</Badge>;
      case "OUT_OF_STOCK":
        return <Badge variant="danger">OUT OF STOCK</Badge>;
      case "INACTIVE":
        return <Badge variant="default">INACTIVE</Badge>;
    }
  };

  const sizesForFormat =
    sizeFormat === "NUMERIC" ? NUMERIC_SIZES : sizeFormat === "ALPHA" ? ALPHA_SIZES : FREE_SIZES;

  if (loading) {
    return <div className="p-8 text-xs text-slate-400">Loading school uniform catalogue...</div>;
  }

  if (!school) {
    return (
      <div className="p-8 space-y-3">
        <div className="text-sm font-semibold text-red-700">School not found.</div>
        <Link href="/admin/schools" className="text-xs text-blue-700 underline">
          Back to Manage Schools
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/admin/schools"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Manage Schools
          </Link>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">{school.name}</h1>
            <Badge variant="navy">{school.code}</Badge>
            <Badge variant={school.is_active ? "success" : "default"}>
              {school.is_active ? "ACTIVE" : "INACTIVE"}
            </Badge>
          </div>
          {school.address && <p className="text-xs text-slate-500 mt-1">{school.address}</p>}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="success"
            size="sm"
            onClick={handleSeedAllCategories}
            disabled={seedingAll}
          >
            {seedingAll && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            All Categories + 10 pcs/size
          </Button>
          <Link href="/admin/inventory">
            <Button variant="outline" size="sm">
              <Warehouse className="h-3.5 w-3.5" />
              Manage Stock
            </Button>
          </Link>
          <Button onClick={() => setShowAssignPanel((v) => !v)}>
            <PackageCheck className="h-4 w-4" />
            {showAssignPanel ? "Hide Product Picker" : "Assign Products"}
          </Button>
        </div>
      </div>

      {/* SECTION: ASSIGN PRODUCTS TO THIS SCHOOL (Multi-Select Master Catalogue) */}
      {showAssignPanel && (
        <Card className="border-blue-300 shadow-sm">
          <CardHeader className="bg-blue-50/60">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-[#0f2042]">
                  ASSIGN PRODUCTS TO THIS SCHOOL
                </CardTitle>
                <CardDescription>
                  Select existing products from the Master Product Catalogue without recreating or duplicating them.
                </CardDescription>
              </div>
              <Button
                variant="primary"
                onClick={handleSaveSelected}
                disabled={savingAssign || checkedIds.size === 0}
              >
                {savingAssign ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                SAVE SELECTED PRODUCTS ({checkedIds.size})
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Search product name or code..."
                  value={assignSearch}
                  onChange={(e) => setAssignSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select value={assignCat} onChange={(e) => setAssignCat(e.target.value)}>
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
              <Select value={assignSeason} onChange={(e) => setAssignSeason(e.target.value)}>
                <option value="">All Seasons</option>
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            </div>

            {filteredMaster.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400">
                No matching products in the Master Product Catalogue.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-96 overflow-y-auto pr-1">
                {filteredMaster.map((p) => {
                  const already = assignedProductIds.has(p.id);
                  const checked = checkedIds.has(p.id);
                  return (
                    <label
                      key={p.id}
                      className={`rounded-xl border p-3 flex items-start gap-3 transition-colors ${
                        already
                          ? "bg-emerald-50/60 border-emerald-200 cursor-default"
                          : checked
                          ? "bg-blue-50 border-blue-500 ring-1 ring-blue-500/20 cursor-pointer"
                          : "bg-white border-slate-200 hover:border-blue-300 cursor-pointer"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={already || checked}
                        disabled={already}
                        onChange={() => toggleProductCheck(p.id)}
                        className="mt-1 accent-blue-700 h-4 w-4 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-semibold text-sm text-slate-900 truncate">{p.name}</div>
                          {already && <Badge variant="success">ASSIGNED</Badge>}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {p.category?.name || "Uncategorized"} • {p.season?.name || "General"}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                          Code: {p.sku_prefix}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ASSIGNED PRODUCTS TABLE */}
      <Card>
        <CardHeader>
          <CardTitle>{school.name.toUpperCase()} — ASSIGNED PRODUCTS ({assigned.length})</CardTitle>
          <CardDescription>
            Assigned products remain hidden from Shopkeeper POS until sizes &amp; prices are configured and active.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Product</th>
                  <th className="text-left px-3 py-3 font-semibold">Category / Season</th>
                  <th className="text-left px-3 py-3 font-semibold">Available Sizes &amp; Prices</th>
                  <th className="text-right px-3 py-3 font-semibold">Total Stock</th>
                  <th className="text-center px-3 py-3 font-semibold">Status</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assigned.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      No products assigned to {school.name} yet. Use the picker above to select Master Catalogue products.
                    </td>
                  </tr>
                ) : (
                  assigned.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-sm text-slate-900">
                          {item.custom_name || item.product.name}
                        </div>
                        <div className="text-[11px] text-slate-500">{item.custom_color || "Standard"}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div>{item.product.category?.name || "—"}</div>
                        <div className="text-[11px] text-slate-400">{item.season?.name || "—"}</div>
                      </td>
                      <td className="px-3 py-3">
                        {item.variants.length === 0 ? (
                          <span className="text-amber-700 font-medium">Not configured yet</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {item.variants.slice(0, 8).map((v) => (
                              <span
                                key={v.id}
                                className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px]"
                              >
                                {v.size_label}: {formatINR(v.selling_price)}
                              </span>
                            ))}
                            {item.variants.length > 8 && (
                              <span className="text-[10px] text-slate-500">+{item.variants.length - 8} more</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums">{item.total_available} pcs</td>
                      <td className="px-3 py-3 text-center">{renderStatusBadge(item.pricing_status)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant={item.pricing_status === "PENDING" ? "primary" : "outline"}
                            onClick={() => openConfigModal(item)}
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            {item.pricing_status === "PENDING" ? "Configure" : "Edit Sizes"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => toggleActive(item)}
                            title={item.is_active ? "Deactivate" : "Activate"}
                          >
                            <Power className={`h-3.5 w-3.5 ${item.is_active ? "text-emerald-600" : "text-slate-400"}`} />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => removeAssignment(item)}
                            title="Remove Assignment (keeps Master Product)"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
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

      {/* Size & Price Configuration Modal */}
      <Modal
        open={Boolean(configTarget)}
        onClose={() => setConfigTarget(null)}
        title={configTarget ? `Configure Sizes & Prices — ${configTarget.product.name}` : ""}
        description={`Independent school pricing for ${school.name}. Changes apply to new sales only; past invoices stay unchanged.`}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSaveConfiguration} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Season</Label>
              <Select value={configSeasonId} onChange={(e) => setConfigSeasonId(e.target.value)}>
                <option value="">General</option>
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Colour</Label>
              <Input value={configColor} onChange={(e) => setConfigColor(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 mr-1">Size Format:</span>
            {(["NUMERIC", "ALPHA", "FREE"] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => switchFormat(fmt)}
                className={`px-3 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                  sizeFormat === fmt
                    ? "bg-[#0f2042] text-white border-[#0f2042]"
                    : "bg-white text-slate-700 border-slate-300"
                }`}
              >
                {fmt === "NUMERIC" ? "20 to 44" : fmt === "ALPHA" ? "XS to XXXL" : "Free Size"}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-72 overflow-y-auto pr-1">
            {sizesForFormat.map((sz) => {
              const state = sizeMap[sz] ?? { enabled: false, price: "" };
              return (
                <div
                  key={sz}
                  className={`rounded-lg border p-2.5 transition-colors ${
                    state.enabled ? "bg-blue-50/40 border-blue-500" : "bg-slate-50 border-slate-200"
                  }`}
                >
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-900 mb-1.5">
                    <input
                      type="checkbox"
                      checked={state.enabled}
                      onChange={(e) =>
                        setSizeMap((prev) => ({
                          ...prev,
                          [sz]: { ...state, enabled: e.target.checked },
                        }))
                      }
                      className="accent-blue-700 h-3.5 w-3.5"
                    />
                    Size {sz}
                  </label>
                  <Input
                    type="number"
                    min="1"
                    step="0.01"
                    placeholder="₹ Price"
                    disabled={!state.enabled}
                    value={state.price}
                    onChange={(e) =>
                      setSizeMap((prev) => ({
                        ...prev,
                        [sz]: { ...state, price: e.target.value },
                      }))
                    }
                    className="h-8 text-xs tabular-nums"
                  />
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button variant="outline" onClick={() => setConfigTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={savingConfig}>
              {savingConfig && <Loader2 className="h-4 w-4 animate-spin" />}
              SAVE PRODUCT CONFIGURATION
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
