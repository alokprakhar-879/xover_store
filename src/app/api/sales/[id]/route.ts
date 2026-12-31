import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { fetchProfilesMap } from "@/lib/profiles-map";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;
  const { id } = await params;

  const db = dbClientForUser();
  const { data: sale, error } = await db
    .from("sales")
    .select(
      `
      *,
      school:schools(id, name, code),
      items:sale_items(id, school_product_variant_id, product_name, sku, size_label, color, quantity, unit_price, discount_amount, tax_rate, tax_amount, line_total),
      payments(id, payment_number, payment_method, amount_expected, amount_received, change_returned, balance_remaining, status, upi_id_used, upi_reference_utr, verification_mode, verified_at, reconciled, notes, created_at),
      invoices(id, invoice_number, invoice_type, issued_at, business_snapshot, customer_snapshot, totals_snapshot, is_cancelled)
    `
    )
    .eq("id", id)
    .maybeSingle();

  if (error || !sale) {
    if (error) console.error("Sale detail GET error:", error.message);
    return NextResponse.json({ error: error?.message || "Sale not found." }, { status: error ? 500 : 404 });
  }
  if (user.role === "shopkeeper" && sale.shopkeeper_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const profilesMap = await fetchProfilesMap(db, [sale.shopkeeper_id]);
  const enrichedSale = {
    ...sale,
    shopkeeper: profilesMap.get(sale.shopkeeper_id) ?? { id: sale.shopkeeper_id, full_name: "Staff", username: null },
  };

  const { data: settings } = await db.from("business_settings").select("*").eq("id", 1).maybeSingle();

  return NextResponse.json({ sale: enrichedSale, settings });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;
  const { id } = await params;

  const parsed = z
    .object({
      action: z.literal("CANCEL"),
      reason: z.string().trim().min(3, "Provide a cancellation reason"),
    })
    .safeParse(await request.json());

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const { data, error } = await db.rpc("rpc_cancel_sale", {
    p_sale_id: id,
    p_reason: parsed.data.reason,
    p_actor_id: user.id,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ result: data });
}
