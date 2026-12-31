import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";

const batchAssignSchema = z.object({
  school_id: z.string().uuid(),
  product_ids: z.array(z.string().uuid()).min(1, "Select at least one product to assign."),
});

const toggleAssignSchema = z.object({
  school_product_id: z.string().uuid(),
  is_active: z.boolean(),
});

/**
 * POST /api/school-catalogue/assign
 * Batch-assigns existing Master Catalogue products to a school without duplicating products
 * or overwriting existing size/price configurations.
 */
export async function POST(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const parsed = batchAssignSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const { school_id, product_ids } = parsed.data;
  const db = dbClientForUser();

  const { data: school } = await db.from("schools").select("id, name").eq("id", school_id).maybeSingle();
  if (!school) return NextResponse.json({ error: "School not found." }, { status: 404 });

  const { data: products, error: pErr } = await db
    .from("products")
    .select("id, season_id, default_color, name")
    .in("id", product_ids);
  if (pErr) return NextResponse.json({ error: pErr.message }, { status: 500 });

  // Skip already-assigned products so their configured sizes/prices are preserved untouched
  const { data: existing } = await db
    .from("school_products")
    .select("product_id")
    .eq("school_id", school_id)
    .in("product_id", product_ids);
  const alreadySet = new Set((existing ?? []).map((e) => e.product_id));

  const toInsert = (products ?? [])
    .filter((p) => !alreadySet.has(p.id))
    .map((p) => ({
      school_id,
      product_id: p.id,
      season_id: p.season_id,
      custom_color: p.default_color || "Standard",
      is_active: true,
    }));

  if (toInsert.length > 0) {
    const { error: iErr } = await db.from("school_products").insert(toInsert);
    if (iErr) return NextResponse.json({ error: iErr.message }, { status: 400 });

    await db.from("audit_logs").insert({
      actor_id: user.id,
      actor_name: user.profile.full_name,
      actor_role: "admin",
      action_type: "SCHOOL_PRODUCTS_ASSIGNED",
      entity_type: "school",
      entity_id: school_id,
      new_value: { added_count: toInsert.length, product_ids: toInsert.map((t) => t.product_id) },
    });
  }

  return NextResponse.json(
    {
      assigned_count: toInsert.length,
      skipped_count: alreadySet.size,
      school_name: school.name,
    },
    { status: 201 }
  );
}

/**
 * PATCH /api/school-catalogue/assign — Activate or deactivate a school product assignment
 */
export async function PATCH(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const parsed = toggleAssignSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const { data, error } = await db
    .from("school_products")
    .update({ is_active: parsed.data.is_active })
    .eq("id", parsed.data.school_product_id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type: parsed.data.is_active ? "SCHOOL_PRODUCT_ACTIVATED" : "SCHOOL_PRODUCT_DEACTIVATED",
    entity_type: "school_product",
    entity_id: parsed.data.school_product_id,
    new_value: { is_active: parsed.data.is_active },
  });

  return NextResponse.json({ school_product: data });
}

/**
 * DELETE /api/school-catalogue/assign?id=<school_product_id>
 * Never deletes the Master Product! Soft-deactivates if historical sales reference any variant.
 */
export async function DELETE(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing school_product_id." }, { status: 400 });

  const db = dbClientForUser();
  const { data: variants } = await db
    .from("school_product_variants")
    .select("id")
    .eq("school_product_id", id);
  const variantIds = (variants ?? []).map((v) => v.id);

  let hasSales = false;
  if (variantIds.length > 0) {
    const { count } = await db
      .from("sale_items")
      .select("id", { count: "exact", head: true })
      .in("school_product_variant_id", variantIds);
    hasSales = (count ?? 0) > 0;
  }

  if (hasSales) {
    await db.from("school_products").update({ is_active: false }).eq("id", id);
    await db.from("school_product_variants").update({ is_active: false }).eq("school_product_id", id);
    return NextResponse.json({ removed: false, deactivated: true, message: "Assignment deactivated to preserve historical invoices." });
  }

  const { error } = await db.from("school_products").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type: "SCHOOL_PRODUCT_REMOVED",
    entity_type: "school_product",
    entity_id: id,
  });

  return NextResponse.json({ removed: true });
}
