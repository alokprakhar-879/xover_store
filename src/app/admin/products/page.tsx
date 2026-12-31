"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Search, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import type { Category, Product, Season } from "@/types/database";
import { formatINR } from "@/lib/utils";

export default function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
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

  const load = useCallback(async () => {
    const [pRes, sRes, cRes] = await Promise.all([
      fetch("/api/products"),
      fetch("/api/seasons"),
      fetch("/api/categories"),
    ]);
    if (pRes.ok) setProducts((await pRes.json()).products ?? []);
    if (sRes.ok) setSeasons((await sRes.json()).seasons ?? []);
    if (cRes.ok) setCategories((await cRes.json()).categories ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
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

  const openEdit = (p: Product) => {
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
    setOpen(true);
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
      toast.success(editing ? "Product updated" : "Product created");
      setOpen(false);
      load();
    } finally {
      setSaving(false);
    }
  };

  const filtered = products.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.sku_prefix.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Manage Products</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Create master uniform products, then assign them to schools with independent size-wise prices.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" />
          Add Product
        </Button>
      </div>

      <div className="relative max-w-sm">
        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <Input
          placeholder="Search products by name or SKU..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 bg-white"
        />
      </div>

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
                  <th className="text-right px-4 py-3 font-semibold">Action</th>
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

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit Product" : "Create Master Product"}>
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
              <Label>Cost Price (₹)</Label>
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

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? "Update Product" : "Create Product"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
