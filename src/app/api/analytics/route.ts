import { NextResponse } from "next/server";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { getMonthISTStart, getTodayISTRange } from "@/lib/utils";
import { fetchProfilesMap } from "@/lib/profiles-map";

export async function GET(request: Request) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  const db = dbClientForUser();
  await db.rpc("rpc_release_expired_reservations");

  const { startIso: todayStart, endIso: todayEnd } = getTodayISTRange();
  const todayStartMs = new Date(todayStart).getTime();
  const todayEndMs = new Date(todayEnd).getTime();
  const monthStartMs = new Date(getMonthISTStart()).getTime();

  let salesQuery = db
    .from("sales")
    .select(
      `
      id, sale_number, school_id, shopkeeper_id, grand_total, amount_paid, balance_due,
      payment_method, payment_status, sale_status, created_at,
      school:schools(name),
      items:sale_items(product_name, size_label, quantity, line_total, school_product_variant_id),
      invoices(invoice_number)
    `
    )
    .order("created_at", { ascending: false });

  if (user.role === "shopkeeper") salesQuery = salesQuery.eq("shopkeeper_id", user.id);
  if (from) salesQuery = salesQuery.gte("created_at", `${from}T00:00:00+05:30`);
  if (to) salesQuery = salesQuery.lte("created_at", `${to}T23:59:59.999+05:30`);

  const [
    { data: sales, error: salesErr },
    { count: schoolCount },
    { count: productCount },
    { data: variantStock },
    { count: activeShopkeeperCount },
    { data: recentAudits },
  ] = await Promise.all([
    salesQuery,
    db.from("schools").select("id", { count: "exact", head: true }).eq("is_active", true),
    db.from("products").select("id", { count: "exact", head: true }).eq("is_active", true),
    db.from("school_product_variants").select("id, sku, size_label, min_stock_level, selling_price, cost_price, school:schools(name), product:products(name), stock(quantity, reserved_quantity)"),
    db.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "shopkeeper").eq("is_active", true),
    user.role === "admin"
      ? db.from("audit_logs").select("id, actor_name, action_type, entity_type, reason, created_at").order("created_at", { ascending: false }).limit(12)
      : Promise.resolve({ data: [] }),
  ]);

  if (salesErr) {
    console.error("Analytics sales query error:", salesErr.message);
    return NextResponse.json({ error: salesErr.message }, { status: 500 });
  }

  type SaleRec = {
    id: string;
    sale_number: string;
    shopkeeper_id: string;
    grand_total: number;
    amount_paid: number;
    balance_due: number;
    payment_method: "CASH" | "UPI";
    payment_status: string;
    sale_status: string;
    created_at: string;
    school?: { name?: string } | null;
    shopkeeper?: { full_name?: string } | null;
    items?: Array<{ product_name: string; size_label?: string; quantity: number; line_total: number }>;
    invoices?: Array<{ invoice_number: string }>;
  };

  const rawSales = (sales ?? []) as unknown as SaleRec[];
  const profilesMap = await fetchProfilesMap(db, rawSales.map((s) => s.shopkeeper_id));

  const allSales = rawSales
    .filter((s) => s.sale_status !== "CANCELLED")
    .map((s) => ({
      ...s,
      shopkeeper: profilesMap.get(s.shopkeeper_id) ?? { full_name: "Staff" },
    }));

  // Compare numeric epoch timestamps so UTC (+00:00) vs IST (+05:30) ALWAYS matches accurately!
  const todaySales = allSales.filter((s) => {
    const ms = new Date(s.created_at).getTime();
    return ms >= todayStartMs && ms <= todayEndMs;
  });
  const monthSales = allSales.filter((s) => new Date(s.created_at).getTime() >= monthStartMs);

  const todayRevenue = todaySales
    .filter((s) => s.sale_status === "COMPLETED" || s.sale_status === "PARTIALLY_RETURNED")
    .reduce((sum, s) => sum + Number(s.amount_paid || 0), 0);

  const todayTotalBills = todaySales.reduce((sum, s) => sum + Number(s.grand_total || 0), 0);

  const monthlyRevenue = monthSales
    .filter((s) => s.sale_status === "COMPLETED" || s.sale_status === "PARTIALLY_RETURNED")
    .reduce((sum, s) => sum + Number(s.grand_total || 0), 0);

  const pendingPayments = allSales
    .filter((s) => s.payment_status !== "CANCELLED" && s.payment_status !== "FAILED")
    .reduce((sum, s) => sum + Number(s.balance_due || 0), 0);

  const pendingUpiCount = allSales.filter(
    (s) => s.payment_status === "AWAITING_PAYMENT" || s.payment_status === "PENDING_VERIFICATION"
  ).length;

  type VarRow = {
    id: string;
    sku: string;
    size_label: string;
    min_stock_level: number;
    selling_price: number;
    cost_price: number;
    school?: { name?: string } | null;
    product?: { name?: string } | null;
    stock?: Array<{ quantity: number; reserved_quantity: number }>;
  };

  const variants = (variantStock ?? []) as unknown as VarRow[];
  let totalStockUnits = 0;
  let totalStockValue = 0;
  const lowStockList: Array<{
    id: string;
    sku: string;
    product: string;
    school: string;
    size: string;
    qty: number;
    min: number;
  }> = [];

  for (const v of variants) {
    const qty = v.stock?.[0]?.quantity ?? 0;
    totalStockUnits += qty;
    totalStockValue += qty * Number(user.role === "admin" ? v.cost_price || v.selling_price : v.selling_price);
    if (qty <= v.min_stock_level) {
      lowStockList.push({
        id: v.id,
        sku: v.sku,
        product: v.product?.name ?? "Product",
        school: v.school?.name ?? "School",
        size: v.size_label,
        qty,
        min: v.min_stock_level,
      });
    }
  }

  // Aggregations for charts & reports
  const dailyMap = new Map<string, number>();
  const monthlyMap = new Map<string, number>();
  const schoolMap = new Map<string, number>();
  const productMap = new Map<string, { name: string; qty: number; revenue: number }>();
  const sizeMap = new Map<string, { size: string; qty: number; revenue: number }>();
  const schoolProductMap = new Map<string, { school: string; product: string; qty: number; revenue: number }>();
  const shopkeeperMap = new Map<
    string,
    { name: string; bills: number; units: number; total: number; cash: number; upi: number; pending: number }
  >();
  let cashTotal = 0;
  let upiTotal = 0;

  for (const s of allSales) {
    if (s.sale_status === "PENDING_PAYMENT") continue;
    const dKey = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
    }).format(new Date(s.created_at));
    dailyMap.set(dKey, (dailyMap.get(dKey) ?? 0) + Number(s.grand_total || 0));

    const mKey = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      month: "short",
      year: "2-digit",
    }).format(new Date(s.created_at));
    monthlyMap.set(mKey, (monthlyMap.get(mKey) ?? 0) + Number(s.grand_total || 0));

    const schName = s.school?.name ?? "Unknown";
    schoolMap.set(schName, (schoolMap.get(schName) ?? 0) + Number(s.grand_total || 0));

    if (s.payment_method === "CASH") cashTotal += Number(s.amount_paid || 0);
    if (s.payment_method === "UPI") upiTotal += Number(s.amount_paid || 0);

    const skName = s.shopkeeper?.full_name ?? "Staff";
    const sk = shopkeeperMap.get(skName) ?? {
      name: skName,
      bills: 0,
      units: 0,
      total: 0,
      cash: 0,
      upi: 0,
      pending: 0,
    };
    sk.bills += 1;
    sk.total += Number(s.grand_total || 0);
    if (s.payment_method === "CASH") sk.cash += Number(s.amount_paid || 0);
    if (s.payment_method === "UPI") sk.upi += Number(s.amount_paid || 0);
    sk.pending += Number(s.balance_due || 0);

    for (const it of s.items ?? []) {
      sk.units += Number(it.quantity || 0);
      const pm = productMap.get(it.product_name) ?? { name: it.product_name, qty: 0, revenue: 0 };
      pm.qty += Number(it.quantity || 0);
      pm.revenue += Number(it.line_total || 0);
      productMap.set(it.product_name, pm);

      const szKey = it.size_label || "N/A";
      const sm = sizeMap.get(szKey) ?? { size: szKey, qty: 0, revenue: 0 };
      sm.qty += Number(it.quantity || 0);
      sm.revenue += Number(it.line_total || 0);
      sizeMap.set(szKey, sm);

      const spKey = `${schName}::${it.product_name}`;
      const spm = schoolProductMap.get(spKey) ?? { school: schName, product: it.product_name, qty: 0, revenue: 0 };
      spm.qty += Number(it.quantity || 0);
      spm.revenue += Number(it.line_total || 0);
      schoolProductMap.set(spKey, spm);
    }
    shopkeeperMap.set(skName, sk);
  }

  return NextResponse.json({
    summary: {
      totalSchools: schoolCount ?? 0,
      totalProducts: productCount ?? 0,
      totalVariants: variants.length,
      totalStockUnits,
      totalStockValue: user.role === "admin" ? totalStockValue : 0,
      todaySalesCount: todaySales.length,
      todayRevenue,
      todayTotalBills,
      monthlySalesCount: monthSales.length,
      monthlyRevenue,
      pendingPayments,
      pendingUpiCount,
      lowStockCount: lowStockList.length,
      activeShopkeepers: activeShopkeeperCount ?? 0,
    },
    charts: {
      dailySales: Array.from(dailyMap.entries()).map(([date, revenue]) => ({ date, revenue })).slice(0, 14).reverse(),
      monthlySales: Array.from(monthlyMap.entries()).map(([month, revenue]) => ({ month, revenue })).slice(0, 12).reverse(),
      schoolSales: Array.from(schoolMap.entries())
        .map(([school, revenue]) => ({ school, revenue }))
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 8),
      productSales: Array.from(productMap.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 10),
      sizeSales: Array.from(sizeMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 16),
      schoolProductSales: Array.from(schoolProductMap.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 15),
      shopkeeperSales: Array.from(shopkeeperMap.values()).sort((a, b) => b.total - a.total),
      paymentDistribution: [
        { name: "Cash", value: cashTotal },
        { name: "Online UPI", value: upiTotal },
      ],
    },
    lowStockList: lowStockList.sort((a, b) => a.qty - b.qty).slice(0, 20),
    recentSales: allSales.slice(0, 10),
    recentAudits: recentAudits ?? [],
  });
}
