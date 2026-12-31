import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { fetchProfilesMap } from "@/lib/profiles-map";

export async function GET(request: Request) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const { searchParams } = new URL(request.url);
  const method = searchParams.get("method");
  const status = searchParams.get("status");

  const db = dbClientForUser();
  let query = db
    .from("payments")
    .select(
      `
      *,
      sale:sales(id, sale_number, shopkeeper_id, grand_total, balance_due, customer_name, student_name, school:schools(name), invoices(invoice_number))
    `
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (method === "CASH" || method === "UPI") query = query.eq("payment_method", method);
  if (status) query = query.eq("status", status);

  const { data, error } = await query;
  if (error) {
    console.error("Payments GET error:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  type PayRow = {
    recorded_by?: string | null;
    verified_by?: string | null;
    sale?: { shopkeeper_id?: string } | null;
    [key: string]: unknown;
  };
  let rows = (data ?? []) as unknown as PayRow[];
  if (user.role === "shopkeeper") {
    rows = rows.filter((p) => p.sale?.shopkeeper_id === user.id);
  }

  const profilesMap = await fetchProfilesMap(
    db,
    rows.flatMap((p) => [p.recorded_by, p.verified_by])
  );

  const payments = rows.map((p) => ({
    ...p,
    recorder: p.recorded_by ? profilesMap.get(p.recorded_by) ?? null : null,
    verifier: p.verified_by ? profilesMap.get(p.verified_by) ?? null : null,
  }));

  return NextResponse.json({ payments });
}

const actionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("VERIFY_UPI"),
    sale_id: z.string().uuid(),
    action: z.enum(["CONFIRM", "MARK_PENDING_VERIFICATION", "FAIL", "CANCEL"]),
    upi_utr: z.string().trim().optional().nullable(),
    notes: z.string().trim().optional().nullable(),
  }),
  z.object({
    kind: z.literal("COLLECT_BALANCE"),
    sale_id: z.string().uuid(),
    amount: z.number().positive(),
    payment_method: z.enum(["CASH", "UPI"]),
    upi_utr: z.string().trim().optional().nullable(),
    notes: z.string().trim().optional().nullable(),
  }),
  z.object({
    kind: z.literal("RECONCILE"),
    payment_id: z.string().uuid(),
    reconciled: z.boolean(),
  }),
]);

export async function POST(request: Request) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const parsed = actionSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const payload = parsed.data;

  if (payload.kind === "VERIFY_UPI") {
    const { data, error } = await db.rpc("rpc_verify_upi_payment", {
      p_sale_id: payload.sale_id,
      p_action: payload.action,
      p_upi_utr: payload.upi_utr ?? null,
      p_notes: payload.notes ?? null,
      p_actor_id: user.id,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ result: data });
  }

  if (payload.kind === "COLLECT_BALANCE") {
    const { data, error } = await db.rpc("rpc_collect_balance_payment", {
      p_sale_id: payload.sale_id,
      p_amount: payload.amount,
      p_payment_method: payload.payment_method,
      p_upi_utr: payload.upi_utr ?? null,
      p_notes: payload.notes ?? null,
      p_actor_id: user.id,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ result: data });
  }

  if (payload.kind === "RECONCILE") {
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Only Admin can reconcile payments." }, { status: 403 });
    }
    const { data, error } = await db
      .from("payments")
      .update({
        reconciled: payload.reconciled,
        reconciled_at: payload.reconciled ? new Date().toISOString() : null,
        reconciled_by: payload.reconciled ? user.id : null,
      })
      .eq("id", payload.payment_id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ payment: data });
  }

  return NextResponse.json({ error: "Unsupported operation." }, { status: 400 });
}
