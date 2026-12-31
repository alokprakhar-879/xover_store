"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Search, Loader2, CheckCircle2, Tag } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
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
import { useRealtimeTables } from "@/lib/use-realtime";

interface SchoolCatalogueProduct {
  id: string;
  school_id: string;
  product_id: string;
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
    cost_price?: number;
    min_stock_level?: number;
    tax_rate?: number;
    category?: { id: string; name: string } | null;
  };
  season?: { id: string; name: string } | null;
  variants: Array<{
    id: string;
    sku: string;
    size_label: string;
    color: string;
    selling_price: number;
    cost_price?: number;
    quantity: number;
    available_quantity: number;
    is_active: boolean;
  }>;
}

interface SchoolVariantRow {
  id: string;
  school_id: string;
  sku: string;
  size_label: string;
  color: string;
  selling_price: number;
  cost_price: number;
  is_active: boolean;
  school?: { id: string; name: string; code: string } | null;
  stock?: Array<{ quantity: number }>;
}

interface MasterVariantRow {
  id: string;
  size_label: string;
  color: string;
  default_selling_price: number;
  cost_price: number;
}

interface SchoolAssignmentRow {
  id: string;
  school_id: string;
  school?: { id: string; name: string; code: string } | null;
}

export default function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [filterSchoolId, setFilterSchoolId] = useState<string>("ALL");
  const [schoolCatalogue, setSchoolCatalogue] = useState<SchoolCatalogueProduct[]>([]);
  const [loadingCatalogue, setLoadingCatalogue] = useState(false);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    sku_prefix: "",
    season_id: "",
    category_id: "",
    default_color: "White",
    size_format: "NUMERIC" as "NUMERIC" | "ALPHA" | "FREE" | "CUSTOM",
    cost_price: "0",
    min_stock_level: "5",
    tax_rate: "0",
    description: "",
  });

  // Size-Wise Pricing State (inside Edit Product modal)
  const [loadingSizes, setLoadingSizes] = useState(false);
  const [schoolAssignments, setSchoolAssignments] = useState<SchoolAssignmentRow[]>([]);
  const [schoolVariants, setSchoolVariants] = useState<SchoolVariantRow[]>([]);
  const [masterVariants, setMasterVariants] = useState<MasterVariantRow[]>([]);
  const [selectedSchoolScope, setSelectedSchoolScope] = useState<string>("MASTER");
  const [selectedSize, setSelectedSize] = useState<string>("");
  const [sizeSellingPrice, setSizeSellingPrice] = useState<string>("");
  const [sizeCostPrice, setSizeCostPrice] = useState<string>("");
  const [savingSizePrice, setSavingSizePrice] = useState(false);

  const load = useCallback(async () => {
    const [pRes, sRes, cRes, schRes] = await Promise.all([
      fetch("/api/products", { cache: "no-store" }),
      fetch("/api/seasons", { cache: "no-store" }),
      fetch("/api/categories", { cache: "no-store" }),
      fetch("/api/schools", { cache: "no-store" }),
    ]);
    if (pRes.ok) setProducts((await pRes.json()).products ?? []);
    if (sRes.ok) setSeasons((await sRes.json()).seasons ?? []);
    if (cRes.ok) setCategories((await cRes.json()).categories ?? []);
    if (schRes.ok) setSchools((await schRes.json()).schools ?? []);
  }, []);

  const loadSchoolCatalogue = useCallback(async (schoolId: string) => {
    if (!schoolId || schoolId === "ALL") {
      setSchoolCatalogue([]);
      return;
    }
    setLoadingCatalogue(true);
    try {
      const res = await fetch(`/api/school-catalogue?school_id=${schoolId}`, { cache: "no-store" });
      if (res.ok) setSchoolCatalogue((await res.json()).items ?? []);
    } finally {
      setLoadingCatalogue(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadSchoolCatalogue(filterSchoolId);
  }, [filterSchoolId, loadSchoolCatalogue]);

  // Live Realtime sync: newly assigned products, stock updates, and size price changes reflect instantly
  useRealtimeTables(
    ["schools", "school_products", "school_product_variants", "stock", "products", "categories", "seasons"],
    () => {
      load();
      if (filterSchoolId !== "ALL") loadSchoolCatalogue(filterSchoolId);
    }
  );

  const loadSizePrices = useCallback(async (productId: string, preferredSchoolId?: string) => {
    setLoadingSizes(true);
    try {
      const res = await fetch(`/api/products/${productId}/size-prices`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const assigns: SchoolAssignmentRow[] = data.school_assignments ?? [];
      const sVars: SchoolVariantRow[] = data.school_variants ?? [];
      const mVars: MasterVariantRow[] = data.master_variants ?? [];
      setSchoolAssignments(assigns);
      setSchoolVariants(sVars);
      setMasterVariants(mVars);

      const defaultScope =
        preferredSchoolId && (preferredSchoolId === "MASTER" || assigns.some((a) => a.school_id === preferredSchoolId))
          ? preferredSchoolId
          : assigns.length > 0
          ? assigns[0].school_id
          : "MASTER";
      setSelectedSchoolScope(defaultScope);
    } finally {
      setLoadingSizes(false);
    }
  }, []);

  // Derive supported size dropdown options from product's format + any existing configured sizes
  const availableSizes = React.useMemo(() => {
    const fmt = editing?.size_format || form.size_format;
    const base: string[] =
      fmt === "ALPHA"
        ? [...ALPHA_SIZES]
        : fmt === "FREE"
        ? [...FREE_SIZES]
        : [...NUMERIC_SIZES];

    const configured =
      selectedSchoolScope === "MASTER"
        ? masterVariants.map((m) => m.size_label)
        : schoolVariants.filter((v) => v.school_id === selectedSchoolScope).map((v) => v.size_label);

    return Array.from(new Set([...base, ...configured]));
  }, [editing, form.size_format, selectedSchoolScope, masterVariants, schoolVariants]);

  // Sync price inputs whenever selectedSchoolScope or selectedSize changes
  useEffect(() => {
    if (!editing) return;
    const activeSize = selectedSize && availableSizes.includes(selectedSize) ? selectedSize : availableSizes[0] || "";
    if (activeSize !== selectedSize) {
      setSelectedSize(activeSize);
      return;
    }
    if (!activeSize) {
      setSizeSellingPrice("");
      setSizeCostPrice("");
      return;
    }

    if (selectedSchoolScope === "MASTER") {
      const m = masterVariants.find((v) => v.size_label === activeSize);
      setSizeSellingPrice(m ? String(m.default_selling_price) : "");
      setSizeCostPrice(m ? String(m.cost_price) : String(editing.cost_price ?? 0));
    } else {
      const sv = schoolVariants.find((v) => v.school_id === selectedSchoolScope && v.size_label === activeSize);
      setSizeSellingPrice(sv ? String(sv.selling_price) : "");
      setSizeCostPrice(sv ? String(sv.cost_price) : String(editing.cost_price ?? 0));
    }
  }, [editing, selectedSchoolScope, selectedSize, availableSizes, schoolVariants, masterVariants]);

  const openNew = () => {
    setEditing(null);
    setSchoolAssignments([]);
    setSchoolVariants([]);
    setMasterVariants([]);
    setSelectedSize("");
    setForm({
      name: "",
      sku_prefix: "",
      season_id: seasons[0]?.id || "",
      category_id: categories[0]?.id || "",
      default_color: "Standard",
      size_format: "NUMERIC",
      cost_price: "0",
      min_stock_level: "5",
      tax_rate: "0",
      description: "",
    });
    setOpen(true);
  };

  const openEdit = (p: Product, preferredSchoolId?: string, preferredSize?: string) => {
    setEditing(p);
    setForm({
      name: p.name,
      sku_prefix: p.sku_prefix,
      season_id: p.season_id || "",
      category_id: p.category_id || "",
      default_color: p.default_color || "Standard",
      size_format: p.size_format,
      cost_price: String(p.cost_price ?? 0),
      min_stock_level: String(p.min_stock_level ?? 5),
      tax_rate: String(p.tax_rate ?? 0),
      description: p.description || "",
    });
    setSelectedSize(preferredSize || "");
    setOpen(true);
    loadSizePrices(p.id, preferredSchoolId);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.category_id && !form.name.trim()) {
      toast.error("Please select a Category.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...(editing ? { id: editing.id } : {}),
        name: form.name.trim() || undefined,
        sku_prefix: form.sku_prefix.trim() ? form.sku_prefix.trim().toUpperCase() : undefined,
        season_id: form.season_id || null,
        category_id: form.category_id || null,
        default_color: form.default_color || null,
        size_format: form.size_format,
        cost_price: Number(form.cost_price || 0),
        min_stock_level: Number(form.min_stock_level || 5),
        tax_rate: Number(form.tax_rate || 0),
        description: form.description || null,
      };
      const res = await fetch("/api/products", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save product");
        return;
      }
      toast.success(editing ? "Product details updated" : "Product created");
      if (!editing) {
        setOpen(false);
      } else {
        setEditing(data.product);
      }
      load();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSingleSizePrice = async () => {
    if (!editing || !selectedSize) return;
    const sellNum = Number(sizeSellingPrice);
    const costNum = Number(sizeCostPrice || 0);
    if (sizeSellingPrice.trim() === "" || Number.isNaN(sellNum) || sellNum < 0) {
      toast.error("Enter a valid Selling Price (₹).");
      return;
    }
    if (Number.isNaN(costNum) || costNum < 0) {
      toast.error("Enter a valid Cost Price (₹).");
      return;
    }

    const existingSchoolVar =
      selectedSchoolScope !== "MASTER"
        ? schoolVariants.find((v) => v.school_id === selectedSchoolScope && v.size_label === selectedSize)
        : null;

    setSavingSizePrice(true);
    try {
      const res = await fetch(`/api/products/${editing.id}/size-prices`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          school_product_variant_id: existingSchoolVar?.id ?? null,
          school_id: selectedSchoolScope !== "MASTER" ? selectedSchoolScope : null,
          size_label: selectedSize,
          selling_price: sellNum,
          cost_price: costNum,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update size price.");
        return;
      }
      toast.success(
        `Size ${selectedSize} price updated to ${formatINR(sellNum)} (other sizes unchanged).`
      );
      await loadSizePrices(editing.id, selectedSchoolScope);
      if (filterSchoolId !== "ALL") loadSchoolCatalogue(filterSchoolId);
    } finally {
      setSavingSizePrice(false);
    }
  };

  const filtered = products.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.sku_prefix.toLowerCase().includes(search.toLowerCase())
  );

  const visibleScopeVariants =
    selectedSchoolScope === "MASTER"
      ? masterVariants.map((m) => ({
          id: m.id,
          size_label: m.size_label,
          selling_price: m.default_selling_price,
          cost_price: m.cost_price,
          stock_qty: null as number | null,
        }))
      : schoolVariants
          .filter((v) => v.school_id === selectedSchoolScope)
          .map((v) => ({
            id: v.id,
            size_label: v.size_label,
            selling_price: v.selling_price,
            cost_price: v.cost_price,
            stock_qty: v.stock?.[0]?.quantity ?? 0,
          }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0f2042]">Manage Products</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            One product → multiple sizes → independent selling price for each size &amp; school.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" />
          Add Product
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            placeholder="Search products by name or SKU..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 bg-white"
          />
        </div>
        <Select
          value={filterSchoolId}
          onChange={(e) => setFilterSchoolId(e.target.value)}
          className="w-full sm:w-64 bg-white"
        >
          <option value="ALL">All Master Products ({products.length})</option>
          {schools.map((s) => (
            <option key={s.id} value={s.id}>
              School: {s.name} ({s.code})
            </option>
          ))}
        </Select>
      </div>

      {/* SCHOOL-WISE ASSIGNED PRODUCTS VIEW (Shows ALL assigned products & sizes even when stock = 0!) */}
      {filterSchoolId !== "ALL" ? (
        <div className="space-y-3">
          {loadingCatalogue ? (
            <Card>
              <CardContent className="p-8 text-center text-xs text-slate-400">
                Loading assigned school products &amp; size-wise stock...
              </CardContent>
            </Card>
          ) : (
            (() => {
              const activeSchool = schools.find((s) => s.id === filterSchoolId);
              const matched = schoolCatalogue.filter((item) => {
                const q = search.trim().toLowerCase();
                if (!q) return true;
                return (
                  (item.custom_name || item.product.name).toLowerCase().includes(q) ||
                  item.product.sku_prefix.toLowerCase().includes(q) ||
                  (item.product.category?.name ?? "").toLowerCase().includes(q)
                );
              });

              if (matched.length === 0) {
                return (
                  <Card>
                    <CardContent className="p-10 text-center text-xs text-slate-500 space-y-2">
                      <p>
                        No products assigned to <strong>{activeSchool?.name}</strong> match this search yet.
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Go to Manage Schools → {activeSchool?.name} to assign products from the Master Catalogue.
                      </p>
                    </CardContent>
                  </Card>
                );
              }

              return matched.map((item) => {
                const masterProd = products.find((p) => p.id === item.product_id);
                const totalStock = item.variants.reduce((sum, v) => sum + Number(v.quantity ?? 0), 0);
                return (
                  <Card key={item.id}>
                    <CardContent className="p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-base text-[#0f2042]">
                              {item.custom_name || item.product.name}
                            </h3>
                            <Badge variant="navy">{activeSchool?.name}</Badge>
                            {item.product.category && <Badge variant="blue">{item.product.category.name}</Badge>}
                            {totalStock === 0 && <Badge variant="danger">0 STOCK</Badge>}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {item.season?.name || "General"} • Total Stock:{" "}
                            <strong className="text-slate-900 tabular-nums">{totalStock} pcs</strong>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (masterProd) openEdit(masterProd, filterSchoolId, item.variants[0]?.size_label);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit Price
                        </Button>
                      </div>

                      {item.variants.length === 0 ? (
                        <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          Assigned with 0 configured sizes yet — click <strong>Edit Price</strong> to configure individual sizes.
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-lg border border-slate-200">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                              <tr>
                                <th className="text-left px-3 py-2 font-semibold">Size</th>
                                <th className="text-right px-3 py-2 font-semibold">Stock</th>
                                <th className="text-right px-3 py-2 font-semibold">Selling Price</th>
                                <th className="text-right px-3 py-2 font-semibold">Edit</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {item.variants.map((v) => (
                                <tr key={v.id} className="hover:bg-slate-50/70">
                                  <td className="px-3 py-2 font-mono font-bold text-[#0f2042]">
                                    Size {v.size_label}
                                  </td>
                                  <td
                                    className={`px-3 py-2 text-right font-bold tabular-nums ${
                                      v.quantity <= 0 ? "text-red-600" : "text-emerald-700"
                                    }`}
                                  >
                                    {v.quantity} pcs
                                  </td>
                                  <td className="px-3 py-2 text-right font-semibold tabular-nums">
                                    {formatINR(v.selling_price)}
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (masterProd) openEdit(masterProd, filterSchoolId, v.size_label);
                                      }}
                                      className="text-blue-700 font-semibold hover:underline cursor-pointer"
                                    >
                                      Edit Price
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              });
            })()
          )}
        </div>
      ) : (
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Product</th>
                  <th className="text-left px-3 py-3 font-semibold">SKU Prefix</th>
                  <th className="text-left px-3 py-3 font-semibold">Season</th>
                  <th className="text-left px-3 py-3 font-semibold">Category</th>
                  <th className="text-center px-3 py-3 font-semibold">Sizes</th>
                  <th className="text-right px-3 py-3 font-semibold">Cost (Admin)</th>
                  <th className="text-right px-4 py-3 font-semibold">Edit / Prices</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-400">
                      No products created yet. Click &ldquo;Add Product&rdquo; to begin.
                    </td>
                  </tr>
                ) : (
                  filtered.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="text-[11px] text-slate-500">{p.default_color || "Standard"}</div>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-[#0f2042]">{p.sku_prefix}</td>
                      <td className="px-3 py-3 text-xs">{p.season?.name || "—"}</td>
                      <td className="px-3 py-3 text-xs">{p.category?.name || "—"}</td>
                      <td className="px-3 py-3 text-center">
                        <Badge variant="blue">{p.size_format === "NUMERIC" ? "20–44" : p.size_format}</Badge>
                      </td>
                      <td className="px-3 py-3 text-right text-xs font-semibold tabular-nums">
                        {formatINR(p.cost_price ?? 0)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="outline" onClick={() => openEdit(p)}>
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit Product — ${editing.name}` : "Create Master Product"}
        description={
          editing
            ? "Update product details or select any individual size below to set its own selling & cost price."
            : "Pick a Category (Product Name & SKU Prefix auto-generate if left blank)."
        }
        maxWidthClass={editing ? "max-w-3xl" : "max-w-xl"}
      >
        <div className="space-y-6">
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Season</Label>
                <Select value={form.season_id} onChange={(e) => setForm({ ...form, season_id: e.target.value })}>
                  <option value="">None</option>
                  {seasons.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Category *</Label>
                <Select
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                  required
                >
                  <option value="">Select category...</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <Label>Product Name (optional)</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Auto-uses selected Category if blank"
                />
              </div>
              <div className="space-y-1">
                <Label>SKU Prefix (optional)</Label>
                <Input
                  value={form.sku_prefix}
                  onChange={(e) => setForm({ ...form, sku_prefix: e.target.value.toUpperCase() })}
                  placeholder="Auto-generated"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label>Default Colour</Label>
                <Input value={form.default_color} onChange={(e) => setForm({ ...form, default_color: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Size Format</Label>
                <Select
                  value={form.size_format}
                  onChange={(e) => setForm({ ...form, size_format: e.target.value as typeof form.size_format })}
                >
                  <option value="NUMERIC">Numeric (20–44)</option>
                  <option value="ALPHA">Alpha (XS–XXXL)</option>
                  <option value="FREE">Free Size</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Base Cost (₹)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.cost_price}
                  onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Min Stock Alert</Label>
                <Input
                  type="number"
                  min="0"
                  value={form.min_stock_level}
                  onChange={(e) => setForm({ ...form, min_stock_level: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label>GST / Tax Rate (%)</Label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={form.tax_rate}
                  onChange={(e) => setForm({ ...form, tax_rate: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label>Description</Label>
                <Input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Fabric & uniform details"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>Close</Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing ? "Update Product Details" : "Create Product"}
              </Button>
            </div>
          </form>

          {/* DEDICATED INDIVIDUAL SIZE-WISE PRICING SECTION (Edit Product) */}
          {editing && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-blue-700" />
                  <div>
                    <h3 className="text-sm font-bold text-[#0f2042]">
                      Individual Size-Wise Pricing
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      Select a size and update only its price. Stock &amp; other sizes stay untouched.
                    </p>
                  </div>
                </div>
                {loadingSizes && <Loader2 className="h-4 w-4 animate-spin text-blue-700" />}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>School Assignment</Label>
                  <Select
                    value={selectedSchoolScope}
                    onChange={(e) => setSelectedSchoolScope(e.target.value)}
                  >
                    {schoolAssignments.map((a) => (
                      <option key={a.school_id} value={a.school_id}>
                        {a.school?.name || "School"} ({a.school?.code || ""})
                      </option>
                    ))}
                    <option value="MASTER">Master Default (Unassigned fallback)</option>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label>Select Product Size *</Label>
                  <Select
                    value={selectedSize}
                    onChange={(e) => setSelectedSize(e.target.value)}
                  >
                    {availableSizes.map((sz) => (
                      <option key={sz} value={sz}>
                        Size {sz}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {/* Individual Selected Size Editor */}
              <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-slate-500">Product:</span>{" "}
                    <span className="font-bold text-slate-900">{editing.name}</span>
                  </div>
                  <Badge variant="navy">Selected Size: {selectedSize || "—"}</Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div className="space-y-1">
                    <Label>Selling Price (₹) *</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="e.g. 540"
                      value={sizeSellingPrice}
                      onChange={(e) => setSizeSellingPrice(e.target.value)}
                      className="h-10 font-bold tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Cost Price (₹ — Admin only)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="e.g. 320"
                      value={sizeCostPrice}
                      onChange={(e) => setSizeCostPrice(e.target.value)}
                      className="h-10 tabular-nums"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    className="h-10 w-full"
                    disabled={savingSizePrice || !selectedSize}
                    onClick={handleSaveSingleSizePrice}
                  >
                    {savingSizePrice ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Save Size {selectedSize} Price
                  </Button>
                </div>
              </div>

              {/* Existing Configured Sizes Summary Table (tap any row to edit) */}
              {visibleScopeVariants.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="text-left px-3 py-2 font-semibold">Size</th>
                        <th className="text-right px-3 py-2 font-semibold">Selling Price</th>
                        <th className="text-right px-3 py-2 font-semibold">Cost Price</th>
                        {selectedSchoolScope !== "MASTER" && (
                          <th className="text-right px-3 py-2 font-semibold">Stock</th>
                        )}
                        <th className="text-right px-3 py-2 font-semibold">Quick Select</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleScopeVariants.map((v) => (
                        <tr
                          key={v.id}
                          className={v.size_label === selectedSize ? "bg-blue-50/70" : "hover:bg-slate-50"}
                        >
                          <td className="px-3 py-2 font-mono font-bold text-[#0f2042]">Size {v.size_label}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums">{formatINR(v.selling_price)}</td>
                          <td className="px-3 py-2 text-right text-slate-600 tabular-nums">{formatINR(v.cost_price)}</td>
                          {selectedSchoolScope !== "MASTER" && (
                            <td className="px-3 py-2 text-right tabular-nums text-emerald-700 font-semibold">
                              {v.stock_qty ?? 0} pcs
                            </td>
                          )}
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedSize(v.size_label)}
                              className="text-blue-700 font-semibold hover:underline cursor-pointer"
                            >
                              Edit
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
