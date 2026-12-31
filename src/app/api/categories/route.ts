import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { slugCode } from "@/lib/utils";

const categorySchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(40),
  description: z.string().trim().optional().nullable(),
  sort_order: z.number().int().optional(),
  is_active: z.boolean().optional(),
  size_format: z.enum(["NUMERIC", "ALPHA", "FREE", "CUSTOM"]).optional(),
});

export async function GET(request: Request) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const { searchParams } = new URL(request.url);
  const activeOnly = searchParams.get("active") === "true" || user.role === "shopkeeper";

  const db = dbClientForUser();
  let query = db.from("categories").select("*").order("sort_order", { ascending: true }).order("name");
  if (activeOnly) query = query.eq("is_active", true);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ categories: data ?? [] });
}

/**
 * POST /api/categories
 * Creates the category AND automatically ensures a Master Product exists for it
 * so it immediately appears in Manage Products & Manage Schools → Assign Products!
 */
export async function POST(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const parsed = categorySchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  const db = dbClientForUser();
  const catCode = slugCode(parsed.data.code || parsed.data.name, 32).replace(/-/g, "_");

  const { data, error } = await db
    .from("categories")
    .insert({
      name: parsed.data.name,
      code: catCode,
      description: parsed.data.description ?? null,
      sort_order: parsed.data.sort_order ?? 20,
      is_active: parsed.data.is_active ?? true,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // Automatically create matching Master Product if none exists for this category yet
  const { data: existingProd } = await db
    .from("products")
    .select("id")
    .eq("category_id", data.id)
    .limit(1)
    .maybeSingle();

  let autoProduct = null;
  if (!existingProd) {
    const baseSku = slugCode(catCode, 24) || "ITEM";
    let sku = baseSku;
    let suffix = 2;
    while (true) {
      const { data: taken } = await db.from("products").select("id").eq("sku_prefix", sku).maybeSingle();
      if (!taken) break;
      sku = `${baseSku.slice(0, 20)}-${suffix++}`;
    }

    const { data: createdProd } = await db
      .from("products")
      .insert({
        name: data.name,
        sku_prefix: sku,
        category_id: data.id,
        description: data.description,
        default_color: "Standard",
        size_format: parsed.data.size_format ?? "NUMERIC",
        cost_price: 0,
        min_stock_level: 5,
        tax_rate: 0,
        is_active: data.is_active,
        created_by: user.id,
      })
      .select("id, name, sku_prefix")
      .maybeSingle();
    autoProduct = createdProd;
  }

  return NextResponse.json({ category: data, product: autoProduct }, { status: 201 });
}

export async function PATCH(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const body = await request.json();
  const schema = categorySchema.partial().extend({ id: z.string().uuid() });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  const { id, ...rest } = parsed.data;
  if (rest.code) rest.code = slugCode(rest.code, 32).replace(/-/g, "_");

  const db = dbClientForUser();
  const { data, error } = await db.from("categories").update(rest).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ category: data });
}
