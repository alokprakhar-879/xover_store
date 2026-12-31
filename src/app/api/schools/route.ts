import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";

const schoolSchema = z.object({
  name: z.string().trim().min(2, "School name is required").max(160),
  code: z.string().trim().min(2, "School code is required").max(40),
  address: z.string().trim().optional().nullable(),
  contact_person: z.string().trim().optional().nullable(),
  contact_number: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
  is_active: z.boolean().optional(),
});

export async function GET(request: Request) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  const activeOnly = searchParams.get("active") === "true" || user.role === "shopkeeper";

  const db = dbClientForUser();
  let query = db.from("schools").select("*").order("name", { ascending: true });
  if (activeOnly) query = query.eq("is_active", true);
  if (q) query = query.or(`name.ilike.%${q}%,code.ilike.%${q}%`);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ schools: data ?? [] });
}

export async function POST(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const body = await request.json();
  const parsed = schoolSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const { data, error } = await db
    .from("schools")
    .insert({
      ...parsed.data,
      code: parsed.data.code.toUpperCase(),
      is_active: parsed.data.is_active ?? true,
      created_by: user.id,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type: "SCHOOL_CREATED",
    entity_type: "school",
    entity_id: data.id,
    new_value: data,
  });

  return NextResponse.json({ school: data }, { status: 201 });
}
