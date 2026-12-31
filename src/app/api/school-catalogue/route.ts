import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { slugCode } from "@/lib/utils";

const assignSchema = z.object({
  school_id: z.string().uuid(),
  product_id: z.string().uuid(),
  season_id: z.string().uuid().optional().nullable(),
  custom_name: z.string().trim().optional().nullable(),
  custom_color: z.string().trim().optional().nullable(),
  variants: z
    .array(
      z.object({
        size_label: z.string().trim().min(1).max(20),
        color: z.string().trim().min(1).max(40).default("Standard"),
        selling_price: z.number().min(0),
        cost_price: z.number().min(0).optional(),
        min_stock_level: z.number().int().min(0).optional(),
        is_active: z.boolean().optional(),
        sort_order: z.number().int().optional(),
      })
    )
    .min(1, "Select at least one size"),
});

/**
 * GET /api/school-catalogue?school_id=...&season_id=...&category_id=...
 * Returns school-assigned uniform products, independent size-wise prices,
 * and live central godown stock (hiding cost_price from Shopkeepers!).
 */
export async function GET(request: Request) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const { searchParams } = new URL(request.url);
  const schoolId = searchParams.get("school_id");
  const seasonId = searchParams.get("season_id");
  const categoryId = searchParams.get("category_id");

  const db = dbClientForUser();

  // Release any expired UPI reservations first so available stock is accurate
  await db.rpc("rpc_release_expired_reservations");

  let spQuery = db
    .from("school_products")
    .select(
      `
      id, school_id, product_id, season_id, custom_name, custom_color, custom_description, image_url, is_active,
      school:schools(id, name, code, is_active),
      product:products(id, name, sku_prefix, category_id, season_id, size_format, default_color, image_url, tax_rate, is_active,
        category:categories(id, name, code)
      ),
      season:seasons(id, name, code)
    `
    )
    .order("created_at", { ascending: true });

  if (schoolId) spQuery = spQuery.eq("school_id", schoolId);
  if (seasonId) spQuery = spQuery.eq("season_id", seasonId);
  if (user.role === "shopkeeper") spQuery = spQuery.eq("is_active", true);

  const { data: schoolProducts, error: spErr } = await spQuery;
  if (spErr) return NextResponse.json({ error: spErr.message }, { status: 500 });

  const spIds = (schoolProducts ?? []).map((sp) => sp.id);
  if (spIds.length === 0) {
    return NextResponse.json({ items: [] });
  }

  let vQuery = db
    .from("school_product_variants")
    .select(
      user.role === "admin"
        ? "*, stock(quantity, reserved_quantity, damaged_quantity, godown_id)"
        : "id, school_id, school_product_id, product_id, season_id, sku, size_label, color, selling_price, min_stock_level, sort_order, is_active, stock(quantity, reserved_quantity)"
    )
    .in("school_product_id", spIds)
    .order("sort_order", { ascending: true })
    .order("size_label", { ascending: true });

  if (user.role === "shopkeeper") vQuery = vQuery.eq("is_active", true);

  const { data: variants, error: vErr } = await vQuery;
  if (vErr) return NextResponse.json({ error: vErr.message }, { status: 500 });

  const variantRows = (variants ?? []) as unknown as Array<{
    id: string;
    school_product_id: string;
    stock?: Array<{ quantity: number; reserved_quantity: number; damaged_quantity?: number }>;
    [key: string]: unknown;
  }>;

  const variantsBySp = new Map<string, typeof variantRows>();
  for (const v of variantRows) {
    const s = v.stock?.[0] ?? { quantity: 0, reserved_quantity: 0, damaged_quantity: 0 };
    const enriched = {
      ...v,
      quantity: s.quantity,
      reserved_quantity: s.reserved_quantity,
      damaged_quantity: s.damaged_quantity ?? 0,
      available_quantity: Math.max(0, s.quantity - s.reserved_quantity),
    };
    const arr = variantsBySp.get(v.school_product_id) ?? [];
    arr.push(enriched);
    variantsBySp.set(v.school_product_id, arr);
  }

  const items = (schoolProducts ?? [])
    .filter((sp) => {
      const prod = sp.product as unknown as { category_id?: string; is_active?: boolean } | null;
      if (user.role === "shopkeeper" && prod && !prod.is_active) return false;
      if (categoryId && prod?.category_id !== categoryId) return false;
      // CRITICAL RULE: Unconfigured / pending assigned products must NOT appear in Shopkeeper POS
      const assignedVariants = variantsBySp.get(sp.id) ?? [];
      if (user.role === "shopkeeper" && assignedVariants.length === 0) return false;
      return true;
    })
    .map((sp) => {
      const vars = variantsBySp.get(sp.id) ?? [];
      const totalAvailable = vars.reduce((s, v) => s + Number(v.available_quantity ?? 0), 0);
      const pricingStatus = !sp.is_active
        ? "INACTIVE"
        : vars.length === 0
        ? "PENDING"
        : totalAvailable <= 0
        ? "OUT_OF_STOCK"
        : "ACTIVE";
      return {
        ...sp,
        variants: vars,
        pricing_status: pricingStatus,
        total_available: totalAvailable,
      };
    });

  return NextResponse.json({ items });
}

/**
 * POST /api/school-catalogue — Assign product to school and upsert size-wise pricing & SKUs
 */
export async function POST(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const parsed = assignSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const { school_id, product_id, season_id, custom_name, custom_color, variants } = parsed.data;

  const [{ data: school }, { data: product }, { data: godown }] = await Promise.all([
    db.from("schools").select("id, code, name").eq("id", school_id).single(),
    db.from("products").select("id, name, sku_prefix, season_id, cost_price, min_stock_level").eq("id", product_id).single(),
    db.from("godowns").select("id").eq("is_default", true).eq("is_active", true).limit(1).single(),
  ]);

  if (!school || !product) {
    return NextResponse.json({ error: "School or Product not found." }, { status: 404 });
  }
  if (!godown) {
    return NextResponse.json({ error: "Central Godown not configured. Run seed.sql." }, { status: 400 });
  }

  // Upsert school_products link
  const { data: sp, error: spErr } = await db
    .from("school_products")
    .upsert(
      {
        school_id,
        product_id,
        season_id: season_id ?? product.season_id,
        custom_name: custom_name || null,
        custom_color: custom_color || null,
        is_active: true,
      },
      { onConflict: "school_id,product_id" }
    )
    .select("*")
    .single();

  if (spErr) return NextResponse.json({ error: spErr.message }, { status: 400 });

  // Upsert each size/color variant independently with unique SKU
  const createdVariants = [];
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    const sizeSlug = slugCode(v.size_label, 10);
    const colorSlug = slugCode(v.color || "STD", 6);
    const sku = `${school.code}-${product.sku_prefix}-${sizeSlug}-${colorSlug}`;

    const { data: existingVar } = await db
      .from("school_product_variants")
      .select("id, selling_price")
      .eq("school_id", school_id)
      .eq("product_id", product_id)
      .eq("size_label", v.size_label)
      .eq("color", v.color || "Standard")
      .maybeSingle();

    const { data: savedVar, error: vErr } = await db
      .from("school_product_variants")
      .upsert(
        {
          school_id,
          school_product_id: sp.id,
          product_id,
          season_id: season_id ?? product.season_id,
          sku,
          size_label: v.size_label,
          color: v.color || "Standard",
          selling_price: v.selling_price,
          cost_price: v.cost_price ?? product.cost_price ?? 0,
          min_stock_level: v.min_stock_level ?? product.min_stock_level ?? 5,
          sort_order: v.sort_order ?? i,
          is_active: v.is_active ?? true,
        },
        { onConflict: "school_id,product_id,size_label,color" }
      )
      .select("*")
      .single();

    if (vErr) return NextResponse.json({ error: vErr.message }, { status: 400 });
    createdVariants.push(savedVar);

    // Ensure stock row exists
    await db
      .from("stock")
      .upsert(
        {
          godown_id: godown.id,
          school_product_variant_id: savedVar.id,
          quantity: 0,
          reserved_quantity: 0,
          damaged_quantity: 0,
        },
        { onConflict: "godown_id,school_product_variant_id", ignoreDuplicates: true }
      );

    // Log price changes
    if (existingVar && Number(existingVar.selling_price) !== Number(v.selling_price)) {
      await db.from("audit_logs").insert({
        actor_id: user.id,
        actor_name: user.profile.full_name,
        actor_role: "admin",
        action_type: "PRICE_CHANGED",
        entity_type: "school_product_variant",
        entity_id: savedVar.id,
        previous_value: { selling_price: existingVar.selling_price, size: v.size_label },
        new_value: { selling_price: v.selling_price, size: v.size_label, school: school.name },
      });
    }
  }

  return NextResponse.json({ school_product: sp, variants: createdVariants }, { status: 201 });
}

/**
 * PATCH /api/school-catalogue — Update individual variant price / status / threshold
 */
export async function PATCH(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const schema = z.object({
    variant_id: z.string().uuid(),
    selling_price: z.number().min(0).optional(),
    cost_price: z.number().min(0).optional(),
    min_stock_level: z.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
  });

  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  const { variant_id, ...updates } = parsed.data;
  const db = dbClientForUser();

  const { data: prev } = await db.from("school_product_variants").select("*").eq("id", variant_id).maybeSingle();
  if (!prev) return NextResponse.json({ error: "Variant not found" }, { status: 404 });

  const { data, error } = await db
    .from("school_product_variants")
    .update(updates)
    .eq("id", variant_id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type:
      updates.selling_price !== undefined && updates.selling_price !== Number(prev.selling_price)
        ? "PRICE_CHANGED"
        : "VARIANT_UPDATED",
    entity_type: "school_product_variant",
    entity_id: variant_id,
    previous_value: prev,
    new_value: data,
  });

  return NextResponse.json({ variant: data });
}
