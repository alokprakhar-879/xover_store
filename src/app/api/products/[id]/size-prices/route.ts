import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { slugCode } from "@/lib/utils";

const patchSizePriceSchema = z.object({
  school_product_variant_id: z.string().uuid().optional().nullable(),
  school_id: z.string().uuid().optional().nullable(),
  size_label: z.string().trim().min(1, "Select a size").max(20),
  color: z.string().trim().min(1).max(40).optional(),
  selling_price: z.number().min(0, "Selling price cannot be negative"),
  cost_price: z.number().min(0, "Cost price cannot be negative").optional(),
});

/**
 * GET /api/products/[id]/size-prices
 * Returns all school-specific size variants & master default variants for one product,
 * without duplicating products or altering any stock.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;
  const { id } = await params;

  const db = dbClientForUser();

  const [{ data: product, error: pErr }, { data: schoolVariants }, { data: masterVariants }, { data: schoolAssignments }] =
    await Promise.all([
      db.from("products").select("id, name, sku_prefix, size_format, default_color, cost_price, season_id, min_stock_level").eq("id", id).maybeSingle(),
      db
        .from("school_product_variants")
        .select(
          "id, school_id, school_product_id, product_id, sku, size_label, color, selling_price, cost_price, sort_order, is_active, school:schools(id, name, code), stock(quantity)"
        )
        .eq("product_id", id)
        .order("sort_order", { ascending: true })
        .order("size_label", { ascending: true }),
      db
        .from("product_variants")
        .select("id, size_label, color, sku, default_selling_price, cost_price, sort_order, is_active")
        .eq("product_id", id)
        .order("sort_order", { ascending: true })
        .order("size_label", { ascending: true }),
      db
        .from("school_products")
        .select("id, school_id, season_id, custom_color, is_active, school:schools(id, name, code)")
        .eq("product_id", id),
    ]);

  if (pErr || !product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  return NextResponse.json({
    product,
    school_assignments: schoolAssignments ?? [],
    school_variants: schoolVariants ?? [],
    master_variants: masterVariants ?? [],
  });
}

/**
 * PATCH /api/products/[id]/size-prices
 * Updates ONLY the single selected size's selling_price (and optional cost_price).
 * NEVER modifies other sizes, stock quantities, or past invoices!
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;
  const { id: productId } = await params;

  const parsed = patchSizePriceSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const payload = parsed.data;

  const { data: product } = await db
    .from("products")
    .select("id, name, sku_prefix, default_color, cost_price, min_stock_level, season_id")
    .eq("id", productId)
    .maybeSingle();

  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  // Case 1: Update an existing school_product_variant by ID (strictly single size!)
  if (payload.school_product_variant_id) {
    const { data: prev } = await db
      .from("school_product_variants")
      .select("*")
      .eq("id", payload.school_product_variant_id)
      .eq("product_id", productId)
      .maybeSingle();

    if (!prev) {
      return NextResponse.json({ error: "Selected size variant not found." }, { status: 404 });
    }

    const updateFields: Record<string, unknown> = {
      selling_price: payload.selling_price,
    };
    if (payload.cost_price !== undefined) {
      updateFields.cost_price = payload.cost_price;
    }

    const { data: updated, error } = await db
      .from("school_product_variants")
      .update(updateFields)
      .eq("id", prev.id)
      .select("*, school:schools(id, name, code)")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await db.from("audit_logs").insert({
      actor_id: user.id,
      actor_name: user.profile.full_name,
      actor_role: "admin",
      action_type: "PRICE_CHANGED",
      entity_type: "school_product_variant",
      entity_id: updated.id,
      previous_value: { size: prev.size_label, selling_price: prev.selling_price, cost_price: prev.cost_price },
      new_value: { size: updated.size_label, selling_price: updated.selling_price, cost_price: updated.cost_price },
      reason: `Updated Size ${updated.size_label} price for ${product.name}`,
    });

    return NextResponse.json({ variant: updated, scope: "school" });
  }

  // Case 2: School selected, variant for this size doesn't exist yet → create ONLY this size (stock = 0)
  if (payload.school_id) {
    const [{ data: school }, { data: sp }, { data: godown }] = await Promise.all([
      db.from("schools").select("id, name, code").eq("id", payload.school_id).maybeSingle(),
      db
        .from("school_products")
        .select("id, season_id, custom_color")
        .eq("school_id", payload.school_id)
        .eq("product_id", productId)
        .maybeSingle(),
      db.from("godowns").select("id").eq("is_default", true).eq("is_active", true).limit(1).maybeSingle(),
    ]);

    if (!school || !sp) {
      return NextResponse.json({ error: "Product is not assigned to this school." }, { status: 404 });
    }

    const color = payload.color || sp.custom_color || product.default_color || "Standard";
    const sku = `${school.code}-${product.sku_prefix}-${slugCode(payload.size_label, 10)}-${slugCode(color, 6)}`;

    const { data: saved, error } = await db
      .from("school_product_variants")
      .upsert(
        {
          school_id: school.id,
          school_product_id: sp.id,
          product_id: productId,
          season_id: sp.season_id ?? product.season_id,
          sku,
          size_label: payload.size_label,
          color,
          selling_price: payload.selling_price,
          cost_price: payload.cost_price ?? product.cost_price ?? 0,
          min_stock_level: product.min_stock_level ?? 5,
          numeric_size: /^\d+$/.test(payload.size_label) ? Number(payload.size_label) : null,
          is_active: true,
        },
        { onConflict: "school_id,product_id,size_label,color" }
      )
      .select("*, school:schools(id, name, code)")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    if (godown) {
      await db.from("stock").upsert(
        { godown_id: godown.id, school_product_variant_id: saved.id, quantity: 0, reserved_quantity: 0, damaged_quantity: 0 },
        { onConflict: "godown_id,school_product_variant_id", ignoreDuplicates: true }
      );
    }

    await db.from("audit_logs").insert({
      actor_id: user.id,
      actor_name: user.profile.full_name,
      actor_role: "admin",
      action_type: "PRICE_CHANGED",
      entity_type: "school_product_variant",
      entity_id: saved.id,
      new_value: { size: saved.size_label, selling_price: saved.selling_price, school: school.name },
    });

    return NextResponse.json({ variant: saved, scope: "school" });
  }

  // Case 3: Master Product default price for a single size (product_variants)
  const color = payload.color || product.default_color || "Standard";
  const sku = `${product.sku_prefix}-${slugCode(payload.size_label, 10)}-${slugCode(color, 6)}`;

  const { data: prevMaster } = await db
    .from("product_variants")
    .select("*")
    .eq("product_id", productId)
    .eq("size_label", payload.size_label)
    .eq("color", color)
    .maybeSingle();

  const { data: savedMaster, error: mErr } = await db
    .from("product_variants")
    .upsert(
      {
        product_id: productId,
        size_label: payload.size_label,
        color,
        sku,
        default_selling_price: payload.selling_price,
        cost_price: payload.cost_price ?? product.cost_price ?? 0,
        min_stock_level: product.min_stock_level ?? 5,
        is_active: true,
      },
      { onConflict: "product_id,size_label,color" }
    )
    .select("*")
    .single();

  if (mErr) return NextResponse.json({ error: mErr.message }, { status: 400 });

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type: "PRICE_CHANGED",
    entity_type: "product_variant",
    entity_id: savedMaster.id,
    previous_value: prevMaster ? { size: prevMaster.size_label, default_selling_price: prevMaster.default_selling_price } : null,
    new_value: { size: savedMaster.size_label, default_selling_price: savedMaster.default_selling_price },
  });

  return NextResponse.json({ variant: savedMaster, scope: "master" });
}
