"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UserPlus, KeyRound, Power, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import type { Profile } from "@/types/database";
import { formatDateTimeIN } from "@/lib/utils";

export default function AdminShopkeepersPage() {
  const [list, setList] = useState<Profile[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [resetUser, setResetUser] = useState<Profile | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    username: "",
    password: "",
    phone: "",
    can_apply_discount: false,
    can_edit_price: false,
    can_approve_returns: false,
  });

  const load = useCallback(async () => {
    const res = await fetch("/api/shopkeepers", { cache: "no-store" });
    if (res.ok) setList((await res.json()).shopkeepers ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/shopkeepers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create Shopkeeper");
        return;
      }
      toast.success(`Shopkeeper @${form.username} created successfully`);
      setCreateOpen(false);
      setForm({
        full_name: "",
        username: "",
        password: "",
        phone: "",
        can_apply_discount: false,
        can_edit_price: false,
        can_approve_returns: false,
      });
      load();
    } finally {
      setSaving(false);
    }
  };

  const patchUser = async (id: string, payload: Record<string, unknown>, msg: string) => {
    const res = await fetch("/api/shopkeepers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Update failed");
      return;
    }
    toast.success(msg);
    load();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    setSaving(true);
    try {
      await patchUser(resetUser.id, { new_password: newPassword }, "Password reset securely");
      setResetUser(null);
      setNewPassword("");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Manage Shopkeepers</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Create staff Login IDs, reset passwords securely (Supabase Auth), toggle active status, and control permissions.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <UserPlus className="h-4 w-4" />
          Create Shopkeeper
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Shopkeeper</th>
                  <th className="text-left px-3 py-3 font-semibold">Login ID</th>
                  <th className="text-center px-3 py-3 font-semibold">Permissions</th>
                  <th className="text-left px-3 py-3 font-semibold">Last Login</th>
                  <th className="text-center px-3 py-3 font-semibold">Status</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      No Shopkeeper accounts yet. Click &ldquo;Create Shopkeeper&rdquo; to issue credentials.
                    </td>
                  </tr>
                ) : (
                  list.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 text-sm">{u.full_name}</div>
                        <div className="text-slate-500">{u.phone || "No phone"}</div>
                      </td>
                      <td className="px-3 py-3 font-mono font-semibold text-blue-700">
                        @{u.username}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              patchUser(u.id, { can_apply_discount: !u.can_apply_discount }, "Discount permission updated")
                            }
                            className="cursor-pointer"
                          >
                            <Badge variant={u.can_apply_discount ? "blue" : "default"}>Discount</Badge>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              patchUser(u.id, { can_edit_price: !u.can_edit_price }, "Price edit permission updated")
                            }
                            className="cursor-pointer"
                          >
                            <Badge variant={u.can_edit_price ? "warning" : "default"}>Price Edit</Badge>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              patchUser(u.id, { can_approve_returns: !u.can_approve_returns }, "Return approval updated")
                            }
                            className="cursor-pointer"
                          >
                            <Badge variant={u.can_approve_returns ? "success" : "default"}>Approve Returns</Badge>
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-500 tabular-nums">
                        {formatDateTimeIN(u.last_login_at)}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Badge variant={u.is_active ? "success" : "danger"}>
                          {u.is_active ? "ACTIVE" : "DISABLED"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setResetUser(u);
                              setNewPassword("");
                            }}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Reset Password
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              patchUser(
                                u.id,
                                { is_active: !u.is_active },
                                u.is_active ? "Account deactivated" : "Account activated"
                              )
                            }
                          >
                            <Power className={`h-3.5 w-3.5 ${u.is_active ? "text-emerald-600" : "text-red-500"}`} />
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

      {/* Create Shopkeeper Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Shopkeeper Account">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Full Name *</Label>
              <Input
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="e.g. Rahul Verma"
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Phone</Label>
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="10-digit mobile"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Login ID / Username *</Label>
              <Input
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
                placeholder="e.g. counter1"
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Initial Password *</Label>
              <Input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Min 6 characters"
                minLength={6}
                required
              />
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2 text-xs">
            <div className="font-semibold text-slate-800">Optional Permissions (off by default)</div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.can_apply_discount}
                onChange={(e) => setForm({ ...form, can_apply_discount: e.target.checked })}
                className="accent-blue-700"
              />
              Allow applying discounts at POS
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.can_edit_price}
                onChange={(e) => setForm({ ...form, can_edit_price: e.target.checked })}
                className="accent-blue-700"
              />
              Allow overriding Admin-set selling prices
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.can_approve_returns}
                onChange={(e) => setForm({ ...form, can_approve_returns: e.target.checked })}
                className="accent-blue-700"
              />
              Allow approving returns &amp; exchanges
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Account
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetUser)}
        onClose={() => setResetUser(null)}
        title={`Reset Password — @${resetUser?.username}`}
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div className="space-y-1">
            <Label>New Password *</Label>
            <Input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={6}
              required
              placeholder="Minimum 6 characters"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setResetUser(null)}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Update Password
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
