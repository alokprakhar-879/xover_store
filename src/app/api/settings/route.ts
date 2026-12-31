import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";

export async function GET() {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const db = dbClientForUser();
  const { data, error } = await db.from("business_settings").select("*").eq("id", 1).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ settings: data });
}

const settingsSchema = z.object({
  business_name: z.string().trim().min(2).max(160).optional(),
  business_address: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().optional(),
  logo_url: z.string().trim().optional().nullable(),
  gstin: z.string().trim().optional().nullable(),
  gst_enabled: z.boolean().optional(),
  default_tax_rate: z.number().min(0).max(100).optional(),
  invoice_prefix: z.string().trim().min(2).max(15).optional(),
  invoice_footer_text: z.string().trim().optional(),
  merchant_upi_id: z.string().trim().optional(),
  upi_payee_name: z.string().trim().optional(),
  merchant_qr_image_url: z.string().trim().optional().nullable(),
  qr_mode: z.enum(["STATIC", "DYNAMIC"]).optional(),
  bank_payment_info: z.string().trim().optional().nullable(),
  payment_notes: z.string().trim().optional().nullable(),
  verification_mode: z.enum(["MANUAL", "BANK_API"]).optional(),
  low_stock_threshold: z.number().int().min(0).optional(),
  allow_partial_cash: z.boolean().optional(),
  require_customer_info: z.boolean().optional(),
  upi_reservation_minutes: z.number().int().min(1).max(1440).optional(),
});

export async function PATCH(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const parsed = settingsSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const payload = { ...parsed.data, updated_by: user.id };
  if (payload.invoice_prefix) payload.invoice_prefix = payload.invoice_prefix.toUpperCase();

  const { data: prev } = await db.from("business_settings").select("*").eq("id", 1).maybeSingle();
  const { data, error } = await db
    .from("business_settings")
    .upsert({ id: 1, ...payload }, { onConflict: "id" })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type: "SETTINGS_UPDATED",
    entity_type: "business_settings",
    entity_id: "1",
    previous_value: prev,
    new_value: data,
  });

  return NextResponse.json({ settings: data });
}
