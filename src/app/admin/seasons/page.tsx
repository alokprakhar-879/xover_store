"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Power, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { useRealtimeTables } from "@/lib/use-realtime";
import type { Season } from "@/types/database";

export default function AdminSeasonsPage() {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", code: "", description: "", sort_order: 10 });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/seasons");
    if (res.ok) setSeasons((await res.json()).seasons ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(["seasons"], load);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/seasons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save season");
        return;
      }
      toast.success("Season added");
      setOpen(false);
      setForm({ name: "", code: "", description: "", sort_order: 10 });
      load();
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (s: Season) => {
    const res = await fetch("/api/seasons", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: s.id, is_active: !s.is_active }),
    });
    if (res.ok) {
      toast.success(s.is_active ? "Season deactivated" : "Season activated");
      load();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Manage Seasons</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Default 6 uniform seasons (Summer, Winter, Monsoon, Sports/PT, House-wise, Special/Ceremonial) plus custom seasons.
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          Add Season
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {seasons.map((s) => (
          <Card key={s.id} className="flex flex-col justify-between">
            <CardContent className="p-5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-[11px] font-semibold text-blue-700">{s.code}</div>
                  <h3 className="font-bold text-slate-900 text-base">{s.name}</h3>
                </div>
                <Badge variant={s.is_active ? "success" : "default"}>
                  {s.is_active ? "ACTIVE" : "INACTIVE"}
                </Badge>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {s.description || "Custom uniform season collection."}
              </p>
              <div className="pt-3 flex justify-end">
                <Button size="sm" variant="outline" onClick={() => toggle(s)}>
                  <Power className="h-3.5 w-3.5" />
                  {s.is_active ? "Deactivate" : "Activate"}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Add Uniform Season">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <Label>Season Name *</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Annual Day Collection"
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Code *</Label>
              <Input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="ANNUAL"
                required
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Description</Label>
            <Textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Season
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
