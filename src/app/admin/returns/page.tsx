"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle, Plus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { useRealtimeTables } from "@/lib/use-realtime";
import { formatDateTimeIN, formatINR } from "@/lib/utils";

interface ReturnRow {
  id: string;
  return_number: string;
  return_type: "RETURN" | "EXCHANGE";
  status: string;
  refund_amount: number;
  extra_payable: number;
  reason: string;
  created_at: string;
  sale?: { sale_number: string; school?: { name: string }; invoices?: Array<{ invoice_number: string }> };
  requester?: { full_name: string };
  approver?: { full_name: string };
  items?: Array<{
    returned_quantity: number;
    condition: string;
    exchange_quantity: number;
    returned_variant?: { size_label: string; product?: { name: string } };
    exchange_variant?: { size_label: string; product?: { name: string } };
  }>;
}

export default function AdminReturnsPage() {
  const [returns, setReturns] = useState<ReturnRow[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [sales, setSales] = useState<Array<{ id: string; sale_number: string; school_id: string; invoices?: Array<{ invoice_number: string }> }>>([]);
  const [saleDetail, setSaleDetail] = useState<{
    items: Array<{ id: string; school_product_variant_id: string; product_name: string; size_label: string; quantity: number; unit_price: number }>;
  } | null>(null);
  const [variants, setVariants] = useState<Array<{ id: string; size_label: string; selling_price: number; product?: { name: string }; available_quantity: number }>>([]);
  const [form, setForm] = useState({
    sale_id: "",
    return_type: "EXCHANGE" as "RETURN" | "EXCHANGE",
    sale_item_id: "",
    returned_qty: "1",
    condition: "SELLABLE" as "SELLABLE" | "DAMAGED",
    exchange_variant_id: "",
    exchange_qty: "1",
    reason: "",
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/returns", { cache: "no-store" });
    if (res.ok) setReturns((await res.json()).returns ?? []);
  }, []);

  useEffect(() => {
    load();
    fetch("/api/sales").then(async (r) => {
      if (r.ok) {
        const list = ((await r.json()).sales ?? []).filter((s: { sale_status: string }) => s.sale_status === "COMPLETED");
        setSales(list);
      }
    });
  }, [load]);

  useRealtimeTables(["returns", "return_items", "sales", "stock"], load);

  const onSelectSale = async (saleId: string) => {
    setForm((f) => ({ ...f, sale_id: saleId, sale_item_id: "", exchange_variant_id: "" }));
    setSaleDetail(null);
    setVariants([]);
    if (!saleId) return;
    const res = await fetch(`/api/sales/${saleId}`);
    if (res.ok) {
      const data = await res.json();
      setSaleDetail(data.sale);
      const invRes = await fetch(`/api/inventory?school_id=${data.sale.school_id}`);
      if (invRes.ok) setVariants((await invRes.json()).items ?? []);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const sItem = saleDetail?.items.find((i) => i.id === form.sale_item_id);
    if (!sItem) return;
    const exVar = variants.find((v) => v.id === form.exchange_variant_id);

    setBusy(true);
    try {
      const res = await fetch("/api/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sale_id: form.sale_id,
          return_type: form.return_type,
          reason: form.reason,
          items: [
            {
              sale_item_id: sItem.id,
              returned_variant_id: sItem.school_product_variant_id,
              returned_quantity: Number(form.returned_qty),
              returned_unit_price: Number(sItem.unit_price),
              condition: form.condition,
              exchange_variant_id: form.return_type === "EXCHANGE" ? form.exchange_variant_id || null : null,
              exchange_quantity: form.return_type === "EXCHANGE" ? Number(form.exchange_qty) : 0,
              exchange_unit_price: form.return_type === "EXCHANGE" ? Number(exVar?.selling_price ?? 0) : 0,
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create return");
        return;
      }
      toast.success(`Return/Exchange ${data.return.return_number} submitted`);
      setCreateOpen(false);
      load();
    } finally {
      setBusy(false);
    }
  };

  const decide = async (id: string, decision: "APPROVE" | "REJECT") => {
    const res = await fetch("/api/returns", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ return_id: id, decision }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Action failed");
      return;
    }
    toast.success(decision === "APPROVE" ? "Approved & stock updated atomically!" : "Request rejected");
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">Returns &amp; Exchanges</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Sellable returns restock only after approval. Damaged returns are quarantined in unsellable damaged stock.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New Return / Exchange
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Ref / Invoice</th>
                  <th className="text-center px-3 py-3 font-semibold">Type</th>
                  <th className="text-left px-3 py-3 font-semibold">Details</th>
                  <th className="text-right px-3 py-3 font-semibold">Difference</th>
                  <th className="text-left px-3 py-3 font-semibold">Reason</th>
                  <th className="text-center px-3 py-3 font-semibold">Status</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {returns.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-400">No returns or exchanges logged yet.</td></tr>
                ) : (
                  returns.map((r) => {
                    const it = r.items?.[0];
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5">
                          <div className="font-mono font-semibold text-slate-900">{r.return_number}</div>
                          <div className="text-[10px] text-slate-500">
                            {r.sale?.invoices?.[0]?.invoice_number || r.sale?.sale_number} • {formatDateTimeIN(r.created_at)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <Badge variant={r.return_type === "EXCHANGE" ? "blue" : "warning"}>{r.return_type}</Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          {it && (
                            <div>
                              <span className="font-medium">
                                Return: {it.returned_variant?.product?.name} ({it.returned_variant?.size_label}) × {it.returned_quantity}
                              </span>
                              <Badge variant={it.condition === "DAMAGED" ? "danger" : "success"} className="ml-1.5">
                                {it.condition}
                              </Badge>
                              {r.return_type === "EXCHANGE" && it.exchange_variant && (
                                <div className="text-blue-700 mt-0.5">
                                  → Exchange: {it.exchange_variant.product?.name} ({it.exchange_variant.size_label}) × {it.exchange_quantity}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {Number(r.extra_payable) > 0 && <span className="text-blue-700 font-semibold">Pay +{formatINR(r.extra_payable)}</span>}
                          {Number(r.refund_amount) > 0 && <span className="text-red-700 font-semibold">Refund {formatINR(r.refund_amount)}</span>}
                          {Number(r.extra_payable) === 0 && Number(r.refund_amount) === 0 && "Even"}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 max-w-[180px] truncate">{r.reason}</td>
                        <td className="px-3 py-2.5 text-center">
                          <Badge variant={r.status === "COMPLETED" ? "success" : r.status === "REJECTED" ? "danger" : "warning"}>
                            {r.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {r.status === "PENDING" ? (
                            <div className="flex justify-end gap-1.5">
                              <Button size="sm" variant="success" onClick={() => decide(r.id, "APPROVE")}>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Approve
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => decide(r.id, "REJECT")}>
                                <XCircle className="h-3.5 w-3.5 text-red-600" />
                              </Button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">{r.approver?.full_name || "Processed"}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Return / Exchange Request">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Original Invoice *</Label>
              <Select value={form.sale_id} onChange={(e) => onSelectSale(e.target.value)} required>
                <option value="">Select completed sale...</option>
                {sales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.invoices?.[0]?.invoice_number || s.sale_number}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Request Type</Label>
              <Select
                value={form.return_type}
                onChange={(e) => setForm({ ...form, return_type: e.target.value as "RETURN" | "EXCHANGE" })}
              >
                <option value="EXCHANGE">Size / Product Exchange</option>
                <option value="RETURN">Return for Refund</option>
              </Select>
            </div>
          </div>

          {saleDetail && (
            <>
              <div className="space-y-1">
                <Label>Returned Item *</Label>
                <Select value={form.sale_item_id} onChange={(e) => setForm({ ...form, sale_item_id: e.target.value })} required>
                  <option value="">Select item from bill...</option>
                  {saleDetail.items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.product_name} — Size {it.size_label} (Sold {it.quantity} @ {formatINR(it.unit_price)})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Returned Qty</Label>
                  <Input type="number" min="1" value={form.returned_qty} onChange={(e) => setForm({ ...form, returned_qty: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>Item Condition</Label>
                  <Select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value as "SELLABLE" | "DAMAGED" })}>
                    <option value="SELLABLE">Sellable (Restock after approval)</option>
                    <option value="DAMAGED">Damaged (Do NOT restock)</option>
                  </Select>
                </div>
              </div>
            </>
          )}

          {form.return_type === "EXCHANGE" && variants.length > 0 && (
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1">
                <Label>Replacement Item &amp; Size *</Label>
                <Select value={form.exchange_variant_id} onChange={(e) => setForm({ ...form, exchange_variant_id: e.target.value })} required>
                  <option value="">Select replacement...</option>
                  {variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.product?.name} Size {v.size_label} — {formatINR(v.selling_price)} (Avail: {v.available_quantity})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Qty</Label>
                <Input type="number" min="1" value={form.exchange_qty} onChange={(e) => setForm({ ...form, exchange_qty: e.target.value })} />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <Label>Reason *</Label>
            <Textarea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required placeholder="e.g. Size 30 too tight, exchanging for Size 32" />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
