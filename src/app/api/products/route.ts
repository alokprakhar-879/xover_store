import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";

const productSchema = z.object({
  name: z.string().trim().max(160).optional().nullable(),
  sku_prefix: z.string().trim().max(40).optional().nullable(),
  season_id: z.string().uuid().optional().nullable(),
  category_id: z.string().uuid().optional().nullable(),
  description: z.string().trim().optional().nullable(),
  image_url: z.string().trim().optional().nullable(),
  default_color: z.string().trim().optional().nullable(),
  size_format: z.enum(["NUMERIC", "ALPHA", "FREE", "CUSTOM"]).optional(),
  cost_price: z.number().min(0).optional(),
  min_stock_level: z.number().int().min(0).optional(),
  tax_rate: z.number().min(0).max(100).optional(),
  is_active: z.boolean().optional(),
});

export async function GET() {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const db = dbClientForUser();
  const selectCols =
    user.role === "admin"
      ? "*, season:seasons(id,name,code), category:categories(id,name,code)"
      : "id,name,sku_prefix,season_id,category_id,description,image_url,default_color,size_format,min_stock_level,tax_rate,is_active,created_at,season:seasons(id,name,code),category:categories(id,name,code)";

  let query = db.from("products").select(selectCols).order("name", { ascending: true });
  if (user.role === "shopkeeper") query = query.eq("is_active", true);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ products: data ?? [] });
}

export async function POST(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const parsed = productSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  const db = dbClientForUser();
  let finalName = (parsed.data.name || "").trim();
  let finalSku = (parsed.data.sku_prefix || "").trim().toUpperCase();

  // Auto-derive Product Name & unique SKU Prefix from Category (+ Season) when omitted
  if (!finalName || !finalSku) {
    if (!parsed.data.category_id) {
      return NextResponse.json(
        { error: "Select a Category (or enter a Product Name)." },
        { status: 400 }
      );
    }

    const [{ data: cat }, { data: season }] = await Promise.all([
      db.from("categories").select("name, code").eq("id", parsed.data.category_id).maybeSingle(),
      parsed.data.season_id
        ? db.from("seasons").select("name, code").eq("id", parsed.data.season_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    if (!cat) {
      return NextResponse.json({ error: "Selected category not found." }, { status: 400 });
    }

    if (!finalName) {
      finalName = cat.name;
    }

    if (!finalSku) {
      const seasonPart = season?.code ? `${season.code.slice(0, 6)}-` : "";
      const baseSku = `${seasonPart}${cat.code}`
        .toUpperCase()
        .replace(/[^A-Z0-9-]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 32);

      finalSku = baseSku;
      let suffix = 2;
      while (true) {
        const { data: exists } = await db
          .from("products")
          .select("id")
          .eq("sku_prefix", finalSku)
          .maybeSingle();
        if (!exists) break;
        finalSku = `${baseSku.slice(0, 28)}-${suffix}`;
        suffix += 1;
      }
    }
  }

  const { data, error } = await db
    .from("products")
    .insert({
      ...parsed.data,
      name: finalName,
      sku_prefix: finalSku,
      size_format: parsed.data.size_format ?? "NUMERIC",
      cost_price: parsed.data.cost_price ?? 0,
      min_stock_level: parsed.data.min_stock_level ?? 5,
      tax_rate: parsed.data.tax_rate ?? 0,
      is_active: parsed.data.is_active ?? true,
      created_by: user.id,
    })
    .select("*, season:seasons(id,name,code), category:categories(id,name,code)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type: "PRODUCT_CREATED",
    entity_type: "product",
    entity_id: data.id,
    new_value: data,
  });

  return NextResponse.json({ product: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const body = await request.json();
  const parsed = productSchema.partial().extend({ id: z.string().uuid() }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  const { id, ...rest } = parsed.data;
  const updates: Record<string, unknown> = { ...rest };
  if (typeof rest.sku_prefix === "string" && rest.sku_prefix.trim()) {
    updates.sku_prefix = rest.sku_prefix.trim().toUpperCase();
  } else {
    delete updates.sku_prefix;
  }
  if (typeof rest.name === "string" && rest.name.trim()) {
    updates.name = rest.name.trim();
  } else {
    delete updates.name;
  }

  const db = dbClientForUser();
  const { data: prev } = await db.from("products").select("*").eq("id", id).maybeSingle();
  const { data, error } = await db
    .from("products")
    .update(updates)
    .eq("id", id)
    .select("*, season:seasons(id,name,code), category:categories(id,name,code)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type: "PRODUCT_UPDATED",
    entity_type: "product",
    entity_id: id,
    previous_value: prev,
    new_value: data,
  });

  return NextResponse.json({ product: data });
}
