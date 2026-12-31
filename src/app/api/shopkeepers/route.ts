import { NextResponse } from "next/server";
import { z } from "zod";
import { dbClientForUser, requireAuth } from "@/lib/auth";
import { generateInternalShopkeeperIdentity } from "@/lib/admin-otp";

const loginIdSchema = z
  .string()
  .trim()
  .min(3, "Login ID must be at least 3 characters")
  .max(40, "Login ID must be at most 40 characters")
  .regex(/^[a-zA-Z0-9._-]+$/, "Login ID may only contain letters, numbers, dot, underscore, and hyphen");

const createShopkeeperSchema = z
  .object({
    full_name: z.string().trim().min(2, "Full name is required").max(120),
    username: loginIdSchema,
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirm_password: z.string().optional(),
    phone: z.string().trim().optional().nullable(),
    is_active: z.boolean().optional(),
    can_apply_discount: z.boolean().optional(),
    can_edit_price: z.boolean().optional(),
    can_approve_returns: z.boolean().optional(),
    notes: z.string().trim().optional().nullable(),
  })
  .refine((d) => !d.confirm_password || d.password === d.confirm_password, {
    message: "Password and Confirm Password must match",
    path: ["confirm_password"],
  });

const updateShopkeeperSchema = z
  .object({
    id: z.string().uuid(),
    full_name: z.string().trim().min(2).max(120).optional(),
    username: loginIdSchema.optional(),
    phone: z.string().trim().optional().nullable(),
    is_active: z.boolean().optional(),
    can_apply_discount: z.boolean().optional(),
    can_edit_price: z.boolean().optional(),
    can_approve_returns: z.boolean().optional(),
    new_password: z.string().min(8, "Password must be at least 8 characters").optional(),
    confirm_password: z.string().optional(),
    notes: z.string().trim().optional().nullable(),
  })
  .refine((d) => !d.new_password || !d.confirm_password || d.new_password === d.confirm_password, {
    message: "New Password and Confirm Password must match",
    path: ["confirm_password"],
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

  const [{ data: profiles, error }, { data: salesRows }] = await Promise.all([
    db
      .from("profiles")
      .select("id, username, full_name, phone, is_active, can_apply_discount, can_edit_price, can_approve_returns, notes, last_login_at, created_at, updated_at")
      .in("id", ids)
      .order("created_at", { ascending: false }),
    db
      .from("sales")
      .select("shopkeeper_id, grand_total, sale_status")
      .in("shopkeeper_id", ids),
  ]);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const statsMap = new Map<string, { total_bills: number; total_revenue: number }>();
  for (const s of (salesRows ?? []) as Array<{ shopkeeper_id: string; grand_total: number; sale_status: string }>) {
    if (s.sale_status === "CANCELLED") continue;
    const curr = statsMap.get(s.shopkeeper_id) ?? { total_bills: 0, total_revenue: 0 };
    curr.total_bills += 1;
    curr.total_revenue += Number(s.grand_total || 0);
    statsMap.set(s.shopkeeper_id, curr);
  }

  const enriched = (profiles ?? []).map((p) => ({
    ...p,
    stats: statsMap.get(p.id) ?? { total_bills: 0, total_revenue: 0 },
  }));

  return NextResponse.json({ shopkeepers: enriched });
}

export async function POST(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const parsed = createShopkeeperSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const db = dbClientForUser();
  const normalizedLoginId = parsed.data.username.trim().toLowerCase();

  // Check uniqueness across BOTH shopkeeper_auth_map and profiles
  const [{ data: existingMap }, { data: existingProf }] = await Promise.all([
    db.from("shopkeeper_auth_map").select("id").eq("normalized_login_id", normalizedLoginId).maybeSingle(),
    db.from("profiles").select("id").ilike("username", normalizedLoginId).maybeSingle(),
  ]);

  if (existingMap || existingProf) {
    return NextResponse.json(
      { error: `Login ID "${normalizedLoginId}" is already in use. Choose a unique ID.` },
      { status: 409 }
    );
  }

  // Non-guessable internal identity (never derived from Login ID, never exposed!)
  const internalAuthIdentity = generateInternalShopkeeperIdentity();

  const { data: created, error: authErr } = await db.auth.admin.createUser({
    email: internalAuthIdentity,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: {
      full_name: parsed.data.full_name,
    },
  });

  if (authErr || !created.user) {
    return NextResponse.json({ error: authErr?.message || "Failed to create Shopkeeper auth account." }, { status: 400 });
  }

  const userId = created.user.id;
  const active = parsed.data.is_active ?? true;

  const { data: profile, error: profErr } = await db
    .from("profiles")
    .insert({
      id: userId,
      username: normalizedLoginId,
      email: internalAuthIdentity,
      full_name: parsed.data.full_name,
      phone: parsed.data.phone || null,
      is_active: active,
      can_apply_discount: parsed.data.can_apply_discount ?? false,
      can_edit_price: parsed.data.can_edit_price ?? false,
      can_approve_returns: parsed.data.can_approve_returns ?? false,
      notes: parsed.data.notes || null,
    })
    .select("id, username, full_name, phone, is_active, can_apply_discount, can_edit_price, can_approve_returns, notes, last_login_at, created_at, updated_at")
    .single();

  if (profErr) {
    await db.auth.admin.deleteUser(userId);
    return NextResponse.json({ error: profErr.message }, { status: 400 });
  }

  const { error: mapErr } = await db.from("shopkeeper_auth_map").insert({
    user_id: userId,
    normalized_login_id: normalizedLoginId,
    internal_auth_identity: internalAuthIdentity,
  });

  if (mapErr) {
    await db.auth.admin.deleteUser(userId);
    return NextResponse.json(
      { error: "Failed to save Login ID mapping. Ensure migration 005 has been run." },
      { status: 500 }
    );
  }

  await db.from("user_roles").insert({
    user_id: userId,
    role: "shopkeeper",
    is_active: active,
    granted_by: user.id,
  });

  await db.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: user.profile.full_name,
    actor_role: "admin",
    action_type: "SHOPKEEPER_CREATED",
    entity_type: "profile",
    entity_id: userId,
    new_value: { login_id: normalizedLoginId, full_name: parsed.data.full_name, is_active: active },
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
  const { id, new_password, confirm_password: _confirm, username, ...updates } = parsed.data;
  void _confirm;

  const { data: prev } = await db.from("profiles").select("*").eq("id", id).maybeSingle();
  if (!prev) return NextResponse.json({ error: "Shopkeeper not found." }, { status: 404 });

  const profilePatch: Record<string, unknown> = { ...updates };

  // Handle Login ID update atomically
  if (username) {
    const newLoginId = username.trim().toLowerCase();
    if (newLoginId !== (prev.username ?? "").toLowerCase()) {
      const [{ data: takenMap }, { data: takenProf }] = await Promise.all([
        db.from("shopkeeper_auth_map").select("user_id").eq("normalized_login_id", newLoginId).neq("user_id", id).maybeSingle(),
        db.from("profiles").select("id").ilike("username", newLoginId).neq("id", id).maybeSingle(),
      ]);
      if (takenMap || takenProf) {
        return NextResponse.json({ error: `Login ID "${newLoginId}" is already taken.` }, { status: 409 });
      }
      profilePatch.username = newLoginId;
      await db
        .from("shopkeeper_auth_map")
        .upsert(
          {
            user_id: id,
            normalized_login_id: newLoginId,
            internal_auth_identity: prev.email,
          },
          { onConflict: "user_id" }
        );
    }
  }

  if (new_password) {
    const { error: pwErr } = await db.auth.admin.updateUserById(id, { password: new_password });
    if (pwErr) return NextResponse.json({ error: pwErr.message }, { status: 400 });
  }

  const { data, error } = await db
    .from("profiles")
    .update(profilePatch)
    .eq("id", id)
    .select("id, username, full_name, phone, is_active, can_apply_discount, can_edit_price, can_approve_returns, notes, last_login_at, created_at, updated_at")
    .single();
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
    action_type: new_password
      ? "SHOPKEEPER_PASSWORD_RESET"
      : username && username.toLowerCase() !== (prev.username ?? "").toLowerCase()
      ? "SHOPKEEPER_LOGIN_ID_UPDATED"
      : "SHOPKEEPER_UPDATED",
    entity_type: "profile",
    entity_id: id,
    previous_value: {
      login_id: prev.username,
      is_active: prev.is_active,
      can_apply_discount: prev.can_apply_discount,
      can_edit_price: prev.can_edit_price,
      can_approve_returns: prev.can_approve_returns,
    },
    new_value: {
      login_id: data.username,
      is_active: data.is_active,
      can_apply_discount: data.can_apply_discount,
      can_edit_price: data.can_edit_price,
      can_approve_returns: data.can_approve_returns,
      password_reset: Boolean(new_password),
    },
  });

  return NextResponse.json({ shopkeeper: data });
}
