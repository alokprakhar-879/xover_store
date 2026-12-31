"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Eye, Ban, RefreshCw, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { PaymentStatusBadge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { InvoiceViewer, buildInvoicePayloadFromSale } from "@/components/invoice-viewer";
import { formatDateTimeIN, formatINR } from "@/lib/utils";
import type { InvoicePayload, School } from "@/types/database";
import { useRealtimeTables } from "@/lib/use-realtime";

interface SaleListRow {
  id: string;
  sale_number: string;
  grand_total: number;
  amount_paid: number;
  balance_due: number;
  payment_method: string;
  payment_status: string;
  sale_status: string;
  created_at: string;
  school?: { name?: string };
  shopkeeper?: { full_name?: string };
  invoices?: Array<{ invoice_number: string }>;
}

export default function AdminSalesPage() {
  const [sales, setSales] = useState<SaleListRow[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [filters, setFilters] = useState({ school_id: "", payment_method: "", payment_status: "", from: "", to: "" });
  const [loading, setLoading] = useState(true);
  const [invoiceModal, setInvoiceModal] = useState<InvoicePayload | null>(null);
  const [cancelSale, setCancelSale] = useState<SaleListRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filters.school_id) qs.set("school_id", filters.school_id);
      if (filters.payment_method) qs.set("payment_method", filters.payment_method);
      if (filters.payment_status) qs.set("payment_status", filters.payment_status);
      if (filters.from) qs.set("from", filters.from);
      if (filters.to) qs.set("to", filters.to);

      const res = await fetch(`/api/sales?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) setSales((await res.json()).sales ?? []);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetch("/api/schools").then(async (r) => {
      if (r.ok) setSchools((await r.json()).schools ?? []);
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(["sales", "payments"], load);

  const viewInvoice = async (id: string) => {
    const res = await fetch(`/api/sales/${id}`);
    if (res.ok) {
      const data = await res.json();
      setInvoiceModal(buildInvoicePayloadFromSale(data.sale, data.settings));
    }
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelSale) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/sales/${cancelSale.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CANCEL", reason: cancelReason }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Cancellation failed");
        return;
      }
      toast.success("Sale reversed & stock restored");
      setCancelSale(null);
      setCancelReason("");
      load();
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Sales Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            All shopkeeper sales &amp; invoices. Finalized sales are never deleted — only reversed via authorized cancellation.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={load}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <Select value={filters.school_id} onChange={(e) => setFilters({ ...filters, school_id: e.target.value })}>
            <option value="">All Schools</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
          <Select value={filters.payment_method} onChange={(e) => setFilters({ ...filters, payment_method: e.target.value })}>
            <option value="">All Methods (Cash/UPI)</option>
            <option value="CASH">Cash</option>
            <option value="UPI">Online UPI</option>
          </Select>
          <Select value={filters.payment_status} onChange={(e) => setFilters({ ...filters, payment_status: e.target.value })}>
            <option value="">All Payment Statuses</option>
            <option value="PAID">Paid</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="AWAITING_PAYMENT">Awaiting Payment</option>
            <option value="PENDING_VERIFICATION">Pending Verification</option>
            <option value="CANCELLED">Cancelled</option>
          </Select>
          <Input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
          <Input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Invoice / Sale</th>
                  <th className="text-left px-3 py-3 font-semibold">Date &amp; Time</th>
                  <th className="text-left px-3 py-3 font-semibold">School</th>
                  <th className="text-left px-3 py-3 font-semibold">Shopkeeper</th>
                  <th className="text-right px-3 py-3 font-semibold">Total</th>
                  <th className="text-right px-3 py-3 font-semibold">Balance</th>
                  <th className="text-center px-3 py-3 font-semibold">Method</th>
                  <th className="text-center px-3 py-3 font-semibold">Status</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                      No matching sales found.
                    </td>
                  </tr>
                ) : (
                  sales.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                        {s.invoices?.[0]?.invoice_number || s.sale_number}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTimeIN(s.created_at)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{s.school?.name || "—"}</td>
                      <td className="px-3 py-2.5 text-slate-600">{s.shopkeeper?.full_name || "—"}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{formatINR(s.grand_total)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-red-700">
                        {Number(s.balance_due) > 0 ? formatINR(s.balance_due) : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-center font-medium">{s.payment_method}</td>
                      <td className="px-3 py-2.5 text-center">
                        <PaymentStatusBadge status={s.payment_status} />
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => viewInvoice(s.id)}>
                            <Eye className="h-3.5 w-3.5" />
                            Bill
                          </Button>
                          {s.sale_status !== "CANCELLED" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setCancelSale(s);
                                setCancelReason("");
                              }}
                              title="Reverse / Cancel Sale"
                            >
                              <Ban className="h-3.5 w-3.5 text-red-600" />
                            </Button>
                          )}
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

      <Modal
        open={Boolean(invoiceModal)}
        onClose={() => setInvoiceModal(null)}
        title="Invoice Preview & Print"
        maxWidthClass="max-w-4xl"
      >
        {invoiceModal && <InvoiceViewer invoice={invoiceModal} onClose={() => setInvoiceModal(null)} />}
      </Modal>

      <Modal
        open={Boolean(cancelSale)}
        onClose={() => setCancelSale(null)}
        title={`Reverse Sale ${cancelSale?.sale_number}`}
        description="This creates a permanent reversal audit log and restores sold quantities back to the central godown."
      >
        <form onSubmit={handleCancel} className="space-y-4">
          <div className="space-y-1">
            <Label>Cancellation Reason *</Label>
            <Textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              required
              placeholder="Explain why this sale is being reversed..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelSale(null)}>Back</Button>
            <Button type="submit" variant="danger" disabled={cancelling}>
              {cancelling && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm Reversal
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
