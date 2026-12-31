import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";

const updateSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  code: z.string().trim().min(2).max(40).optional(),
  address: z.string().trim().optional().nullable(),
  contact_person: z.string().trim().optional().nullable(),
  contact_number: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
  is_active: z.boolean().optional(),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, response } = await requireAuth(["admin", "shopkeeper"]);
  if (response || !user) return response!;
  const { id } = await params;

  const db = dbClientForUser();
  const { data: school, error } = await db.from("schools").select("*").eq("id", id).maybeSingle();
  if (error || !school) return NextResponse.json({ error: "School not found" }, { status: 404 });
  if (user.role === "shopkeeper" && !school.is_active) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({ school });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;
  const { id } = await params;

  const body = await request.json();
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const { data: prev } = await db.from("schools").select("*").eq("id", id).maybeSingle();
  if (!prev) return NextResponse.json({ error: "School not found" }, { status: 404 });

  const payload = { ...parsed.data };
  if (payload.code) payload.code = payload.code.toUpperCase();

  const { data, error } = await db.from("schools").update(payload).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type: "SCHOOL_UPDATED",
    entity_type: "school",
    entity_id: id,
    previous_value: prev,
    new_value: data,
  });

  return NextResponse.json({ school: data });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;
  const { id } = await params;

  const db = dbClientForUser();
  // Soft deactivate if sales reference this school; otherwise allow delete
  const { count } = await db.from("sales").select("id", { count: "exact", head: true }).eq("school_id", id);
  if ((count ?? 0) > 0) {
    const { data, error } = await db
      .from("schools")
      .update({ is_active: false })
      .eq("id", id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ school: data, deactivated: true });
  }

  const { error } = await db.from("schools").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ deleted: true });
}
