"use client";

import React, { useEffect, useState } from "react";
import { Save, Loader2, ShieldAlert, Upload, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import type { BusinessSettings } from "@/types/database";

const DEFAULT_SETTINGS: BusinessSettings = {
  id: 1,
  business_name: "XOVER UNIFORM STORE",
  business_address: "",
  phone: "",
  email: "",
  logo_url: null,
  gstin: "",
  gst_enabled: false,
  default_tax_rate: 0,
  invoice_prefix: "XOVER",
  invoice_footer_text: "Thank You for Shopping with XOVER Uniform Store.",
  merchant_upi_id: "",
  upi_payee_name: "XOVER UNIFORM STORE",
  merchant_qr_image_url: null,
  qr_mode: "STATIC",
  bank_payment_info: "",
  payment_notes: "",
  verification_mode: "MANUAL",
  low_stock_threshold: 5,
  allow_partial_cash: true,
  require_customer_info: false,
  upi_reservation_minutes: 15,
};

export default function AdminSettingsPage() {
  const [form, setForm] = useState<BusinessSettings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);

  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingQr(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/settings/qr-upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "QR upload failed.");
        return;
      }
      setForm((prev) => ({ ...prev, merchant_qr_image_url: data.url }));
      toast.success("Merchant QR image uploaded (original untouched file stored).");
    } finally {
      setUploadingQr(false);
      e.target.value = "";
    }
  };

  const handleQrRemove = async () => {
    const res = await fetch("/api/settings/qr-upload", { method: "DELETE" });
    if (res.ok) {
      setForm((prev) => ({ ...prev, merchant_qr_image_url: null }));
      toast.success("Uploaded QR image removed.");
    }
  };

  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" }).then(async (r) => {
      if (r.ok) {
        const d = await r.json();
        if (d.settings) setForm({ ...DEFAULT_SETTINGS, ...d.settings });
      }
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          business_name: form.business_name,
          business_address: form.business_address,
          phone: form.phone,
          email: form.email,
          gstin: form.gstin || null,
          gst_enabled: form.gst_enabled,
          default_tax_rate: Number(form.default_tax_rate || 0),
          invoice_prefix: form.invoice_prefix,
          invoice_footer_text: form.invoice_footer_text,
          merchant_upi_id: form.merchant_upi_id,
          upi_payee_name: form.upi_payee_name,
          qr_mode: form.qr_mode || "STATIC",
          bank_payment_info: form.bank_payment_info || null,
          payment_notes: form.payment_notes || null,
          verification_mode: form.verification_mode,
          low_stock_threshold: Number(form.low_stock_threshold || 5),
          allow_partial_cash: form.allow_partial_cash,
          require_customer_info: form.require_customer_info,
          upi_reservation_minutes: Number(form.upi_reservation_minutes || 15),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save settings");
        return;
      }
      toast.success("Business settings saved successfully");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Business Settings</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Admin-only configuration for invoice identity, Merchant UPI QR, GST, partial cash, and reservation timers.
          </p>
        </div>
        <Button type="submit" disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Settings
        </Button>
      </div>

      {/* Business Profile */}
      <Card>
        <CardHeader>
          <CardTitle>Business Profile &amp; Invoice Identity</CardTitle>
          <CardDescription>Printed on every A4 invoice and 80mm thermal receipt.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <Label>Business Name</Label>
              <Input
                value={form.business_name}
                onChange={(e) => setForm({ ...form, business_name: e.target.value })}
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Invoice Prefix</Label>
              <Input
                value={form.invoice_prefix}
                onChange={(e) => setForm({ ...form, invoice_prefix: e.target.value.toUpperCase() })}
                placeholder="XOVER"
                required
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Business Address</Label>
            <Textarea
              value={form.business_address}
              onChange={(e) => setForm({ ...form, business_address: e.target.value })}
              placeholder="Shop no., street, city, state, PIN"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Contact Number</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Email (optional)</Label>
              <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.gst_enabled}
                onChange={(e) => setForm({ ...form, gst_enabled: e.target.checked })}
                className="accent-blue-700 h-4 w-4"
              />
              Enable GST / Tax Invoices
            </label>
            <div className="space-y-1">
              <Label>GSTIN (if enabled)</Label>
              <Input
                value={form.gstin || ""}
                onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                disabled={!form.gst_enabled}
              />
            </div>
            <div className="space-y-1">
              <Label>Default Tax Rate (%)</Label>
              <Input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={form.default_tax_rate}
                onChange={(e) => setForm({ ...form, default_tax_rate: Number(e.target.value) })}
                disabled={!form.gst_enabled}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Invoice Footer Message</Label>
            <Input
              value={form.invoice_footer_text}
              onChange={(e) => setForm({ ...form, invoice_footer_text: e.target.value })}
            />
          </div>
        </CardContent>
      </Card>

      {/* Merchant UPI Payment Settings */}
      <Card>
        <CardHeader>
          <CardTitle>Merchant UPI Payment Settings</CardTitle>
          <CardDescription>
            Displayed dynamically as a live QR code &amp; UPI ID during Online UPI billing. Never hardcoded.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 flex items-start gap-2.5">
            <ShieldAlert className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
            <span>
              <strong>Security note:</strong> Displaying a QR code never automatically marks a payment as Paid.
              In <strong>Manual Verification Mode</strong>, staff verify the credit in the Merchant Bank App and record the UTR before finalizing.
              Official Bank API mode requires server-side bank credentials in <code className="font-mono">.env.local</code>.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Merchant UPI ID *</Label>
              <Input
                value={form.merchant_upi_id}
                onChange={(e) => setForm({ ...form, merchant_upi_id: e.target.value })}
                placeholder="e.g. xoveruniforms@okaxis"
              />
            </div>
            <div className="space-y-1">
              <Label>UPI Payee Name</Label>
              <Input
                value={form.upi_payee_name}
                onChange={(e) => setForm({ ...form, upi_payee_name: e.target.value })}
                placeholder="XOVER UNIFORM STORE"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label>QR Display Mode</Label>
              <Select
                value={form.qr_mode || "STATIC"}
                onChange={(e) => setForm({ ...form, qr_mode: e.target.value as "STATIC" | "DYNAMIC" })}
              >
                <option value="STATIC">Static Merchant QR (uploaded image)</option>
                <option value="DYNAMIC">Dynamic UPI URI QR (exact bill amount)</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Payment Verification Mode</Label>
              <Select
                value={form.verification_mode}
                onChange={(e) => setForm({ ...form, verification_mode: e.target.value as "MANUAL" | "BANK_API" })}
              >
                <option value="MANUAL">Manual Verification (Bank App + UTR)</option>
                <option value="BANK_API">Official Bank Dynamic QR API (requires env credentials)</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>UPI Reservation Expiry (Minutes)</Label>
              <Input
                type="number"
                min="1"
                max="1440"
                value={form.upi_reservation_minutes}
                onChange={(e) => setForm({ ...form, upi_reservation_minutes: Number(e.target.value) })}
              />
            </div>
          </div>

          {/* Merchant QR Image Upload */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Label>Merchant QR Code Image (Original Untouched File)</Label>
                <p className="text-[11px] text-slate-500">
                  Upload your bank-issued PNG, JPG, or WebP QR image. Stored untouched in Supabase Storage.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer">
                  {uploadingQr ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  {form.merchant_qr_image_url ? "Replace QR" : "Upload QR Image"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleQrUpload}
                    className="hidden"
                    disabled={uploadingQr}
                  />
                </label>
                {form.merchant_qr_image_url && (
                  <Button type="button" size="sm" variant="ghost" onClick={handleQrRemove}>
                    <Trash2 className="h-3.5 w-3.5 text-red-600" />
                  </Button>
                )}
              </div>
            </div>
            {form.merchant_qr_image_url && (
              <div className="inline-block rounded-xl border border-slate-200 bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={form.merchant_qr_image_url}
                  alt="Uploaded Merchant UPI QR"
                  className="w-40 h-40 object-contain"
                />
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Inventory & POS Rules */}
      <Card>
        <CardHeader>
          <CardTitle>Inventory &amp; POS Billing Rules</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label>Default Low Stock Alert Threshold</Label>
              <Input
                type="number"
                min="0"
                value={form.low_stock_threshold}
                onChange={(e) => setForm({ ...form, low_stock_threshold: Number(e.target.value) })}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={form.allow_partial_cash}
              onChange={(e) => setForm({ ...form, allow_partial_cash: e.target.checked })}
              className="accent-blue-700 h-4 w-4"
            />
            Allow Partial Cash Payments (record underpaid bills as PARTIALLY PAID with Balance Due)
          </label>
          <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={form.require_customer_info}
              onChange={(e) => setForm({ ...form, require_customer_info: e.target.checked })}
              className="accent-blue-700 h-4 w-4"
            />
            Require Customer Name &amp; Mobile Number on every sale
          </label>
        </CardContent>
      </Card>
    </form>
  );
}
