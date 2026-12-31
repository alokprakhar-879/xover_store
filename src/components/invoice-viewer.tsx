"use client";

import React, { useState } from "react";
import { Printer, Download, FileText, Receipt, X } from "lucide-react";
import type { InvoicePayload } from "@/types/database";
import { formatDateIN, formatINR, formatTimeIN } from "@/lib/utils";
import { generateInvoicePdf } from "@/lib/invoice-pdf";
import { Button } from "@/components/ui/button";
import { PaymentStatusBadge } from "@/components/ui/badge";

interface InvoiceViewerProps {
  invoice: InvoicePayload;
  onClose?: () => void;
}

export function InvoiceViewer({ invoice, onClose }: InvoiceViewerProps) {
  const [format, setFormat] = useState<"a4" | "thermal">("thermal");

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3 no-print">
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant={format === "thermal" ? "default" : "outline"}
            onClick={() => setFormat("thermal")}
          >
            <Receipt className="h-3.5 w-3.5" />
            Short Invoice
          </Button>
          <Button
            size="sm"
            variant={format === "a4" ? "default" : "outline"}
            onClick={() => setFormat("a4")}
          >
            <FileText className="h-3.5 w-3.5" />
            A4 Invoice
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="primary" onClick={() => generateInvoicePdf(invoice, format)}>
            <Download className="h-3.5 w-3.5" />
            Download {format === "thermal" ? "Short" : "A4"} PDF
          </Button>
          <Button size="sm" variant="default" onClick={handlePrint}>
            <Printer className="h-3.5 w-3.5" />
            Print Bill
          </Button>
          {onClose && (
            <Button size="sm" variant="ghost" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Printable Surface */}
      {format === "a4" ? (
        <div className="print-a4 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-xs max-w-3xl mx-auto">
          {invoice.is_cancelled && (
            <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-center text-xs font-bold uppercase tracking-widest text-red-700">
              Cancelled Invoice
            </div>
          )}

          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-[#0f2042]">
            <div className="flex items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="XOVER UNIFORM STORE"
                className="h-14 w-auto object-contain shrink-0"
              />
              <div>
                <h2 className="text-xl font-bold text-[#0f2042] tracking-tight">
                  {invoice.business.business_name}
                </h2>
              {invoice.business.business_address && (
                <p className="text-xs text-slate-600 mt-1 max-w-sm">
                  {invoice.business.business_address}
                </p>
              )}
              <div className="text-xs text-slate-600 mt-1 space-x-3">
                {invoice.business.phone && <span>Ph: {invoice.business.phone}</span>}
                {invoice.business.email && <span>{invoice.business.email}</span>}
              </div>
              {invoice.business.gst_enabled && invoice.business.gstin && (
                <div className="text-xs font-semibold text-slate-800 mt-1">
                  GSTIN: {invoice.business.gstin}
                </div>
              )}
              </div>
            </div>

            <div className="sm:text-right">
              <div className="text-xs font-bold uppercase tracking-widest text-blue-700">
                {invoice.invoice_type === "PROVISIONAL" ? "Provisional Receipt" : "Retail Invoice"}
              </div>
              <div className="text-lg font-mono font-bold text-slate-900 mt-0.5">
                {invoice.invoice_number}
              </div>
              <div className="text-xs text-slate-600 mt-1">
                {formatDateIN(invoice.issued_at)} • {formatTimeIN(invoice.issued_at)}
              </div>
              <div className="mt-2 flex sm:justify-end">
                <PaymentStatusBadge status={invoice.payment_status} />
              </div>
            </div>
          </div>

          {/* Bill Meta */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 text-xs">
            <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                School &amp; Student
              </div>
              <div className="font-semibold text-slate-900 text-sm">
                {invoice.customer.school_name}
              </div>
              {invoice.customer.student_name && (
                <div className="text-slate-700 mt-0.5">
                  Student: {invoice.customer.student_name}
                  {invoice.customer.student_class ? ` (${invoice.customer.student_class})` : ""}
                </div>
              )}
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Customer &amp; Payment
              </div>
              <div className="font-semibold text-slate-900">
                {invoice.customer.customer_name || "Walk-in Customer"}
                {invoice.customer.customer_mobile ? ` • ${invoice.customer.customer_mobile}` : ""}
              </div>
              <div className="text-slate-700 mt-0.5">
                Method: <span className="font-semibold">{invoice.payment_method}</span>
                {invoice.upi_reference_utr ? ` • UTR: ${invoice.upi_reference_utr}` : ""}
              </div>
            </div>
          </div>

          {/* Items Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-[#0f2042] text-white">
                <tr>
                  <th className="text-left px-3 py-2.5 font-semibold">Product</th>
                  <th className="text-center px-2 py-2.5 font-semibold">Size</th>
                  <th className="text-left px-2 py-2.5 font-semibold">Colour</th>
                  <th className="text-right px-2 py-2.5 font-semibold">Qty</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Unit Price</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {invoice.items.map((it, idx) => (
                  <tr key={idx} className={idx % 2 === 1 ? "bg-slate-50/70" : "bg-white"}>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{it.product_name}</td>
                    <td className="px-2 py-2.5 text-center font-mono">{it.size_label}</td>
                    <td className="px-2 py-2.5 text-slate-600">{it.color}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{it.quantity}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(it.unit_price)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                      {formatINR(it.line_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="mt-5 flex justify-end">
            <div className="w-full sm:w-72 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="tabular-nums font-medium">{formatINR(invoice.totals.subtotal)}</span>
              </div>
              {invoice.totals.discount_amount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="tabular-nums">- {formatINR(invoice.totals.discount_amount)}</span>
                </div>
              )}
              {invoice.totals.tax_amount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>GST / Tax</span>
                  <span className="tabular-nums">{formatINR(invoice.totals.tax_amount)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-[#0f2042] pt-2 border-t border-slate-300">
                <span>Grand Total</span>
                <span className="tabular-nums">{formatINR(invoice.totals.grand_total)}</span>
              </div>
              <div className="flex justify-between text-slate-700 pt-1">
                <span>Amount Received</span>
                <span className="tabular-nums font-semibold">
                  {formatINR(invoice.totals.amount_paid)}
                </span>
              </div>
              {invoice.totals.change_returned > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Change Returned</span>
                  <span className="tabular-nums font-semibold">
                    {formatINR(invoice.totals.change_returned)}
                  </span>
                </div>
              )}
              {invoice.totals.balance_due > 0 && (
                <div className="flex justify-between text-red-700 font-bold">
                  <span>Balance Due</span>
                  <span className="tabular-nums">{formatINR(invoice.totals.balance_due)}</span>
                </div>
              )}
            </div>
          </div>

          <div className="mt-8 pt-4 border-t border-slate-200 text-center text-xs text-slate-500">
            {invoice.business.footer_text}
          </div>
        </div>
      ) : (
        /* Short Invoice (80mm Thermal Receipt Preview) */
        <div className="print-thermal w-[300px] mx-auto bg-white border border-slate-300 rounded-lg p-4 font-mono text-[11px] text-slate-900 shadow-xs">
          <div className="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="XOVER UNIFORM STORE"
              className="h-10 w-auto mx-auto mb-1 object-contain"
            />
            <div className="font-bold text-sm">{invoice.business.business_name}</div>
            {invoice.business.business_address && (
              <div className="text-[10px] text-slate-600">{invoice.business.business_address}</div>
            )}
            {invoice.business.phone && <div className="text-[10px]">Ph: {invoice.business.phone}</div>}
            {invoice.business.gst_enabled && invoice.business.gstin && (
              <div className="text-[10px]">GSTIN: {invoice.business.gstin}</div>
            )}
          </div>

          <div className="space-y-0.5 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
            <div className="font-bold text-center">
              {invoice.invoice_type === "PROVISIONAL" ? "PROVISIONAL RECEIPT" : "CASH / RETAIL BILL"}
            </div>
            <div>Inv: {invoice.invoice_number}</div>
            <div>
              {formatDateIN(invoice.issued_at)} {formatTimeIN(invoice.issued_at)}
            </div>
            <div>School: {invoice.customer.school_name}</div>
            {invoice.customer.customer_name && <div>Cust: {invoice.customer.customer_name}</div>}
          </div>

          <table className="w-full text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="text-left pb-1">Item</th>
                <th className="text-right pb-1">Q</th>
                <th className="text-right pb-1">Amt</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((it, idx) => (
                <tr key={idx}>
                  <td className="py-1 pr-1">
                    {it.product_name} ({it.size_label})
                  </td>
                  <td className="text-right py-1">{it.quantity}</td>
                  <td className="text-right py-1">{it.line_total}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="space-y-0.5 text-[11px] border-b border-dashed border-slate-400 pb-2 mb-2">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{formatINR(invoice.totals.subtotal)}</span>
            </div>
            {invoice.totals.discount_amount > 0 && (
              <div className="flex justify-between">
                <span>Discount</span>
                <span>-{formatINR(invoice.totals.discount_amount)}</span>
              </div>
            )}
            {invoice.totals.tax_amount > 0 && (
              <div className="flex justify-between">
                <span>Tax/GST</span>
                <span>{formatINR(invoice.totals.tax_amount)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-xs pt-1">
              <span>TOTAL</span>
              <span>{formatINR(invoice.totals.grand_total)}</span>
            </div>
            <div className="flex justify-between">
              <span>Received</span>
              <span>{formatINR(invoice.totals.amount_paid)}</span>
            </div>
            {invoice.totals.change_returned > 0 && (
              <div className="flex justify-between">
                <span>Change</span>
                <span>{formatINR(invoice.totals.change_returned)}</span>
              </div>
            )}
            {invoice.totals.balance_due > 0 && (
              <div className="flex justify-between font-bold">
                <span>Balance</span>
                <span>{formatINR(invoice.totals.balance_due)}</span>
              </div>
            )}
          </div>

          <div className="text-[10px] space-y-0.5 text-center">
            <div>
              {invoice.payment_method} • {invoice.payment_status}
            </div>
            {invoice.upi_reference_utr && <div>UTR: {invoice.upi_reference_utr}</div>}
            <div className="pt-2 italic text-slate-600">{invoice.business.footer_text}</div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Helper to turn a sale API response into a typed InvoicePayload.
 */
export function buildInvoicePayloadFromSale(
  sale: Record<string, unknown>,
  settings?: Record<string, unknown> | null
): InvoicePayload {
  const invoices = (sale.invoices as Array<Record<string, unknown>>) ?? [];
  const inv = invoices[0];
  const payments = (sale.payments as Array<Record<string, unknown>>) ?? [];
  const pay = payments[0];
  const school = (sale.school as Record<string, unknown>) ?? {};
  const shopkeeper = (sale.shopkeeper as Record<string, unknown>) ?? {};
  const items = (sale.items as Array<Record<string, unknown>>) ?? [];
  const bs = (inv?.business_snapshot as Record<string, unknown>) ?? settings ?? {};
  const cs = (inv?.customer_snapshot as Record<string, unknown>) ?? {};

  return {
    invoice_number: (inv?.invoice_number as string) || `PROV-${sale.sale_number as string}`,
    invoice_type: (inv?.invoice_type as "FINAL" | "PROVISIONAL") || "PROVISIONAL",
    issued_at: (inv?.issued_at as string) || (sale.created_at as string),
    is_cancelled: Boolean(inv?.is_cancelled || sale.sale_status === "CANCELLED"),
    sale_number: sale.sale_number as string,
    payment_method: sale.payment_method as "CASH" | "UPI",
    payment_status: sale.payment_status as InvoicePayload["payment_status"],
    upi_reference_utr: (pay?.upi_reference_utr as string) || null,
    business: {
      business_name: (bs.business_name as string) || "XOVER UNIFORM STORE",
      business_address: (bs.business_address as string) || "",
      phone: (bs.phone as string) || "",
      email: (bs.email as string) || "",
      gstin: (bs.gstin as string) || null,
      gst_enabled: Boolean(bs.gst_enabled),
      footer_text: (bs.footer_text as string) || (bs.invoice_footer_text as string) || "Thank You for Shopping with XOVER Uniform Store.",
    },
    customer: {
      school_name: (cs.school_name as string) || (school.name as string) || "",
      school_code: (cs.school_code as string) || (school.code as string) || "",
      customer_name: (cs.customer_name as string) || (sale.customer_name as string) || null,
      customer_mobile: (cs.customer_mobile as string) || (sale.customer_mobile as string) || null,
      student_name: (cs.student_name as string) || (sale.student_name as string) || null,
      student_class: (cs.student_class as string) || (sale.student_class as string) || null,
    },
    items: items.map((i) => ({
      product_name: i.product_name as string,
      size_label: i.size_label as string,
      color: (i.color as string) || "Standard",
      quantity: Number(i.quantity),
      unit_price: Number(i.unit_price),
      tax_rate: Number(i.tax_rate ?? 0),
      tax_amount: Number(i.tax_amount ?? 0),
      line_total: Number(i.line_total),
    })),
    totals: {
      subtotal: Number(sale.subtotal),
      discount_amount: Number(sale.discount_amount ?? 0),
      tax_amount: Number(sale.tax_amount ?? 0),
      grand_total: Number(sale.grand_total),
      amount_paid: Number(sale.amount_paid ?? 0),
      cash_received: Number(pay?.amount_received ?? sale.amount_paid ?? 0),
      balance_due: Number(sale.balance_due ?? 0),
      change_returned: Number(sale.change_returned ?? 0),
    },
    shopkeeper_name: (shopkeeper.full_name as string) || undefined,
  };
}
