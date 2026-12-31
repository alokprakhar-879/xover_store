"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Power, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { useRealtimeTables, emitDataChanged } from "@/lib/use-realtime";
import type { Category } from "@/types/database";

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", code: "", description: "" });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/categories");
    if (res.ok) setCategories((await res.json()).categories ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(["categories", "products"], load);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to add category");
        return;
      }
      toast.success(
        data.product
          ? `Category & Master Product "${data.product.name}" added — ready to assign to any school!`
          : "Category added"
      );
      emitDataChanged(["categories", "products"]);
      setOpen(false);
      setForm({ name: "", code: "", description: "" });
      load();
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (c: Category) => {
    const res = await fetch("/api/categories", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: c.id, is_active: !c.is_active }),
    });
    if (res.ok) {
      toast.success(c.is_active ? "Category deactivated" : "Category activated");
      load();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Manage Categories</h1>
          <p className="text-xs text-slate-500 mt-0.5">Organize shirts, trousers, blazers, socks, ties, raincoats, and custom items.</p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          Add Category
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Category</th>
                  <th className="text-left px-3 py-3 font-semibold">Code</th>
                  <th className="text-center px-3 py-3 font-semibold">Status</th>
                  <th className="text-right px-4 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categories.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">{c.name}</td>
                    <td className="px-3 py-3 font-mono text-xs text-blue-700">{c.code}</td>
                    <td className="px-3 py-3 text-center">
                      <Badge variant={c.is_active ? "success" : "default"}>
                        {c.is_active ? "ACTIVE" : "INACTIVE"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => toggle(c)}>
                        <Power className="h-3.5 w-3.5" />
                        {c.is_active ? "Deactivate" : "Activate"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Add Uniform Category">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1">
            <Label>Category Name *</Label>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Lab Coat"
              required
            />
          </div>
          <div className="space-y-1">
            <Label>Code *</Label>
            <Input
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="LAB_COAT"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Category
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
