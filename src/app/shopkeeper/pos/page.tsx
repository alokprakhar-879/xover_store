"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  Banknote,
  QrCode,
  CheckCircle2,
  Loader2,
  School as SchoolIcon,
  AlertCircle,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge, PaymentStatusBadge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { UpiQrCard } from "@/components/upi-qr-card";
import { InvoiceViewer, buildInvoicePayloadFromSale } from "@/components/invoice-viewer";
import { formatINR, safeIdempotencyKey } from "@/lib/utils";
import { useRealtimeTables, emitDataChanged } from "@/lib/use-realtime";
import type {
  BusinessSettings,
  CartItem,
  InvoicePayload,
  Profile,
  School,
} from "@/types/database";

interface PosCatalogueItem {
  id: string;
  school_id: string;
  product_id: string;
  custom_name: string | null;
  product: {
    id: string;
    name: string;
    category_id: string | null;
    tax_rate: number;
    image_url: string | null;
    category?: { id: string; name: string } | null;
  };
  season?: { id: string; name: string } | null;
  variants: Array<{
    id: string;
    sku: string;
    size_label: string;
    color: string;
    selling_price: number;
    available_quantity: number;
    quantity: number;
  }>;
}

export default function ShopkeeperPosPage() {
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolQuery, setSchoolQuery] = useState("");
  const [selectedSchool, setSelectedSchool] = useState<School | null>(null);
  const [catalogue, setCatalogue] = useState<PosCatalogueItem[]>([]);
  const [seasonFilter, setSeasonFilter] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [loadingCat, setLoadingCat] = useState(false);

  // Cart & Customer
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [customerMobile, setCustomerMobile] = useState("");
  const [studentName, setStudentName] = useState("");
  const [studentClass, setStudentClass] = useState("");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [discountReason, setDiscountReason] = useState("");

  // Payment Checkout (strictly CASH or UPI — ZERO COD!)
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "UPI">("CASH");
  const [cashReceived, setCashReceived] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => safeIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);

  // Pending UPI Verification Step
  const [pendingUpi, setPendingUpi] = useState<{
    sale_id: string;
    sale_number: string;
    grand_total: number;
    upi_id: string;
    upi_payee_name: string;
    payment_status: string;
  } | null>(null);
  const [upiUtr, setUpiUtr] = useState("");
  const [verifying, setVerifying] = useState(false);

  // Final Invoice Modal
  const [invoiceModal, setInvoiceModal] = useState<InvoicePayload | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/schools?active=true").then((r) => r.json()),
      fetch("/api/settings").then((r) => r.json()),
      fetch("/api/auth/me").then((r) => r.json()),
    ]).then(([sData, stData, mData]) => {
      setSchools(sData.schools ?? []);
      setSettings(stData.settings ?? null);
      setMe(mData.user?.profile ?? null);
    });
  }, []);

  const loadCatalogue = useCallback(async (schoolId: string) => {
    setLoadingCat(true);
    try {
      const res = await fetch(`/api/school-catalogue?school_id=${schoolId}`, { cache: "no-store" });
      if (res.ok) {
        setCatalogue((await res.json()).items ?? []);
      }
    } finally {
      setLoadingCat(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSchool) {
      loadCatalogue(selectedSchool.id);
    }
  }, [selectedSchool, loadCatalogue]);

  useRealtimeTables(
    ["schools", "school_products", "school_product_variants", "stock", "business_settings"],
    () => {
      fetch("/api/schools?active=true", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => setSchools(d.schools ?? []));
      fetch("/api/settings", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => setSettings(d.settings ?? null));
      if (selectedSchool) loadCatalogue(selectedSchool.id);
    }
  );

  // Available seasons & categories strictly assigned to the selected school
  const schoolSeasons = useMemo(() => {
    const map = new Map<string, string>();
    catalogue.forEach((it) => {
      if (it.season) map.set(it.season.id, it.season.name);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [catalogue]);

  const schoolCategories = useMemo(() => {
    const map = new Map<string, string>();
    catalogue.forEach((it) => {
      if (it.product.category) map.set(it.product.category.id, it.product.category.name);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [catalogue]);

  const visibleProducts = catalogue.filter((it) => {
    if (seasonFilter !== "ALL" && it.season?.id !== seasonFilter) return false;
    if (categoryFilter !== "ALL" && it.product.category?.id !== categoryFilter) return false;
    return true;
  });

  const filteredSchools = schools.filter(
    (s) =>
      s.name.toLowerCase().includes(schoolQuery.toLowerCase()) ||
      s.code.toLowerCase().includes(schoolQuery.toLowerCase())
  );

  // Add size variant to cart
  const addToCart = (item: PosCatalogueItem, variant: PosCatalogueItem["variants"][number]) => {
    if (variant.available_quantity <= 0) {
      toast.error("This size is out of stock.");
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.variant_id === variant.id);
      if (existing) {
        if (existing.quantity + 1 > variant.available_quantity) {
          toast.error(`Only ${variant.available_quantity} piece(s) available in godown.`);
          return prev;
        }
        return prev.map((c) =>
          c.variant_id === variant.id ? { ...c, quantity: c.quantity + 1, available_stock: variant.available_quantity } : c
        );
      }
      return [
        ...prev,
        {
          variant_id: variant.id,
          school_id: item.school_id,
          product_id: item.product_id,
          product_name: item.custom_name || item.product.name,
          sku: variant.sku,
          size_label: variant.size_label,
          color: variant.color,
          unit_price: Number(variant.selling_price),
          quantity: 1,
          available_stock: variant.available_quantity,
          tax_rate: Number(item.product.tax_rate ?? 0),
        },
      ];
    });
  };

  const updateCartQty = (variantId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.variant_id !== variantId) return c;
          const next = c.quantity + delta;
          if (next > c.available_stock) {
            toast.error(`Only ${c.available_stock} piece(s) available.`);
            return c;
          }
          return { ...c, quantity: next };
        })
        .filter((c) => c.quantity > 0)
    );
  };

  const subtotal = cart.reduce((sum, c) => sum + c.unit_price * c.quantity, 0);
  const canDiscount = Boolean(me?.can_apply_discount || me?.role === "admin");
  const discount = canDiscount ? Math.min(subtotal, Math.max(0, Number(discountAmount || 0))) : 0;
  const taxTotal = settings?.gst_enabled
    ? cart.reduce((sum, c) => {
        const ratio = subtotal > 0 ? 1 - discount / subtotal : 1;
        const rate = c.tax_rate || settings.default_tax_rate || 0;
        return sum + c.unit_price * c.quantity * ratio * (rate / 100);
      }, 0)
    : 0;
  const grandTotal = Math.round((subtotal - discount + taxTotal) * 100) / 100;

  const cashNum = Number(cashReceived || 0);
  const changeToReturn = cashNum > grandTotal ? cashNum - grandTotal : 0;
  const balanceRemaining = cashNum > 0 && cashNum < grandTotal ? grandTotal - cashNum : 0;

  const openCheckout = () => {
    if (!selectedSchool || cart.length === 0) return;
    if (settings?.require_customer_info && (!customerName.trim() || !customerMobile.trim())) {
      toast.error("Customer Name and Mobile Number are required by store settings.");
      return;
    }
    setPaymentMethod("CASH");
    setCashReceived(String(grandTotal));
    setIdempotencyKey(safeIdempotencyKey());
    setCheckoutOpen(true);
  };

  const resetPosAfterSale = () => {
    setCart([]);
    setCustomerName("");
    setCustomerMobile("");
    setStudentName("");
    setStudentClass("");
    setDiscountAmount("0");
    setDiscountReason("");
    setCashReceived("");
    setUpiUtr("");
    setPendingUpi(null);
    setIdempotencyKey(safeIdempotencyKey());
    if (selectedSchool) loadCatalogue(selectedSchool.id);
  };

  const submitSale = async () => {
    if (!selectedSchool || submitting) return;

    if (paymentMethod === "CASH") {
      if (cashNum <= 0) {
        toast.error("Enter cash amount received.");
        return;
      }
      if (cashNum < grandTotal && !settings?.allow_partial_cash) {
        toast.error("Partial cash payment is disabled. Collect full bill amount.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotency_key: idempotencyKey,
          school_id: selectedSchool.id,
          items: cart.map((c) => ({ variant_id: c.variant_id, quantity: c.quantity })),
          payment_method: paymentMethod,
          cash_received: paymentMethod === "CASH" ? cashNum : 0,
          discount_amount: discount,
          discount_reason: discountReason || null,
          customer_name: customerName || null,
          customer_mobile: customerMobile || null,
          student_name: studentName || null,
          student_class: studentClass || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not create sale.");
        return;
      }

      if (paymentMethod === "CASH") {
        emitDataChanged(["stock", "sales", "payments"]);
        toast.success(`Invoice ${data.sale.invoice_number} created! Stock updated.`);
        setCheckoutOpen(false);
        const invRes = await fetch(`/api/sales/${data.sale.sale_id}`, { cache: "no-store" });
        if (invRes.ok) {
          const invData = await invRes.json();
          setInvoiceModal(buildInvoicePayloadFromSale(invData.sale, invData.settings));
        } else {
          const errData = await invRes.json().catch(() => ({}));
          toast.error(errData.error || "Bill saved, but invoice preview failed to load. Open Sales History to print.");
        }
        resetPosAfterSale();
      } else {
        // UPI: stock is reserved; MUST wait for verified bank payment
        setPendingUpi({
          sale_id: data.sale.sale_id,
          sale_number: data.sale.sale_number,
          grand_total: Number(data.sale.grand_total),
          upi_id: data.sale.upi_id || settings?.merchant_upi_id || "",
          upi_payee_name: data.sale.upi_payee_name || settings?.upi_payee_name || "XOVER UNIFORM STORE",
          payment_status: data.sale.payment_status,
        });
        toast.info("Stock reserved. Waiting for UPI payment verification.");
        if (selectedSchool) loadCatalogue(selectedSchool.id);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyUpi = async (action: "CONFIRM" | "CANCEL" | "FAIL") => {
    if (!pendingUpi) return;
    if (action === "CONFIRM" && !upiUtr.trim()) {
      toast.error("Enter the verified UPI Transaction Reference / UTR from your Merchant Bank App.");
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "VERIFY_UPI",
          sale_id: pendingUpi.sale_id,
          action,
          upi_utr: upiUtr.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Verification failed");
        return;
      }

      if (action === "CONFIRM") {
        emitDataChanged(["stock", "sales", "payments"]);
        toast.success(`Payment verified! Invoice ${data.result.invoice_number} generated.`);
        setCheckoutOpen(false);
        const invRes = await fetch(`/api/sales/${pendingUpi.sale_id}`, { cache: "no-store" });
        if (invRes.ok) {
          const invData = await invRes.json();
          setInvoiceModal(buildInvoicePayloadFromSale(invData.sale, invData.settings));
        } else {
          const errData = await invRes.json().catch(() => ({}));
          toast.error(errData.error || "Payment verified! Open Sales History to print your PDF bill.");
        }
        resetPosAfterSale();
      } else {
        toast.info("Sale cancelled and reserved stock released.");
        setPendingUpi(null);
        setCheckoutOpen(false);
        setUpiUtr("");
        if (selectedSchool) loadCatalogue(selectedSchool.id);
      }
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0f2042]">
            New Sale — Point of Sale
          </h1>
          <p className="text-xs text-slate-500">
            Select school → season → category → size. Live stock deducts automatically after confirmed payment.
          </p>
        </div>
        {selectedSchool && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (cart.length > 0 && !confirm("Clear current cart and switch school?")) return;
              setSelectedSchool(null);
              setCart([]);
              setSeasonFilter("ALL");
              setCategoryFilter("ALL");
            }}
          >
            <SchoolIcon className="h-3.5 w-3.5" />
            Change School
          </Button>
        )}
      </div>

      {/* STEP 1: Select School */}
      {!selectedSchool ? (
        <Card>
          <CardHeader>
            <CardTitle>Step 1: Search &amp; Select Active School</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="relative max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Type school name or code..."
                value={schoolQuery}
                onChange={(e) => setSchoolQuery(e.target.value)}
                className="pl-9 h-11"
                autoFocus
              />
            </div>

            {filteredSchools.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-500">
                No active schools found. Ask Admin to add schools and assign uniforms.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredSchools.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSchool(s)}
                    className="text-left rounded-xl border border-slate-200 bg-white hover:border-blue-600 hover:bg-blue-50/40 p-4 transition-all cursor-pointer"
                  >
                    <div className="font-mono text-[11px] font-bold text-blue-700">{s.code}</div>
                    <div className="font-bold text-slate-900 mt-0.5">{s.name}</div>
                    {s.address && <div className="text-[11px] text-slate-500 mt-1 truncate">{s.address}</div>}
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        /* Main Split POS Layout */
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
          {/* Left: Catalogue Browser (2 cols) */}
          <div className="xl:col-span-2 space-y-4">
            {/* School & Filter Bar */}
            <Card>
              <CardContent className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Badge variant="navy">{selectedSchool.code}</Badge>
                    <span className="ml-2 font-bold text-slate-900">{selectedSchool.name}</span>
                  </div>
                  <span className="text-xs text-slate-500">{visibleProducts.length} product(s)</span>
                </div>

                {/* Season Filter Chips */}
                {schoolSeasons.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSeasonFilter("ALL")}
                      className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                        seasonFilter === "ALL"
                          ? "bg-[#0f2042] text-white border-[#0f2042]"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      All Seasons
                    </button>
                    {schoolSeasons.map((se) => (
                      <button
                        key={se.id}
                        type="button"
                        onClick={() => setSeasonFilter(se.id)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                          seasonFilter === se.id
                            ? "bg-blue-700 text-white border-blue-700"
                            : "bg-white text-slate-700 border-slate-300"
                        }`}
                      >
                        {se.name}
                      </button>
                    ))}
                  </div>
                )}

                {/* Category Filter Chips */}
                {schoolCategories.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCategoryFilter("ALL")}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        categoryFilter === "ALL" ? "bg-blue-100 text-blue-800" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      All Categories
                    </button>
                    {schoolCategories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryFilter(cat.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                          categoryFilter === cat.id ? "bg-blue-100 text-blue-800" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {cat.name}
                      </button>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Product & Size Selector Grid */}
            {loadingCat ? (
              <div className="py-12 text-center text-xs text-slate-400">Loading school uniform catalogue...</div>
            ) : visibleProducts.length === 0 ? (
              <Card>
                <CardContent className="p-10 text-center text-xs text-slate-400">
                  No uniforms assigned to this school under the selected filter.
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {visibleProducts.map((item) => (
                  <Card key={item.id}>
                    <CardContent className="p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                        <div>
                          <div className="font-bold text-slate-900">
                            {item.custom_name || item.product.name}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {item.season?.name || "General"} • {item.product.category?.name || "Uniform"}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                        {item.variants.map((v) => {
                          const out = v.available_quantity <= 0;
                          const inCartQty = cart.find((c) => c.variant_id === v.id)?.quantity ?? 0;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              disabled={out}
                              onClick={() => addToCart(item, v)}
                              className={`rounded-xl border p-2.5 text-left transition-all ${
                                out
                                  ? "bg-slate-50 border-slate-200 opacity-55 cursor-not-allowed"
                                  : inCartQty > 0
                                  ? "bg-blue-50 border-blue-600 ring-1 ring-blue-600/30 cursor-pointer"
                                  : "bg-white border-slate-200 hover:border-blue-500 cursor-pointer"
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono text-sm font-bold text-[#0f2042]">
                                  Size {v.size_label}
                                </span>
                                {inCartQty > 0 && (
                                  <span className="h-5 min-w-5 px-1 rounded-full bg-blue-700 text-white text-[10px] font-bold flex items-center justify-center">
                                    {inCartQty}
                                  </span>
                                )}
                              </div>
                              <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                                {formatINR(v.selling_price)}
                              </div>
                              <div className="flex items-center justify-between text-[10px] mt-1">
                                <span className="text-slate-500 truncate">{v.color}</span>
                                <span className={`font-semibold tabular-nums ${out ? "text-red-600" : "text-emerald-700"}`}>
                                  {out ? "Out" : `${v.available_quantity} left`}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Right: Sticky Cart & Customer Info */}
          <Card className="xl:sticky xl:top-20">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-blue-700" />
                  Billing Cart
                </span>
                <Badge variant="navy">{cart.reduce((s, c) => s + c.quantity, 0)} pcs</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {cart.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Tap any available size to add items to the bill.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
                  {cart.map((c) => (
                    <div key={c.variant_id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">{c.product_name}</div>
                        <div className="text-[11px] text-slate-500">
                          Size <span className="font-mono font-bold">{c.size_label}</span> • {formatINR(c.unit_price)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.variant_id, -1)}
                          className="h-7 w-7 rounded-md border border-slate-300 flex items-center justify-center hover:bg-slate-100 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center text-xs font-bold tabular-nums">{c.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.variant_id, 1)}
                          className="h-7 w-7 rounded-md border border-slate-300 flex items-center justify-center hover:bg-slate-100 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((x) => x.variant_id !== c.variant_id))}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Optional Customer Info */}
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Customer / Student {settings?.require_customer_info ? "(Required)" : "(Optional)"}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="Customer Name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="h-9 text-xs"
                  />
                  <Input
                    placeholder="Mobile No."
                    value={customerMobile}
                    onChange={(e) => setCustomerMobile(e.target.value)}
                    className="h-9 text-xs"
                  />
                  <Input
                    placeholder="Student Name"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    className="h-9 text-xs"
                  />
                  <Input
                    placeholder="Class / Sec"
                    value={studentClass}
                    onChange={(e) => setStudentClass(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              {/* Discount (only if authorized) */}
              {canDiscount && cart.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-[10px]">Discount (₹)</Label>
                    <Input
                      type="number"
                      min="0"
                      max={subtotal}
                      value={discountAmount}
                      onChange={(e) => setDiscountAmount(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px]">Reason</Label>
                    <Input
                      value={discountReason}
                      onChange={(e) => setDiscountReason(e.target.value)}
                      placeholder="Optional"
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              )}

              {/* Totals */}
              <div className="pt-3 border-t border-slate-200 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="tabular-nums font-semibold">{formatINR(subtotal)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="tabular-nums">- {formatINR(discount)}</span>
                  </div>
                )}
                {taxTotal > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>GST / Tax</span>
                    <span className="tabular-nums">{formatINR(taxTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between text-lg font-bold text-[#0f2042] pt-2 border-t border-slate-200">
                  <span>Grand Total</span>
                  <span className="tabular-nums">{formatINR(grandTotal)}</span>
                </div>
              </div>

              <Button
                variant="primary"
                size="lg"
                className="w-full"
                disabled={cart.length === 0}
                onClick={openCheckout}
              >
                Proceed to Payment • {formatINR(grandTotal)}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Payment Modal — STRICTLY CASH or ONLINE UPI ONLY */}
      <Modal
        open={checkoutOpen}
        onClose={() => {
          if (pendingUpi) {
            toast.info("Pending UPI sale stays reserved until verified or cancelled in Payments.");
          }
          setCheckoutOpen(false);
        }}
        title={pendingUpi ? `Verify UPI Payment — ${pendingUpi.sale_number}` : "Confirm Sale & Payment"}
        description={
          pendingUpi
            ? "Scan alone does NOT mark Paid. Verify credit in Merchant Bank App & enter UTR."
            : "Only Cash and Online UPI payments are accepted."
        }
        maxWidthClass="max-w-lg"
      >
        {!pendingUpi ? (
          <div className="space-y-5">
            <div className="rounded-xl bg-[#0f2042] text-white p-4 flex items-center justify-between">
              <div className="text-xs text-blue-200">Total Bill Amount</div>
              <div className="text-2xl font-bold tabular-nums">{formatINR(grandTotal)}</div>
            </div>

            {/* Two Payment Methods Only */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPaymentMethod("CASH")}
                className={`rounded-xl border-2 p-4 flex flex-col items-center gap-2 transition-colors cursor-pointer ${
                  paymentMethod === "CASH"
                    ? "border-[#0f2042] bg-slate-50 text-[#0f2042]"
                    : "border-slate-200 text-slate-600 hover:border-slate-300"
                }`}
              >
                <Banknote className="h-6 w-6" />
                <span className="font-bold text-sm">CASH</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod("UPI")}
                className={`rounded-xl border-2 p-4 flex flex-col items-center gap-2 transition-colors cursor-pointer ${
                  paymentMethod === "UPI"
                    ? "border-blue-700 bg-blue-50 text-blue-800"
                    : "border-slate-200 text-slate-600 hover:border-slate-300"
                }`}
              >
                <QrCode className="h-6 w-6" />
                <span className="font-bold text-sm">ONLINE UPI</span>
              </button>
            </div>

            {paymentMethod === "CASH" ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <Label>Cash Received (₹) *</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    className="h-12 text-lg font-bold tabular-nums"
                  />
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Change to Return</span>
                    <span className="font-bold text-emerald-700 tabular-nums">{formatINR(changeToReturn)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Remaining Balance</span>
                    <span className={`font-bold tabular-nums ${balanceRemaining > 0 ? "text-red-700" : "text-slate-900"}`}>
                      {formatINR(balanceRemaining)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center pt-1.5 border-t border-slate-200">
                    <span className="text-slate-600">Payment Status</span>
                    <PaymentStatusBadge
                      status={balanceRemaining > 0 ? "PARTIALLY_PAID" : cashNum >= grandTotal ? "PAID" : "AWAITING_PAYMENT"}
                    />
                  </div>
                </div>
                {balanceRemaining > 0 && !settings?.allow_partial_cash && (
                  <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    Partial cash payments are disabled by Admin.
                  </div>
                )}
                <Button
                  variant="success"
                  size="lg"
                  className="w-full"
                  disabled={submitting || cashNum <= 0 || (balanceRemaining > 0 && !settings?.allow_partial_cash)}
                  onClick={submitSale}
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Finalize Cash Sale &amp; Generate Bill
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <UpiQrCard
                  upiId={settings?.merchant_upi_id || ""}
                  payeeName={settings?.upi_payee_name || "XOVER UNIFORM STORE"}
                  amount={grandTotal}
                  txnRef={`DRAFT-${idempotencyKey.slice(0, 8).toUpperCase()}`}
                  merchantQrImageUrl={settings?.merchant_qr_image_url}
                  qrMode={settings?.qr_mode}
                  verificationMode={settings?.verification_mode}
                />
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  disabled={submitting || !settings?.merchant_upi_id}
                  onClick={submitSale}
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Reserve Stock &amp; Proceed to Verification
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-amber-900">
              <span className="font-semibold">Status: Awaiting Payment Verification</span>
              <span>Stock reserved</span>
            </div>

            <UpiQrCard
              upiId={pendingUpi.upi_id}
              payeeName={pendingUpi.upi_payee_name}
              amount={pendingUpi.grand_total}
              txnRef={pendingUpi.sale_number}
              merchantQrImageUrl={settings?.merchant_qr_image_url}
              qrMode={settings?.qr_mode}
              verificationMode={settings?.verification_mode}
            />

            <div className="space-y-1.5">
              <Label>Verified UPI Transaction Reference / UTR *</Label>
              <Input
                placeholder="Check Merchant Bank App & enter 12-digit UTR"
                value={upiUtr}
                onChange={(e) => setUpiUtr(e.target.value)}
                className="h-11 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button variant="danger" disabled={verifying} onClick={() => handleVerifyUpi("CANCEL")}>
                <XCircle className="h-4 w-4" />
                Cancel &amp; Release
              </Button>
              <Button variant="success" disabled={verifying} onClick={() => handleVerifyUpi("CONFIRM")}>
                {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Verify &amp; Mark Paid
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Final Invoice Modal */}
      <Modal
        open={Boolean(invoiceModal)}
        onClose={() => setInvoiceModal(null)}
        title="Invoice Ready — Print or Download PDF"
        maxWidthClass="max-w-4xl"
      >
        {invoiceModal && <InvoiceViewer invoice={invoiceModal} onClose={() => setInvoiceModal(null)} />}
      </Modal>
    </div>
  );
}
