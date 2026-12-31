"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Printer, RefreshCw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PaymentStatusBadge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { InvoiceViewer, buildInvoicePayloadFromSale } from "@/components/invoice-viewer";
import { formatDateTimeIN, formatINR } from "@/lib/utils";
import type { InvoicePayload } from "@/types/database";
import { useRealtimeTables } from "@/lib/use-realtime";

interface SaleRow {
  id: string;
  sale_number: string;
  grand_total: number;
  balance_due: number;
  payment_method: string;
  payment_status: string;
  created_at: string;
  school?: { name?: string };
  invoices?: Array<{ invoice_number: string }>;
}

export default function ShopkeeperSalesPage() {
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [invoiceModal, setInvoiceModal] = useState<InvoicePayload | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/sales", { cache: "no-store" });
    if (res.ok) setSales((await res.json()).sales ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeTables(["sales", "payments"], load);

  const openBill = async (id: string) => {
    const res = await fetch(`/api/sales/${id}`);
    if (res.ok) {
      const data = await res.json();
      setInvoiceModal(buildInvoicePayloadFromSale(data.sale, data.settings));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">My Sales History</h1>
          <p className="text-xs text-slate-500 mt-0.5">View and reprint your previous customer bills (A4 or 80mm thermal).</p>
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
                  <th className="text-left px-4 py-3 font-semibold">Invoice</th>
                  <th className="text-left px-3 py-3 font-semibold">Date &amp; Time</th>
                  <th className="text-left px-3 py-3 font-semibold">School</th>
                  <th className="text-right px-3 py-3 font-semibold">Total</th>
                  <th className="text-center px-3 py-3 font-semibold">Method</th>
                  <th className="text-center px-3 py-3 font-semibold">Status</th>
                  <th className="text-right px-4 py-3 font-semibold">Print</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-400">No sales recorded yet.</td></tr>
                ) : (
                  sales.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                        {s.invoices?.[0]?.invoice_number || s.sale_number}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTimeIN(s.created_at)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{s.school?.name}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{formatINR(s.grand_total)}</td>
                      <td className="px-3 py-2.5 text-center font-medium">{s.payment_method}</td>
                      <td className="px-3 py-2.5 text-center"><PaymentStatusBadge status={s.payment_status} /></td>
                      <td className="px-4 py-2.5 text-right">
                        <Button size="sm" variant="outline" onClick={() => openBill(s.id)}>
                          <Printer className="h-3.5 w-3.5" />
                          Bill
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

      <Modal open={Boolean(invoiceModal)} onClose={() => setInvoiceModal(null)} title="Customer Invoice" maxWidthClass="max-w-4xl">
        {invoiceModal && <InvoiceViewer invoice={invoiceModal} onClose={() => setInvoiceModal(null)} />}
      </Modal>
    </div>
  );
}
