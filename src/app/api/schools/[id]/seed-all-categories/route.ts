import { NextResponse } from "next/server";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { ALPHA_SIZES, FREE_SIZES, NUMERIC_SIZES } from "@/types/database";
import { slugCode } from "@/lib/utils";

const DEFAULT_PRODUCTS_BY_CATEGORY: Array<{
  cat_code: string;
  season_code: string;
  name: string;
  sku_prefix: string;
  color: string;
  size_format: "NUMERIC" | "ALPHA" | "FREE";
  cost_price: number;
}> = [
  { cat_code: "SHIRT", season_code: "SUMMER", name: "Half Sleeve Shirt", sku_prefix: "HS-SHIRT", color: "White", size_format: "NUMERIC", cost_price: 280 },
  { cat_code: "TROUSER", season_code: "SUMMER", name: "School Trouser", sku_prefix: "TROUSER", color: "Navy Blue", size_format: "NUMERIC", cost_price: 360 },
  { cat_code: "TSHIRT", season_code: "SPORTS", name: "Sports T-Shirt", sku_prefix: "PT-TSHIRT", color: "White", size_format: "ALPHA", cost_price: 190 },
  { cat_code: "SHORTS", season_code: "SUMMER", name: "School Shorts", sku_prefix: "SHORTS", color: "Navy Blue", size_format: "NUMERIC", cost_price: 240 },
  { cat_code: "SKIRT", season_code: "SUMMER", name: "School Skirt", sku_prefix: "SKIRT", color: "Grey", size_format: "NUMERIC", cost_price: 310 },
  { cat_code: "PINAFORE", season_code: "SUMMER", name: "Pinafore", sku_prefix: "PINAFORE", color: "Navy Blue", size_format: "NUMERIC", cost_price: 350 },
  { cat_code: "SWEATER", season_code: "WINTER", name: "School Sweater", sku_prefix: "SWEATER", color: "Navy Blue", size_format: "NUMERIC", cost_price: 460 },
  { cat_code: "BLAZER", season_code: "WINTER", name: "School Blazer", sku_prefix: "BLAZER", color: "Navy Blue", size_format: "NUMERIC", cost_price: 950 },
  { cat_code: "JACKET", season_code: "WINTER", name: "School Jacket", sku_prefix: "JACKET", color: "Navy Blue", size_format: "ALPHA", cost_price: 620 },
  { cat_code: "TRACKSUIT", season_code: "SPORTS", name: "Track Suit", sku_prefix: "TRACKSUIT", color: "Navy / Blue", size_format: "ALPHA", cost_price: 680 },
  { cat_code: "TRACKPANTS", season_code: "SPORTS", name: "Track Pants", sku_prefix: "TRACKPANT", color: "Navy Blue", size_format: "NUMERIC", cost_price: 310 },
  { cat_code: "SOCKS", season_code: "SUMMER", name: "Summer Socks", sku_prefix: "SUM-SOCKS", color: "White", size_format: "FREE", cost_price: 45 },
  { cat_code: "TIE", season_code: "SUMMER", name: "School Tie", sku_prefix: "TIE", color: "Navy Stripe", size_format: "FREE", cost_price: 60 },
  { cat_code: "BELT", season_code: "SUMMER", name: "School Belt", sku_prefix: "BELT", color: "Navy", size_format: "FREE", cost_price: 70 },
  { cat_code: "RAINCOAT", season_code: "MONSOON", name: "Raincoat", sku_prefix: "RAINCOAT", color: "Blue", size_format: "ALPHA", cost_price: 320 },
  { cat_code: "SPORTS_UNIFORM", season_code: "SPECIAL", name: "Scout / Guide Uniform", sku_prefix: "SCOUT-UNI", color: "Steel Grey", size_format: "NUMERIC", cost_price: 420 },
  { cat_code: "ACCESSORIES", season_code: "WINTER", name: "Woollen Cap", sku_prefix: "WOOL-CAP", color: "Navy Blue", size_format: "FREE", cost_price: 80 },
];

/**
 * POST /api/schools/[id]/seed-all-categories (Admin ONLY)
 * Ensures EVERY active category has a Master Product, assigns all active products
 * to this school, enables every size (20–44 / XS–XXL / Free Size), and sets stock
 * to at least 10 pieces per size in the central godown.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;
  const { id: schoolId } = await params;

  const db = dbClientForUser();

  const [{ data: school }, { data: godown }, { data: seasons }, { data: categories }] = await Promise.all([
    db.from("schools").select("id, name, code").eq("id", schoolId).maybeSingle(),
    db.from("godowns").select("id").eq("is_default", true).eq("is_active", true).limit(1).maybeSingle(),
    db.from("seasons").select("id, code"),
    db.from("categories").select("id, name, code").eq("is_active", true),
  ]);

  if (!school) return NextResponse.json({ error: "School not found." }, { status: 404 });
  if (!godown) return NextResponse.json({ error: "Central Godown not configured." }, { status: 400 });

  const seasonByCode = new Map((seasons ?? []).map((s) => [s.code.toUpperCase(), s.id]));
  const categoryByCode = new Map((categories ?? []).map((c) => [c.code.toUpperCase(), c]));

  // 1. Ensure every category has a Master Product (reuse existing, never duplicate)
  const { data: existingProducts } = await db.from("products").select("id, category_id, sku_prefix");
  const existingCatIds = new Set((existingProducts ?? []).map((p) => p.category_id).filter(Boolean));
  const existingSkus = new Set((existingProducts ?? []).map((p) => p.sku_prefix.toUpperCase()));

  for (const def of DEFAULT_PRODUCTS_BY_CATEGORY) {
    const cat = categoryByCode.get(def.cat_code);
    if (!cat || existingCatIds.has(cat.id) || existingSkus.has(def.sku_prefix)) continue;
    await db.from("products").insert({
      name: def.name,
      sku_prefix: def.sku_prefix,
      season_id: seasonByCode.get(def.season_code) ?? null,
      category_id: cat.id,
      default_color: def.color,
      size_format: def.size_format,
      cost_price: def.cost_price,
      min_stock_level: 5,
      tax_rate: 0,
      is_active: true,
      created_by: user.id,
    });
    existingCatIds.add(cat.id);
    existingSkus.add(def.sku_prefix);
  }

  // Also cover any custom categories created by Admin
  for (const cat of categories ?? []) {
    if (existingCatIds.has(cat.id)) continue;
    const baseSku = slugCode(cat.code || cat.name, 20) || "ITEM";
    let sku = baseSku;
    let i = 2;
    while (existingSkus.has(sku)) {
      sku = `${baseSku}-${i++}`;
    }
    await db.from("products").insert({
      name: cat.name,
      sku_prefix: sku,
      category_id: cat.id,
      default_color: "Standard",
      size_format: "NUMERIC",
      cost_price: 250,
      min_stock_level: 5,
      tax_rate: 0,
      is_active: true,
      created_by: user.id,
    });
    existingCatIds.add(cat.id);
    existingSkus.add(sku);
  }

  // 2. Load ALL active Master Products & assign to this school
  const { data: allProducts } = await db
    .from("products")
    .select("id, name, sku_prefix, season_id, default_color, size_format, cost_price, min_stock_level")
    .eq("is_active", true);

  let assignedCount = 0;
  let variantCount = 0;
  let stockedCount = 0;

  for (const prod of allProducts ?? []) {
    const color = prod.default_color || "Standard";
    const { data: sp } = await db
      .from("school_products")
      .upsert(
        {
          school_id: school.id,
          product_id: prod.id,
          season_id: prod.season_id,
          custom_color: color,
          is_active: true,
        },
        { onConflict: "school_id,product_id" }
      )
      .select("id")
      .single();

    if (!sp) continue;
    assignedCount += 1;

    const sizes: readonly string[] =
      prod.size_format === "ALPHA"
        ? ALPHA_SIZES.slice(0, 6) // XS..XXL
        : prod.size_format === "FREE"
        ? FREE_SIZES
        : NUMERIC_SIZES; // 20..44

    const basePrice = Math.max(80, Math.round(((Number(prod.cost_price) || 200) * 1.45) / 10) * 10);

    for (let idx = 0; idx < sizes.length; idx++) {
      const sz = sizes[idx];
      const sellPrice = basePrice + (prod.size_format === "FREE" ? 0 : idx * 20);
      const sku = `${school.code}-${prod.sku_prefix}-${slugCode(sz, 10)}-${slugCode(color, 6)}`;

      const { data: savedVar } = await db
        .from("school_product_variants")
        .upsert(
          {
            school_id: school.id,
            school_product_id: sp.id,
            product_id: prod.id,
            season_id: prod.season_id,
            sku,
            size_label: sz,
            color,
            selling_price: sellPrice,
            cost_price: Number(prod.cost_price) || 0,
            min_stock_level: prod.min_stock_level ?? 5,
            sort_order: idx,
            is_active: true,
          },
          { onConflict: "school_id,product_id,size_label,color" }
        )
        .select("id")
        .single();

      if (!savedVar) continue;
      variantCount += 1;

      const { data: existingStock } = await db
        .from("stock")
        .select("id, quantity")
        .eq("godown_id", godown.id)
        .eq("school_product_variant_id", savedVar.id)
        .maybeSingle();

      const currQty = existingStock?.quantity ?? 0;
      if (currQty < 10) {
        await db.from("stock").upsert(
          {
            godown_id: godown.id,
            school_product_variant_id: savedVar.id,
            quantity: 10,
            reserved_quantity: 0,
            damaged_quantity: 0,
          },
          { onConflict: "godown_id,school_product_variant_id" }
        );

        await db.from("stock_movements").insert({
          godown_id: godown.id,
          school_product_variant_id: savedVar.id,
          movement_type: "OPENING_STOCK",
          quantity_change: 10 - currQty,
          previous_stock: currQty,
          new_stock: 10,
          purchase_cost: Number(prod.cost_price) || 0,
          reason: `Auto-stocked ${school.name}: 10 pcs per size across all categories`,
          performed_by: user.id,
        });
        stockedCount += 1;
      }
    }
  }

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type: "SCHOOL_ALL_CATEGORIES_SEEDED",
    entity_type: "school",
    entity_id: school.id,
    new_value: { assignedCount, variantCount, stockedCount, qty_per_size: 10 },
  });

  return NextResponse.json({
    ok: true,
    school_name: school.name,
    assigned_products: assignedCount,
    total_variants: variantCount,
    variants_topped_to_10: stockedCount,
  });
}
