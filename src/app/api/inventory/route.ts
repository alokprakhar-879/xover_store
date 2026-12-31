import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { fetchProfilesMap } from "@/lib/profiles-map";

const stockEntrySchema = z.object({
  school_product_variant_id: z.string().uuid(),
  quantity_change: z.number().int().refine((n) => n !== 0, "Quantity cannot be zero"),
  movement_type: z.enum([
    "OPENING_STOCK",
    "PURCHASE_ENTRY",
    "DAMAGE",
    "MANUAL_ADJUSTMENT",
  ]),
  purchase_cost: z.number().min(0).optional().nullable(),
  supplier_name: z.string().trim().optional().nullable(),
  purchase_date: z.string().optional().nullable(),
  reason: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

/**
 * GET /api/inventory — Central Godown stock view + movement history (Admin only for cost & full history)
 */
export async function GET(request: Request) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const { searchParams } = new URL(request.url);
  const schoolId = searchParams.get("school_id");
  const filter = searchParams.get("filter"); // low | out | all
  const includeMovements = searchParams.get("movements") === "true" && user.role === "admin";

  const db = dbClientForUser();
  await db.rpc("rpc_release_expired_reservations");

  let vQuery = db
    .from("school_product_variants")
    .select(
      user.role === "admin"
        ? `
          id, sku, size_label, color, selling_price, cost_price, min_stock_level, is_active, school_id, product_id, season_id,
          school:schools(id, name, code),
          product:products(id, name, category:categories(id, name)),
          season:seasons(id, name),
          stock(quantity, reserved_quantity, damaged_quantity)
        `
        : `
          id, sku, size_label, color, selling_price, min_stock_level, is_active, school_id, product_id, season_id,
          school:schools(id, name, code),
          product:products(id, name, category:categories(id, name)),
          season:seasons(id, name),
          stock(quantity, reserved_quantity)
        `
    )
    .order("sku", { ascending: true });

  if (schoolId) vQuery = vQuery.eq("school_id", schoolId);
  if (user.role === "shopkeeper") vQuery = vQuery.eq("is_active", true);

  const { data: rows, error } = await vQuery;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  type VariantStockRow = {
    id: string;
    min_stock_level: number;
    stock?: Array<{ quantity: number; reserved_quantity: number; damaged_quantity?: number }>;
    [key: string]: unknown;
  };

  let items = ((rows ?? []) as unknown as VariantStockRow[]).map((r) => {
    const s = r.stock?.[0] ?? { quantity: 0, reserved_quantity: 0, damaged_quantity: 0 };
    const available = Math.max(0, s.quantity - s.reserved_quantity);
    return {
      ...r,
      quantity: s.quantity,
      reserved_quantity: s.reserved_quantity,
      damaged_quantity: s.damaged_quantity ?? 0,
      available_quantity: available,
    };
  });

  if (filter === "low") {
    items = items.filter((i) => i.quantity > 0 && i.quantity <= i.min_stock_level);
  } else if (filter === "out") {
    items = items.filter((i) => i.quantity <= 0);
  }

  let movements: unknown[] = [];
  if (includeMovements) {
    const { data: movs, error: movErr } = await db
      .from("stock_movements")
      .select(
        `
        id, movement_type, quantity_change, previous_stock, new_stock, purchase_cost,
        purchase_date, reason, notes, performed_by, created_at,
        variant:school_product_variants(sku, size_label, color, school:schools(name), product:products(name))
      `
      )
      .order("created_at", { ascending: false })
      .limit(100);
    if (movErr) console.error("Stock movements GET error:", movErr.message);
    const movRows = (movs ?? []) as Array<{ performed_by?: string | null; [key: string]: unknown }>;
    const profilesMap = await fetchProfilesMap(db, movRows.map((m) => m.performed_by));
    movements = movRows.map((m) => ({
      ...m,
      actor: m.performed_by ? profilesMap.get(m.performed_by) ?? { full_name: "System" } : { full_name: "System" },
    }));
  }

  return NextResponse.json({ items, movements });
}

/**
 * POST /api/inventory — Atomic stock entry / adjustment (Admin ONLY)
 */
export async function POST(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const parsed = stockEntrySchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const payload = parsed.data;

  // Create or find supplier record if entered
  let supplierId: string | null = null;
  if (payload.supplier_name) {
    const { data: existing } = await db
      .from("suppliers")
      .select("id")
      .ilike("name", payload.supplier_name)
      .limit(1)
      .maybeSingle();
    if (existing) {
      supplierId = existing.id;
    } else {
      const { data: created } = await db
        .from("suppliers")
        .insert({ name: payload.supplier_name })
        .select("id")
        .single();
      supplierId = created?.id ?? null;
    }
  }

  const { data, error } = await db.rpc("rpc_add_or_adjust_stock", {
    p_school_product_variant_id: payload.school_product_variant_id,
    p_quantity_change: payload.quantity_change,
    p_movement_type: payload.movement_type,
    p_purchase_cost: payload.purchase_cost ?? null,
    p_supplier_id: supplierId,
    p_purchase_date: payload.purchase_date || null,
    p_reason: payload.reason || null,
    p_notes: payload.notes || null,
    p_actor_id: user.id,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ result: data }, { status: 201 });
}
