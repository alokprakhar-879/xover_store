import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { fetchProfilesMap } from "@/lib/profiles-map";

export async function GET() {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const db = dbClientForUser();
  let query = db
    .from("returns")
    .select(
      `
      *,
      sale:sales(id, sale_number, school:schools(name), invoices(invoice_number)),
      items:return_items(
        id, returned_quantity, returned_unit_price, condition, exchange_quantity, exchange_unit_price,
        returned_variant:school_product_variants!return_items_returned_variant_id_fkey(sku, size_label, color, product:products(name)),
        exchange_variant:school_product_variants!return_items_exchange_variant_id_fkey(sku, size_label, color, product:products(name))
      )
    `
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (user.role === "shopkeeper") {
    query = query.eq("requested_by", user.id);
  }

  const { data, error } = await query;
  if (error) {
    console.error("Returns GET error:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const rows = (data ?? []) as Array<{ requested_by?: string | null; approved_by?: string | null; [key: string]: unknown }>;
  const profilesMap = await fetchProfilesMap(
    db,
    rows.flatMap((r) => [r.requested_by, r.approved_by])
  );
  const returns = rows.map((r) => ({
    ...r,
    requester: r.requested_by ? profilesMap.get(r.requested_by) ?? null : null,
    approver: r.approved_by ? profilesMap.get(r.approved_by) ?? null : null,
  }));
  return NextResponse.json({ returns });
}

const createReturnSchema = z.object({
  sale_id: z.string().uuid(),
  return_type: z.enum(["RETURN", "EXCHANGE"]),
  reason: z.string().trim().min(3, "Reason is required"),
  notes: z.string().trim().optional().nullable(),
  items: z
    .array(
      z.object({
        sale_item_id: z.string().uuid().optional().nullable(),
        returned_variant_id: z.string().uuid(),
        returned_quantity: z.number().int().positive(),
        returned_unit_price: z.number().min(0),
        condition: z.enum(["SELLABLE", "DAMAGED"]).default("SELLABLE"),
        exchange_variant_id: z.string().uuid().optional().nullable(),
        exchange_quantity: z.number().int().min(0).optional(),
        exchange_unit_price: z.number().min(0).optional(),
      })
    )
    .min(1),
});

export async function POST(request: Request) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const parsed = createReturnSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const p = parsed.data;

  const { data: numData, error: numErr } = await db.rpc("next_doc_number", { p_prefix: "RET" });
  if (numErr) return NextResponse.json({ error: numErr.message }, { status: 400 });

  let returnedVal = 0;
  let exchangeVal = 0;
  for (const item of p.items) {
    returnedVal += item.returned_quantity * item.returned_unit_price;
    if (p.return_type === "EXCHANGE" && item.exchange_variant_id && item.exchange_quantity) {
      exchangeVal += item.exchange_quantity * (item.exchange_unit_price ?? 0);
    }
  }

  const diff = exchangeVal - returnedVal;
  const { data: ret, error } = await db
    .from("returns")
    .insert({
      return_number: numData,
      sale_id: p.sale_id,
      return_type: p.return_type,
      status: "PENDING",
      refund_amount: diff < 0 ? Math.abs(diff) : 0,
      extra_payable: diff > 0 ? diff : 0,
      reason: p.reason,
      notes: p.notes ?? null,
      requested_by: user.id,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const itemsPayload = p.items.map((it) => ({
    return_id: ret.id,
    sale_item_id: it.sale_item_id ?? null,
    returned_variant_id: it.returned_variant_id,
    returned_quantity: it.returned_quantity,
    returned_unit_price: it.returned_unit_price,
    condition: it.condition,
    exchange_variant_id: p.return_type === "EXCHANGE" ? it.exchange_variant_id ?? null : null,
    exchange_quantity: p.return_type === "EXCHANGE" ? it.exchange_quantity ?? 0 : 0,
    exchange_unit_price: p.return_type === "EXCHANGE" ? it.exchange_unit_price ?? 0 : 0,
  }));

  const { error: iErr } = await db.from("return_items").insert(itemsPayload);
  if (iErr) return NextResponse.json({ error: iErr.message }, { status: 400 });

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: user.role,
    action_type: "RETURN_REQUESTED",
    entity_type: "return",
    entity_id: ret.id,
    new_value: { return_number: ret.return_number, return_type: p.return_type },
    reason: p.reason,
  });

  return NextResponse.json({ return: ret }, { status: 201 });
}

export async function PATCH(request: Request) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const schema = z.object({
    return_id: z.string().uuid(),
    decision: z.enum(["APPROVE", "REJECT"]),
    notes: z.string().trim().optional().nullable(),
  });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const { data, error } = await db.rpc("rpc_approve_return_exchange", {
    p_return_id: parsed.data.return_id,
    p_decision: parsed.data.decision,
    p_notes: parsed.data.notes ?? null,
    p_actor_id: user.id,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ result: data });
}
