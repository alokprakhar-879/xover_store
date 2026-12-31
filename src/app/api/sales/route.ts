import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { fetchProfilesMap } from "@/lib/profiles-map";

const createSaleSchema = z.object({
  idempotency_key: z.string().trim().min(6).max(120),
  school_id: z.string().uuid(),
  items: z
    .array(
      z.object({
        variant_id: z.string().uuid(),
        quantity: z.number().int().positive(),
        override_price: z.number().min(0).optional(),
      })
    )
    .min(1, "Add at least one item to the cart"),
  payment_method: z.enum(["CASH", "UPI"]),
  cash_received: z.number().min(0).optional(),
  discount_amount: z.number().min(0).optional(),
  discount_reason: z.string().trim().optional().nullable(),
  customer_name: z.string().trim().optional().nullable(),
  customer_mobile: z.string().trim().optional().nullable(),
  student_name: z.string().trim().optional().nullable(),
  student_class: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

export async function GET(request: Request) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const { searchParams } = new URL(request.url);
  const schoolId = searchParams.get("school_id");
  const shopkeeperId = searchParams.get("shopkeeper_id");
  const method = searchParams.get("payment_method");
  const status = searchParams.get("payment_status");
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  const db = dbClientForUser();
  await db.rpc("rpc_release_expired_reservations");

  let query = db
    .from("sales")
    .select(
      `
      id, sale_number, school_id, shopkeeper_id, customer_name, customer_mobile, student_name, student_class,
      subtotal, discount_amount, tax_amount, grand_total, amount_paid, balance_due, change_returned,
      payment_method, payment_status, sale_status, reservation_expires_at, created_at,
      school:schools(id, name, code),
      invoices(id, invoice_number, invoice_type, is_cancelled),
      payments(id, payment_number, upi_reference_utr, status, amount_received, created_at)
    `
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (user.role === "shopkeeper") {
    query = query.eq("shopkeeper_id", user.id);
  } else if (shopkeeperId) {
    query = query.eq("shopkeeper_id", shopkeeperId);
  }
  if (schoolId) query = query.eq("school_id", schoolId);
  if (method === "CASH" || method === "UPI") query = query.eq("payment_method", method);
  if (status) query = query.eq("payment_status", status);
  if (from) query = query.gte("created_at", `${from}T00:00:00+05:30`);
  if (to) query = query.lte("created_at", `${to}T23:59:59.999+05:30`);

  const { data, error } = await query;
  if (error) {
    console.error("Sales GET error:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (data ?? []) as Array<{ shopkeeper_id: string; [key: string]: unknown }>;
  const profilesMap = await fetchProfilesMap(db, rows.map((r) => r.shopkeeper_id));

  const sales = rows.map((r) => ({
    ...r,
    shopkeeper: profilesMap.get(r.shopkeeper_id) ?? { id: r.shopkeeper_id, full_name: "Staff", username: null },
  }));

  return NextResponse.json({ sales });
}

export async function POST(request: Request) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const parsed = createSaleSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const p = parsed.data;

  const { data, error } = await db.rpc("rpc_create_sale", {
    p_idempotency_key: p.idempotency_key,
    p_school_id: p.school_id,
    p_items: p.items,
    p_payment_method: p.payment_method,
    p_cash_received: p.cash_received ?? 0,
    p_discount_amount: p.discount_amount ?? 0,
    p_discount_reason: p.discount_reason ?? null,
    p_customer_name: p.customer_name ?? null,
    p_customer_mobile: p.customer_mobile ?? null,
    p_student_name: p.student_name ?? null,
    p_student_class: p.student_class ?? null,
    p_notes: p.notes ?? null,
    p_actor_id: user.id,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ sale: data }, { status: 201 });
}
