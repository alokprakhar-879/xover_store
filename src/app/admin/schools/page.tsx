"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search, Pencil, Layers, Power, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import {
  ALPHA_SIZES,
  FREE_SIZES,
  NUMERIC_SIZES,
  type Product,
  type School,
  type Season,
} from "@/types/database";
import { useRealtimeTables } from "@/lib/use-realtime";
import { formatINR } from "@/lib/utils";

interface CatalogueItem {
  id: string;
  custom_name: string | null;
  product: { id: string; name: string; category?: { name: string } | null };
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

export default function AdminSchoolsPage() {
  const router = useRouter();
  const [schools, setSchools] = useState<School[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  // Add/Edit School modal
  const [schoolModal, setSchoolModal] = useState(false);
  const [editing, setEditing] = useState<School | null>(null);
  const [form, setForm] = useState({
    name: "",
    code: "",
    address: "",
    contact_person: "",
    contact_number: "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);

  // Catalogue & Size-wise Pricing modal
  const [catSchool, setCatSchool] = useState<School | null>(null);
  const [catalogue, setCatalogue] = useState<CatalogueItem[]>([]);
  const [assignProductId, setAssignProductId] = useState("");
  const [assignSeasonId, setAssignSeasonId] = useState("");
  const [assignColor, setAssignColor] = useState("Standard");
  const [sizeFormat, setSizeFormat] = useState<"NUMERIC" | "ALPHA" | "FREE">("NUMERIC");
  const [selectedSizes, setSelectedSizes] = useState<Record<string, { enabled: boolean; price: string }>>(() =>
    Object.fromEntries(NUMERIC_SIZES.map((sz) => [sz, { enabled: false, price: "" }]))
  );
  const [assigning, setAssigning] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, pRes, seRes] = await Promise.all([
        fetch("/api/schools"),
        fetch("/api/products"),
        fetch("/api/seasons"),
      ]);
      if (sRes.ok) setSchools((await sRes.json()).schools ?? []);
      if (pRes.ok) setProducts((await pRes.json()).products ?? []);
      if (seRes.ok) setSeasons((await seRes.json()).seasons ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useRealtimeTables(["schools", "products", "seasons", "school_products", "school_product_variants", "stock"], loadAll);

  const loadCatalogue = async (schoolId: string) => {
    const res = await fetch(`/api/school-catalogue?school_id=${schoolId}`, { cache: "no-store" });
    if (res.ok) setCatalogue((await res.json()).items ?? []);
  };

  const openNewSchool = () => {
    setEditing(null);
    setForm({ name: "", code: "", address: "", contact_person: "", contact_number: "", notes: "" });
    setSchoolModal(true);
  };

  const openEditSchool = (s: School) => {
    setEditing(s);
    setForm({
      name: s.name,
      code: s.code,
      address: s.address || "",
      contact_person: s.contact_person || "",
      contact_number: s.contact_number || "",
      notes: s.notes || "",
    });
    setSchoolModal(true);
  };

  const saveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editing ? `/api/schools/${editing.id}` : "/api/schools";
      const method = editing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save school");
        return;
      }
      toast.success(editing ? "School updated" : "School created! Now assign its uniform products.");
      setSchoolModal(false);
      if (!editing && data.school?.id) {
        router.push(`/admin/schools/${data.school.id}`);
        return;
      }
      loadAll();
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (s: School) => {
    const res = await fetch(`/api/schools/${s.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !s.is_active }),
    });
    if (res.ok) {
      toast.success(s.is_active ? "School deactivated" : "School activated");
      loadAll();
    }
  };

  const openCatalogue = (s: School) => {
    setCatSchool(s);
    setAssignProductId("");
    setAssignSeasonId("");
    setAssignColor("Standard");
    loadCatalogue(s.id);
  };

  const switchFormat = (fmt: "NUMERIC" | "ALPHA" | "FREE") => {
    setSizeFormat(fmt);
    const list = fmt === "NUMERIC" ? NUMERIC_SIZES : fmt === "ALPHA" ? ALPHA_SIZES : FREE_SIZES;
    setSelectedSizes(Object.fromEntries(list.map((sz) => [sz, { enabled: false, price: "" }])));
  };

  const assignProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catSchool || !assignProductId) return;
    const chosen = Object.entries(selectedSizes)
      .filter(([, v]) => v.enabled)
      .map(([size_label, v], idx) => ({
        size_label,
        color: assignColor.trim() || "Standard",
        selling_price: Number(v.price || 0),
        sort_order: idx,
        is_active: true,
      }));

    if (chosen.length === 0) {
      toast.error("Select at least one active size.");
      return;
    }
    if (chosen.some((c) => c.selling_price <= 0)) {
      toast.error("Enter a valid selling price (₹) for every selected size.");
      return;
    }

    setAssigning(true);
    try {
      const res = await fetch("/api/school-catalogue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          school_id: catSchool.id,
          product_id: assignProductId,
          season_id: assignSeasonId || null,
          custom_color: assignColor.trim() || "Standard",
          variants: chosen,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to assign product");
        return;
      }
      toast.success("Product & size-wise prices saved for " + catSchool.name);
      loadCatalogue(catSchool.id);
    } finally {
      setAssigning(false);
    }
  };

  const filtered = schools.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.code.toLowerCase().includes(search.toLowerCase())
  );

  const sizesForFormat =
    sizeFormat === "NUMERIC" ? NUMERIC_SIZES : sizeFormat === "ALPHA" ? ALPHA_SIZES : FREE_SIZES;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Manage Schools</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Create schools and configure independent uniform catalogues, sizes (20–44), and size-wise prices.
          </p>
        </div>
        <Button onClick={openNewSchool}>
          <Plus className="h-4 w-4" />
          Add School
        </Button>
      </div>

      <div className="relative max-w-sm">
        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <Input
          placeholder="Search schools by name or code..."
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
                  <th className="text-left px-4 py-3 font-semibold">School</th>
                  <th className="text-left px-3 py-3 font-semibold">Code</th>
                  <th className="text-left px-3 py-3 font-semibold">Contact</th>
                  <th className="text-center px-3 py-3 font-semibold">Status</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400 text-xs">
                      Loading schools...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400 text-xs">
                      No schools added yet. Click &ldquo;Add School&rdquo; to create your first school.
                    </td>
                  </tr>
                ) : (
                  filtered.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{s.name}</div>
                        {s.address && <div className="text-xs text-slate-500 truncate max-w-xs">{s.address}</div>}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-[#0f2042]">{s.code}</td>
                      <td className="px-3 py-3 text-xs text-slate-600">
                        {s.contact_person || "—"}
                        {s.contact_number && <div className="text-slate-400">{s.contact_number}</div>}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Badge variant={s.is_active ? "success" : "default"}>
                          {s.is_active ? "ACTIVE" : "INACTIVE"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link href={`/admin/schools/${s.id}`}>
                            <Button size="sm" variant="primary">
                              <Layers className="h-3.5 w-3.5" />
                              Manage Catalogue
                            </Button>
                          </Link>
                          <Button size="sm" variant="outline" onClick={() => openEditSchool(s)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => toggleActive(s)} title="Toggle Active">
                            <Power className={`h-3.5 w-3.5 ${s.is_active ? "text-emerald-600" : "text-slate-400"}`} />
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

      {/* Add/Edit School Modal */}
      <Modal
        open={schoolModal}
        onClose={() => setSchoolModal(false)}
        title={editing ? "Edit School" : "Add New School"}
        description="School information appears in both Admin and Shopkeeper POS search."
      >
        <form onSubmit={saveSchool} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <Label>School Name *</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. XYZ Public School"
                required
              />
            </div>
            <div className="space-y-1">
              <Label>School Code *</Label>
              <Input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="e.g. XYZPS"
                required
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Address</Label>
            <Input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="School campus address"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Contact Person</Label>
              <Input
                value={form.contact_person}
                onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Contact Number</Label>
              <Input
                value={form.contact_number}
                onChange={(e) => setForm({ ...form, contact_number: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Notes</Label>
            <Textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Uniform policy notes..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setSchoolModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? "Update School" : "Create School"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* School Catalogue & Size-wise Pricing Modal */}
      <Modal
        open={Boolean(catSchool)}
        onClose={() => setCatSchool(null)}
        title={catSchool ? `${catSchool.name} — Uniform Catalogue & Size Pricing` : ""}
        description="Assign uniform products, activate sizes (20–44 / XS–XXXL / Free Size), and set independent school prices."
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-6">
          <form onSubmit={assignProduct} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-[#0f2042]">
              Assign / Update Uniform Product &amp; Size Prices
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label>Master Product *</Label>
                <Select
                  value={assignProductId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setAssignProductId(pid);
                    const p = products.find((x) => x.id === pid);
                    if (p?.season_id) setAssignSeasonId(p.season_id);
                    if (p?.default_color) setAssignColor(p.default_color);
                    if (p?.size_format && p.size_format !== "CUSTOM") switchFormat(p.size_format);
                  }}
                  required
                >
                  <option value="">Select product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku_prefix})
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1">
                <Label>Season</Label>
                <Select value={assignSeasonId} onChange={(e) => setAssignSeasonId(e.target.value)}>
                  <option value="">Default from product</option>
                  {seasons.map((se) => (
                    <option key={se.id} value={se.id}>
                      {se.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1">
                <Label>Colour</Label>
                <Input
                  value={assignColor}
                  onChange={(e) => setAssignColor(e.target.value)}
                  placeholder="e.g. White / Navy"
                />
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

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
              {sizesForFormat.map((sz) => {
                const state = selectedSizes[sz] ?? { enabled: false, price: "" };
                return (
                  <div
                    key={sz}
                    className={`rounded-lg border p-2 transition-colors ${
                      state.enabled ? "bg-white border-blue-500 ring-1 ring-blue-500/20" : "bg-white/60 border-slate-200"
                    }`}
                  >
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-900 mb-1.5">
                      <input
                        type="checkbox"
                        checked={state.enabled}
                        onChange={(e) =>
                          setSelectedSizes((prev) => ({
                            ...prev,
                            [sz]: { ...state, enabled: e.target.checked },
                          }))
                        }
                        className="accent-blue-700 h-3.5 w-3.5"
                      />
                      <span>Size {sz}</span>
                    </label>
                    <Input
                      type="number"
                      min="1"
                      step="1"
                      placeholder="₹ Price"
                      disabled={!state.enabled}
                      value={state.price}
                      onChange={(e) =>
                        setSelectedSizes((prev) => ({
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

            <div className="flex justify-end">
              <Button type="submit" disabled={assigning}>
                {assigning && <Loader2 className="h-4 w-4 animate-spin" />}
                Save School Product &amp; Prices
              </Button>
            </div>
          </form>

          {/* Existing Catalogue */}
          <div className="space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Assigned Uniforms ({catalogue.length})
            </div>
            {catalogue.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">
                No products assigned to this school yet.
              </div>
            ) : (
              catalogue.map((item) => (
                <div key={item.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div className="font-semibold text-sm text-slate-900">
                      {item.custom_name || item.product.name}
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      {item.season && <Badge variant="blue">{item.season.name}</Badge>}
                      {item.product.category && <Badge>{item.product.category.name}</Badge>}
                    </div>
                  </div>
                  <div className="p-3 flex flex-wrap gap-2">
                    {item.variants.map((v) => (
                      <div
                        key={v.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs flex items-center gap-2"
                      >
                        <span className="font-mono font-bold text-[#0f2042]">{v.size_label}</span>
                        <span className="text-slate-400">|</span>
                        <span className="font-semibold text-slate-900 tabular-nums">
                          {formatINR(v.selling_price)}
                        </span>
                        <span className="text-slate-400">|</span>
                        <span className={`font-semibold tabular-nums ${v.quantity <= 0 ? "text-red-600" : "text-emerald-700"}`}>
                          {v.quantity} pcs
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
