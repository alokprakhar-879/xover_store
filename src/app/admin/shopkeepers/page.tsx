"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  UserPlus,
  KeyRound,
  Power,
  Loader2,
  Pencil,
  Eye,
  EyeOff,
  ReceiptIndianRupee,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import type { Profile } from "@/types/database";
import { useRealtimeTables } from "@/lib/use-realtime";
import { formatDateTimeIN, formatINR } from "@/lib/utils";

interface ShopkeeperWithStats extends Profile {
  stats?: { total_bills: number; total_revenue: number };
}

function getPasswordStrength(pw: string): { label: string; score: number; barColor: string } {
  if (!pw) return { label: "Enter password", score: 0, barColor: "bg-slate-200" };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^a-zA-Z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { label: "Weak", score: 1, barColor: "bg-red-500" };
  if (score === 2) return { label: "Fair", score: 2, barColor: "bg-amber-500" };
  if (score === 3) return { label: "Good", score: 3, barColor: "bg-blue-500" };
  return { label: "Strong", score: 4, barColor: "bg-emerald-600" };
}

export default function AdminShopkeepersPage() {
  const [list, setList] = useState<ShopkeeperWithStats[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<ShopkeeperWithStats | null>(null);
  const [resetUser, setResetUser] = useState<ShopkeeperWithStats | null>(null);

  const [showCreatePw, setShowCreatePw] = useState(false);
  const [showResetPw, setShowResetPw] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmResetPw, setConfirmResetPw] = useState("");
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    full_name: "",
    username: "",
    password: "",
    confirm_password: "",
    phone: "",
    is_active: true,
    can_apply_discount: false,
    can_edit_price: false,
    can_approve_returns: false,
    notes: "",
  });

  const [editForm, setEditForm] = useState({
    full_name: "",
    username: "",
    phone: "",
    notes: "",
  });

  const load = useCallback(async () => {
    const res = await fetch("/api/shopkeepers", { cache: "no-store" });
    if (res.ok) setList((await res.json()).shopkeepers ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(["profiles", "sales"], load);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password.length < 8) {
      toast.error("Password must be at least 8 characters long.");
      return;
    }
    if (form.password !== form.confirm_password) {
      toast.error("Password and Confirm Password do not match.");
      return;
    }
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
      toast.success(`Shopkeeper "${form.username.toLowerCase()}" created successfully`);
      setCreateOpen(false);
      setForm({
        full_name: "",
        username: "",
        password: "",
        confirm_password: "",
        phone: "",
        is_active: true,
        can_apply_discount: false,
        can_edit_price: false,
        can_approve_returns: false,
        notes: "",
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
      return false;
    }
    toast.success(msg);
    load();
    return true;
  };

  const openEdit = (u: ShopkeeperWithStats) => {
    setEditUser(u);
    setEditForm({
      full_name: u.full_name,
      username: u.username || "",
      phone: u.phone || "",
      notes: u.notes || "",
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setSaving(true);
    try {
      const ok = await patchUser(
        editUser.id,
        {
          full_name: editForm.full_name,
          username: editForm.username.trim().toLowerCase(),
          phone: editForm.phone || null,
          notes: editForm.notes || null,
        },
        "Shopkeeper details & Login ID updated"
      );
      if (ok) setEditUser(null);
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    if (newPassword.length < 8) {
      toast.error("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmResetPw) {
      toast.error("New Password and Confirm Password do not match.");
      return;
    }
    setSaving(true);
    try {
      const ok = await patchUser(
        resetUser.id,
        { new_password: newPassword, confirm_password: confirmResetPw },
        "Password reset securely"
      );
      if (ok) {
        setResetUser(null);
        setNewPassword("");
        setConfirmResetPw("");
      }
    } finally {
      setSaving(false);
    }
  };

  const createPwStrength = getPasswordStrength(form.password);
  const resetPwStrength = getPasswordStrength(newPassword);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Manage Shopkeepers</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Admin manually sets unique Login IDs &amp; passwords (never auto-generated, never stored plaintext).
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <UserPlus className="h-4 w-4" />
          Create New Shopkeeper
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
                  <th className="text-right px-3 py-3 font-semibold">Sales Activity</th>
                  <th className="text-center px-3 py-3 font-semibold">Permissions</th>
                  <th className="text-left px-3 py-3 font-semibold">Last Login</th>
                  <th className="text-center px-3 py-3 font-semibold">Status</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                      No Shopkeeper accounts yet. Click &ldquo;Create New Shopkeeper&rdquo; to issue credentials.
                    </td>
                  </tr>
                ) : (
                  list.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 text-sm">{u.full_name}</div>
                        <div className="text-slate-500">{u.phone || "No mobile"}</div>
                      </td>
                      <td className="px-3 py-3 font-mono font-bold text-blue-700">
                        {u.username}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="font-semibold text-slate-900 tabular-nums">
                          {formatINR(u.stats?.total_revenue ?? 0)}
                        </div>
                        <div className="text-[10px] text-slate-500 tabular-nums">
                          {u.stats?.total_bills ?? 0} bill(s)
                        </div>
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
                      <td className="px-3 py-3 text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTimeIN(u.last_login_at)}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Badge variant={u.is_active ? "success" : "danger"}>
                          {u.is_active ? "ACTIVE" : "INACTIVE"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link href={`/admin/sales`}>
                            <Button size="sm" variant="ghost" title="View Sales">
                              <ReceiptIndianRupee className="h-3.5 w-3.5 text-slate-600" />
                            </Button>
                          </Link>
                          <Button size="sm" variant="outline" onClick={() => openEdit(u)} title="Edit / Update Login ID">
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setResetUser(u);
                              setNewPassword("");
                              setConfirmResetPw("");
                            }}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Reset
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
                            title={u.is_active ? "Deactivate" : "Activate"}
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

      {/* Create New Shopkeeper Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Shopkeeper"
        description="Manually assign a unique Login ID and password. Stored securely via Supabase Auth."
      >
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
              <Label>Mobile Number (optional)</Label>
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="10-digit mobile"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Login ID *</Label>
              <Input
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
                placeholder="e.g. rahul01"
                required
              />
              <div className="text-[10px] text-slate-500">Unique, case-insensitive (letters, numbers, . _ -)</div>
            </div>
            <div className="space-y-1">
              <Label>Account Status</Label>
              <Select
                value={form.is_active ? "ACTIVE" : "INACTIVE"}
                onChange={(e) => setForm({ ...form, is_active: e.target.value === "ACTIVE" })}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Password *</Label>
              <div className="relative">
                <Input
                  type={showCreatePw ? "text" : "password"}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Min 8 characters"
                  minLength={8}
                  required
                  className="pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowCreatePw((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showCreatePw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Confirm Password *</Label>
              <Input
                type={showCreatePw ? "text" : "password"}
                value={form.confirm_password}
                onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
                placeholder="Re-enter password"
                minLength={8}
                required
              />
            </div>
          </div>

          {/* Password Strength Indicator */}
          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-500">Password Strength</span>
              <span className="font-semibold text-slate-800">{createPwStrength.label}</span>
            </div>
            <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${createPwStrength.barColor}`}
                style={{ width: `${(createPwStrength.score / 4) * 100}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label>Notes (optional)</Label>
            <Textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Counter assignment or staff notes"
            />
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

      {/* Edit Shopkeeper & Update Login ID Modal */}
      <Modal
        open={Boolean(editUser)}
        onClose={() => setEditUser(null)}
        title={`Edit Shopkeeper — ${editUser?.full_name}`}
        description="You can update name, mobile, notes, and Login ID (uniqueness verified server-side)."
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="space-y-1">
            <Label>Full Name *</Label>
            <Input
              value={editForm.full_name}
              onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Login ID *</Label>
              <Input
                value={editForm.username}
                onChange={(e) => setEditForm({ ...editForm, username: e.target.value.toLowerCase() })}
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Mobile Number</Label>
              <Input
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Notes</Label>
            <Textarea
              value={editForm.notes}
              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditUser(null)}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetUser)}
        onClose={() => setResetUser(null)}
        title={`Reset Password — ${resetUser?.username}`}
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div className="space-y-1">
            <Label>New Password *</Label>
            <div className="relative">
              <Input
                type={showResetPw ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={8}
                required
                placeholder="Minimum 8 characters"
                className="pr-9"
              />
              <button
                type="button"
                onClick={() => setShowResetPw((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showResetPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-1">
            <Label>Confirm New Password *</Label>
            <Input
              type={showResetPw ? "text" : "password"}
              value={confirmResetPw}
              onChange={(e) => setConfirmResetPw(e.target.value)}
              minLength={8}
              required
              placeholder="Re-enter new password"
            />
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-500">Password Strength</span>
              <span className="font-semibold text-slate-800">{resetPwStrength.label}</span>
            </div>
            <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${resetPwStrength.barColor}`}
                style={{ width: `${(resetPwStrength.score / 4) * 100}%` }}
              />
            </div>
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
