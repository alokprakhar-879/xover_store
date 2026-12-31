import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { fetchProfilesMap } from "@/lib/profiles-map";
import { slugCode } from "@/lib/utils";

const stockEntrySchema = z.object({
  school_product_variant_id: z.string().uuid().optional().nullable(),
  school_id: z.string().uuid().optional().nullable(),
  product_id: z.string().uuid().optional().nullable(),
  size_label: z.string().trim().min(1).max(20).optional().nullable(),
  color: z.string().trim().max(40).optional().nullable(),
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
 * GET /api/inventory — Central Godown stock view + ALL assigned school products
 * (even those without configured sizes yet!) + movement history (Admin only).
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

  let spQuery = db
    .from("school_products")
    .select(
      `
      id, school_id, product_id, season_id, custom_name, custom_color, is_active,
      school:schools(id, name, code),
      product:products(id, name, sku_prefix, size_format, default_color, cost_price, min_stock_level, category:categories(id, name))
    `
    )
    .eq("is_active", true);
  if (schoolId) spQuery = spQuery.eq("school_id", schoolId);

  const [{ data: rows, error }, { data: assignedProducts }] = await Promise.all([
    vQuery,
    spQuery,
  ]);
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

  return NextResponse.json({
    items,
    assigned_products: assignedProducts ?? [],
    movements,
  });
}

/**
 * POST /api/inventory — Atomic stock entry / adjustment (Admin ONLY).
 * Accepts either an existing school_product_variant_id OR (school_id, product_id, size_label)
 * to auto-provision the variant for a freshly assigned school product!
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
  let variantId = payload.school_product_variant_id || null;

  // Auto-provision variant if Admin picked a freshly assigned product & size before configuring prices
  if (!variantId) {
    if (!payload.school_id || !payload.product_id || !payload.size_label) {
      return NextResponse.json(
        { error: "Select a valid School, Product, and Size." },
        { status: 400 }
      );
    }

    const [{ data: school }, { data: prod }, { data: sp }] = await Promise.all([
      db.from("schools").select("id, code").eq("id", payload.school_id).maybeSingle(),
      db.from("products").select("id, sku_prefix, default_color, season_id, cost_price, min_stock_level").eq("id", payload.product_id).maybeSingle(),
      db.from("school_products").select("id, season_id, custom_color").eq("school_id", payload.school_id).eq("product_id", payload.product_id).maybeSingle(),
    ]);

    if (!school || !prod || !sp) {
      return NextResponse.json({ error: "Product is not assigned to this school." }, { status: 404 });
    }

    const color = payload.color || sp.custom_color || prod.default_color || "Standard";
    const sku = `${school.code}-${prod.sku_prefix}-${slugCode(payload.size_label, 10)}-${slugCode(color, 6)}`;
    const sellingPrice = Math.max(0, Math.round(((Number(payload.purchase_cost ?? prod.cost_price) || 0) * 1.4) / 10) * 10);

    const { data: createdVar, error: vErr } = await db
      .from("school_product_variants")
      .upsert(
        {
          school_id: school.id,
          school_product_id: sp.id,
          product_id: prod.id,
          season_id: sp.season_id ?? prod.season_id,
          sku,
          size_label: payload.size_label,
          color,
          selling_price: sellingPrice,
          cost_price: Number(payload.purchase_cost ?? prod.cost_price ?? 0),
          min_stock_level: prod.min_stock_level ?? 5,
          is_active: true,
        },
        { onConflict: "school_id,product_id,size_label,color" }
      )
      .select("id")
      .single();

    if (vErr || !createdVar) {
      return NextResponse.json({ error: vErr?.message || "Failed to initialize size variant." }, { status: 400 });
    }
    variantId = createdVar.id;
  }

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
    p_school_product_variant_id: variantId,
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
  return NextResponse.json({ result: data, variant_id: variantId }, { status: 201 });
}
