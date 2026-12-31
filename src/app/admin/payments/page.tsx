"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle, RefreshCw, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { PaymentStatusBadge, Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { downloadCsv, formatDateTimeIN, formatINR } from "@/lib/utils";
import { useRealtimeTables } from "@/lib/use-realtime";

interface PaymentRow {
  id: string;
  payment_number: string;
  sale_id: string;
  payment_method: "CASH" | "UPI";
  amount_expected: number;
  amount_received: number;
  balance_remaining: number;
  status: string;
  upi_reference_utr: string | null;
  reconciled: boolean;
  created_at: string;
  sale?: {
    id: string;
    sale_number: string;
    balance_due: number;
    school?: { name?: string };
    invoices?: Array<{ invoice_number: string }>;
  };
  recorder?: { full_name?: string };
  verifier?: { full_name?: string };
}

export default function AdminPaymentsPage() {
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [method, setMethod] = useState("");
  const [status, setStatus] = useState("");
  const [verifyTarget, setVerifyTarget] = useState<PaymentRow | null>(null);
  const [utr, setUtr] = useState("");
  const [balanceTarget, setBalanceTarget] = useState<PaymentRow | null>(null);
  const [collectAmount, setCollectAmount] = useState("");
  const [collectMethod, setCollectMethod] = useState<"CASH" | "UPI">("CASH");
  const [collectUtr, setCollectUtr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (method) qs.set("method", method);
    if (status) qs.set("status", status);
    const res = await fetch(`/api/payments?${qs.toString()}`, { cache: "no-store" });
    if (res.ok) setPayments((await res.json()).payments ?? []);
  }, [method, status]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(["payments", "sales"], load);

  const cashSum = payments
    .filter((p) => p.payment_method === "CASH" && p.status === "PAID")
    .reduce((a, b) => a + Number(b.amount_received || 0), 0);
  const upiSum = payments
    .filter((p) => p.payment_method === "UPI" && p.status === "PAID")
    .reduce((a, b) => a + Number(b.amount_received || 0), 0);
  const pendingUpi = payments.filter((p) =>
    ["AWAITING_PAYMENT", "PENDING_VERIFICATION"].includes(p.status)
  ).length;
  const outstanding = payments
    .filter((p) => p.status === "PARTIALLY_PAID")
    .reduce((a, b) => a + Number(b.balance_remaining || 0), 0);

  const doVerify = async (action: "CONFIRM" | "FAIL" | "CANCEL") => {
    if (!verifyTarget) return;
    if (action === "CONFIRM" && !utr.trim()) {
      toast.error("Enter the verified Bank UTR / UPI Reference Number first.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "VERIFY_UPI",
          sale_id: verifyTarget.sale_id,
          action,
          upi_utr: utr.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Verification failed");
        return;
      }
      toast.success(action === "CONFIRM" ? "UPI verified & invoice finalized!" : "Payment status updated.");
      setVerifyTarget(null);
      setUtr("");
      load();
    } finally {
      setBusy(false);
    }
  };

  const toggleReconciled = async (p: PaymentRow) => {
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "RECONCILE", payment_id: p.id, reconciled: !p.reconciled }),
    });
    if (res.ok) {
      toast.success(!p.reconciled ? "Marked reconciled with bank" : "Marked unreconciled");
      load();
    }
  };

  const doCollectBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!balanceTarget) return;
    setBusy(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "COLLECT_BALANCE",
          sale_id: balanceTarget.sale_id,
          amount: Number(collectAmount),
          payment_method: collectMethod,
          upi_utr: collectMethod === "UPI" ? collectUtr : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to collect balance");
        return;
      }
      toast.success(`Collected ${formatINR(data.result.amount_applied)}. Balance: ${formatINR(data.result.balance_due)}`);
      setBalanceTarget(null);
      load();
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    downloadCsv(
      "xover-payments-reconciliation.csv",
      ["Payment No", "Date", "Invoice", "Method", "Expected", "Received", "Balance", "Status", "UTR", "Reconciled"],
      payments.map((p) => [
        p.payment_number,
        formatDateTimeIN(p.created_at),
        p.sale?.invoices?.[0]?.invoice_number || p.sale?.sale_number || "",
        p.payment_method,
        p.amount_expected,
        p.amount_received,
        p.balance_remaining,
        p.status,
        p.upi_reference_utr || "",
        p.reconciled ? "YES" : "NO",
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Payment Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Strict Cash &amp; Merchant UPI only (zero COD). Verify pending UPI payments against bank app before finalizing.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={exportCsv}>
            <Download className="h-3.5 w-3.5" />
            Export Reconciliation CSV
          </Button>
          <Button size="sm" variant="outline" onClick={load}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card><CardContent className="p-4"><div className="text-[11px] text-slate-500">Cash Collected</div><div className="text-xl font-bold tabular-nums text-[#0f2042] mt-1">{formatINR(cashSum)}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-[11px] text-slate-500">UPI Verified</div><div className="text-xl font-bold tabular-nums text-blue-700 mt-1">{formatINR(upiSum)}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-[11px] text-slate-500">Pending UPI Verification</div><div className="text-xl font-bold tabular-nums text-amber-700 mt-1">{pendingUpi}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-[11px] text-slate-500">Outstanding Balances</div><div className="text-xl font-bold tabular-nums text-red-700 mt-1">{formatINR(outstanding)}</div></CardContent></Card>
      </div>

      <div className="flex flex-wrap gap-2">
        <Select value={method} onChange={(e) => setMethod(e.target.value)} className="w-44 h-9">
          <option value="">All Methods</option>
          <option value="CASH">Cash</option>
          <option value="UPI">Online UPI</option>
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-52 h-9">
          <option value="">All Statuses</option>
          <option value="PAID">Paid</option>
          <option value="PARTIALLY_PAID">Partially Paid</option>
          <option value="AWAITING_PAYMENT">Awaiting Payment</option>
          <option value="PENDING_VERIFICATION">Pending Verification</option>
          <option value="FAILED">Failed</option>
          <option value="CANCELLED">Cancelled</option>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Payment / Inv</th>
                  <th className="text-left px-3 py-3 font-semibold">Date</th>
                  <th className="text-center px-3 py-3 font-semibold">Method</th>
                  <th className="text-right px-3 py-3 font-semibold">Expected</th>
                  <th className="text-right px-3 py-3 font-semibold">Received</th>
                  <th className="text-left px-3 py-3 font-semibold">UTR Ref</th>
                  <th className="text-center px-3 py-3 font-semibold">Status</th>
                  <th className="text-center px-3 py-3 font-semibold">Bank Recon</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.length === 0 ? (
                  <tr><td colSpan={9} className="px-4 py-10 text-center text-slate-400">No payments yet.</td></tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-semibold text-slate-900">{p.payment_number}</div>
                        <div className="text-[10px] text-slate-500">
                          {p.sale?.invoices?.[0]?.invoice_number || p.sale?.sale_number}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTimeIN(p.created_at)}
                      </td>
                      <td className="px-3 py-2.5 text-center font-semibold">{p.payment_method}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(p.amount_expected)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{formatINR(p.amount_received)}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">{p.upi_reference_utr || "—"}</td>
                      <td className="px-3 py-2.5 text-center"><PaymentStatusBadge status={p.status} /></td>
                      <td className="px-3 py-2.5 text-center">
                        <button type="button" onClick={() => toggleReconciled(p)} className="cursor-pointer">
                          <Badge variant={p.reconciled ? "success" : "default"}>
                            {p.reconciled ? "RECONCILED" : "PENDING"}
                          </Badge>
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="flex justify-end gap-1.5">
                          {["AWAITING_PAYMENT", "PENDING_VERIFICATION"].includes(p.status) && (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => {
                                setVerifyTarget(p);
                                setUtr(p.upi_reference_utr || "");
                              }}
                            >
                              Verify UPI
                            </Button>
                          )}
                          {p.status === "PARTIALLY_PAID" && Number(p.sale?.balance_due ?? 0) > 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setBalanceTarget(p);
                                setCollectAmount(String(p.sale?.balance_due ?? 0));
                                setCollectMethod("CASH");
                                setCollectUtr("");
                              }}
                            >
                              Collect {formatINR(p.sale?.balance_due ?? 0)}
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

      {/* Verify UPI Modal */}
      <Modal
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        title={`Verify UPI Payment — ${verifyTarget?.payment_number}`}
        description="Confirm ONLY after verifying credit inside your official Merchant Bank App."
      >
        <div className="space-y-4">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs flex justify-between">
            <span className="text-slate-600">Expected Amount:</span>
            <span className="font-bold text-slate-900 tabular-nums">{formatINR(verifyTarget?.amount_expected ?? 0)}</span>
          </div>
          <div className="space-y-1">
            <Label>Bank UTR / UPI Transaction Reference *</Label>
            <Input
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="e.g. 436512345678"
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="danger" size="sm" onClick={() => doVerify("FAIL")} disabled={busy}>
              <XCircle className="h-3.5 w-3.5" />
              Mark Failed
            </Button>
            <Button variant="outline" size="sm" onClick={() => doVerify("CANCEL")} disabled={busy}>
              Cancel Sale
            </Button>
            <Button variant="success" size="sm" onClick={() => doVerify("CONFIRM")} disabled={busy}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              Verify &amp; Mark Paid
            </Button>
          </div>
        </div>
      </Modal>

      {/* Collect Partial Balance Modal */}
      <Modal
        open={Boolean(balanceTarget)}
        onClose={() => setBalanceTarget(null)}
        title="Collect Outstanding Balance"
      >
        <form onSubmit={doCollectBalance} className="space-y-4">
          <div className="space-y-1">
            <Label>Payment Method</Label>
            <Select value={collectMethod} onChange={(e) => setCollectMethod(e.target.value as "CASH" | "UPI")}>
              <option value="CASH">Cash</option>
              <option value="UPI">Online UPI</option>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Amount Received (₹)</Label>
            <Input
              type="number"
              min="1"
              step="0.01"
              value={collectAmount}
              onChange={(e) => setCollectAmount(e.target.value)}
              required
            />
          </div>
          {collectMethod === "UPI" && (
            <div className="space-y-1">
              <Label>Verified UPI UTR *</Label>
              <Input value={collectUtr} onChange={(e) => setCollectUtr(e.target.value)} required />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBalanceTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={busy}>Save Settlement</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
