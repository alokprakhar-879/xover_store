"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Check, AlertTriangle, ShieldCheck } from "lucide-react";
import { buildUpiUri, formatINR } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface UpiQrCardProps {
  upiId: string;
  payeeName: string;
  amount: number;
  txnRef: string;
  merchantQrImageUrl?: string | null;
  verificationMode?: "MANUAL" | "BANK_API";
}

export function UpiQrCard({
  upiId,
  payeeName,
  amount,
  txnRef,
  merchantQrImageUrl,
  verificationMode = "MANUAL",
}: UpiQrCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const uri = upiId
    ? buildUpiUri({ upiId, payeeName, amount, txnRef })
    : "";

  useEffect(() => {
    if (!uri) return;
    QRCode.toDataURL(uri, { width: 240, margin: 2, color: { dark: "#0f2042", light: "#ffffff" } })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [uri]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  if (!upiId) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">Merchant UPI ID not configured</p>
          <p className="mt-0.5">
            Ask Admin to configure the business UPI ID &amp; Payee Name in Business Settings → Payment Settings.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col items-center text-center space-y-3">
      <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 text-blue-800 px-3 py-1 text-[11px] font-semibold">
        <ShieldCheck className="h-3.5 w-3.5" />
        {verificationMode === "BANK_API" ? "Bank API Verification Mode" : "Manual Bank App Verification"}
      </div>

      <div className="text-xs text-slate-500">
        Scan using any UPI app (GPay, PhonePe, Paytm, BHIM)
      </div>

      <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
        {qrDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qrDataUrl} alt="Merchant UPI QR Code" className="w-48 h-48 object-contain" />
        ) : merchantQrImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={merchantQrImageUrl} alt="Merchant QR Code" className="w-48 h-48 object-contain" />
        ) : (
          <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-400">
            Generating QR...
          </div>
        )}
      </div>

      <div>
        <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
          Amount Payable
        </div>
        <div className="text-2xl font-bold text-[#0f2042] tabular-nums">{formatINR(amount)}</div>
        <div className="text-[11px] text-slate-500 mt-0.5">Ref: {txnRef}</div>
      </div>

      <div className="w-full max-w-xs flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
        <div className="text-left min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
            {payeeName}
          </div>
          <div className="text-xs font-mono font-semibold text-slate-900 truncate">{upiId}</div>
        </div>
        <Button size="sm" variant="outline" onClick={handleCopy} className="shrink-0">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}
