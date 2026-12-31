import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { usernameToSyntheticEmail } from "@/lib/env";

const createShopkeeperSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, "Username may only contain letters, numbers, dot, underscore, hyphen"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  phone: z.string().trim().optional().nullable(),
  can_apply_discount: z.boolean().optional(),
  can_edit_price: z.boolean().optional(),
  can_approve_returns: z.boolean().optional(),
  notes: z.string().trim().optional().nullable(),
});

const updateShopkeeperSchema = z.object({
  id: z.string().uuid(),
  full_name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().optional().nullable(),
  is_active: z.boolean().optional(),
  can_apply_discount: z.boolean().optional(),
  can_edit_price: z.boolean().optional(),
  can_approve_returns: z.boolean().optional(),
  new_password: z.string().min(6).optional(),
  notes: z.string().trim().optional().nullable(),
});

export async function GET() {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const db = dbClientForUser();
  const { data: roleRows, error: rErr } = await db
    .from("user_roles")
    .select("user_id, role, is_active")
    .eq("role", "shopkeeper");

  if (rErr) return NextResponse.json({ error: rErr.message }, { status: 500 });
  const ids = (roleRows ?? []).map((r) => r.user_id);
  if (ids.length === 0) return NextResponse.json({ shopkeepers: [] });

  const { data: profiles, error } = await db
    .from("profiles")
    .select("*")
    .in("id", ids)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ shopkeepers: profiles ?? [] });
}

export async function POST(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const parsed = createShopkeeperSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const username = parsed.data.username.toLowerCase();
  const email = usernameToSyntheticEmail(username);

  const { data: existing } = await db
    .from("profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();
  if (existing) {
    return NextResponse.json({ error: "That Login ID / Username already exists." }, { status: 409 });
  }

  const { data: created, error: authErr } = await db.auth.admin.createUser({
    email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: {
      full_name: parsed.data.full_name,
      username,
      role: "shopkeeper",
    },
  });

  if (authErr || !created.user) {
    return NextResponse.json({ error: authErr?.message || "Failed to create account." }, { status: 400 });
  }

  const userId = created.user.id;

  const { data: profile, error: profErr } = await db
    .from("profiles")
    .insert({
      id: userId,
      username,
      email,
      full_name: parsed.data.full_name,
      phone: parsed.data.phone || null,
      is_active: true,
      can_apply_discount: parsed.data.can_apply_discount ?? false,
      can_edit_price: parsed.data.can_edit_price ?? false,
      can_approve_returns: parsed.data.can_approve_returns ?? false,
      notes: parsed.data.notes || null,
    })
    .select("*")
    .single();

  if (profErr) {
    await db.auth.admin.deleteUser(userId);
    return NextResponse.json({ error: profErr.message }, { status: 400 });
  }

  await db.from("user_roles").insert({
    user_id: userId,
    role: "shopkeeper",
    is_active: true,
    granted_by: user.id,
  });

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type: "SHOPKEEPER_CREATED",
    entity_type: "profile",
    entity_id: userId,
    new_value: { username, full_name: parsed.data.full_name },
  });

  return NextResponse.json({ shopkeeper: profile }, { status: 201 });
}

export async function PATCH(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const parsed = updateShopkeeperSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const { id, new_password, ...updates } = parsed.data;

  const { data: prev } = await db.from("profiles").select("*").eq("id", id).maybeSingle();
  if (!prev) return NextResponse.json({ error: "Shopkeeper not found." }, { status: 404 });

  if (new_password) {
    const { error: pwErr } = await db.auth.admin.updateUserById(id, { password: new_password });
    if (pwErr) return NextResponse.json({ error: pwErr.message }, { status: 400 });
  }

  const { data, error } = await db.from("profiles").update(updates).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (updates.is_active !== undefined) {
    await db
      .from("user_roles")
      .update({ is_active: updates.is_active })
      .eq("user_id", id)
      .eq("role", "shopkeeper");
  }

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type: new_password ? "SHOPKEEPER_PASSWORD_RESET" : "SHOPKEEPER_UPDATED",
    entity_type: "profile",
    entity_id: id,
    previous_value: {
      is_active: prev.is_active,
      can_apply_discount: prev.can_apply_discount,
      can_edit_price: prev.can_edit_price,
      can_approve_returns: prev.can_approve_returns,
    },
    new_value: {
      is_active: data.is_active,
      can_apply_discount: data.can_apply_discount,
      can_edit_price: data.can_edit_price,
      can_approve_returns: data.can_approve_returns,
      password_reset: Boolean(new_password),
    },
  });

  return NextResponse.json({ shopkeeper: data });
}
