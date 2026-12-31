"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle, RefreshCw, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { PaymentStatusBadge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { formatDateTimeIN, formatINR } from "@/lib/utils";
import { useRealtimeTables } from "@/lib/use-realtime";

interface PayRow {
  id: string;
  payment_number: string;
  sale_id: string;
  payment_method: "CASH" | "UPI";
  amount_expected: number;
  amount_received: number;
  balance_remaining: number;
  status: string;
  upi_reference_utr: string | null;
  created_at: string;
  sale?: {
    sale_number: string;
    balance_due: number;
    invoices?: Array<{ invoice_number: string }>;
  };
}

export default function ShopkeeperPaymentsPage() {
  const [payments, setPayments] = useState<PayRow[]>([]);
  const [target, setTarget] = useState<PayRow | null>(null);
  const [utr, setUtr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/payments", { cache: "no-store" });
    if (res.ok) setPayments((await res.json()).payments ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(["payments", "sales"], load);

  const verify = async (action: "CONFIRM" | "CANCEL") => {
    if (!target) return;
    if (action === "CONFIRM" && !utr.trim()) {
      toast.error("Enter the verified UPI UTR reference number first.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "VERIFY_UPI",
          sale_id: target.sale_id,
          action,
          upi_utr: utr.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Verification failed");
        return;
      }
      toast.success(action === "CONFIRM" ? "UPI payment verified & invoice generated!" : "Sale cancelled & stock released.");
      setTarget(null);
      setUtr("");
      load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">My Payment History</h1>
          <p className="text-xs text-slate-500 mt-0.5">Verify pending UPI payments or review your cash &amp; UPI collections.</p>
        </div>
        <Button size="sm" variant="outline" onClick={load}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Payment / Bill</th>
                  <th className="text-left px-3 py-3 font-semibold">Date</th>
                  <th className="text-center px-3 py-3 font-semibold">Method</th>
                  <th className="text-right px-3 py-3 font-semibold">Expected</th>
                  <th className="text-right px-3 py-3 font-semibold">Received</th>
                  <th className="text-left px-3 py-3 font-semibold">UTR</th>
                  <th className="text-center px-3 py-3 font-semibold">Status</th>
                  <th className="text-right px-4 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-400">No payments yet.</td></tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono font-semibold">
                        {p.payment_number}
                        <div className="text-[10px] text-slate-500 font-normal">
                          {p.sale?.invoices?.[0]?.invoice_number || p.sale?.sale_number}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 tabular-nums whitespace-nowrap">{formatDateTimeIN(p.created_at)}</td>
                      <td className="px-3 py-2.5 text-center font-semibold">{p.payment_method}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(p.amount_expected)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{formatINR(p.amount_received)}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">{p.upi_reference_utr || "—"}</td>
                      <td className="px-3 py-2.5 text-center"><PaymentStatusBadge status={p.status} /></td>
                      <td className="px-4 py-2.5 text-right">
                        {["AWAITING_PAYMENT", "PENDING_VERIFICATION"].includes(p.status) && (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => {
                              setTarget(p);
                              setUtr(p.upi_reference_utr || "");
                            }}
                          >
                            Verify UPI
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Modal open={Boolean(target)} onClose={() => setTarget(null)} title={`Verify UPI — ${target?.payment_number}`}>
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Confirm credit of <strong>{formatINR(target?.amount_expected ?? 0)}</strong> in your Merchant Bank App before entering the UTR.
          </p>
          <div className="space-y-1">
            <Label>Verified UTR Reference *</Label>
            <Input value={utr} onChange={(e) => setUtr(e.target.value)} placeholder="12-digit UTR number" className="font-mono" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="danger" size="sm" onClick={() => verify("CANCEL")} disabled={busy}>
              <XCircle className="h-3.5 w-3.5" />
              Cancel
            </Button>
            <Button variant="success" size="sm" onClick={() => verify("CONFIRM")} disabled={busy}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              Confirm Paid
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
