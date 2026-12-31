import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseConfigIssues, isSupabaseConfigured } from "@/lib/env";

const loginSchema = z.object({
  login_id: z.string().trim().min(2, "Enter your Login ID").max(60),
  password: z.string().min(1, "Enter your password"),
});

// Generic response so we NEVER reveal whether a specific Login ID exists
const GENERIC_ERROR = "Invalid Login ID or password.";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    const issues = getSupabaseConfigIssues().filter((i) => !i.includes("service_role"));
    return NextResponse.json(
      {
        error: `Supabase environment variables are missing or invalid (${issues.join(", ")}). Update them in Vercel Settings → Environment Variables and redeploy.`,
      },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const normalizedInput = {
      login_id: body.login_id ?? body.username ?? "",
      password: body.password ?? "",
    };
    const parsed = loginSchema.safeParse(normalizedInput);
    if (!parsed.success) {
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 400 });
    }

    const normalizedLoginId = parsed.data.login_id.trim().toLowerCase();

    const adminClient = createSupabaseAdminClient();
    const supabase = await createSupabaseServerClient();
    if (!supabase || !adminClient) {
      return NextResponse.json({ error: "Authentication service unavailable." }, { status: 503 });
    }

    // Look up protected shopkeeper_auth_map (never expose internal identity to client)
    const { data: mapping } = await adminClient
      .from("shopkeeper_auth_map")
      .select("user_id, internal_auth_identity")
      .eq("normalized_login_id", normalizedLoginId)
      .maybeSingle();

    if (!mapping) {
      // Fallback check for any legacy profile created before migration 005
      const { data: legacy } = await adminClient
        .from("profiles")
        .select("id, email")
        .ilike("username", normalizedLoginId)
        .maybeSingle();

      if (!legacy?.email) {
        return NextResponse.json({ error: GENERIC_ERROR }, { status: 401 });
      }

      const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email: legacy.email,
        password: parsed.data.password,
      });
      if (authErr || !authData.user) {
        return NextResponse.json({ error: GENERIC_ERROR }, { status: 401 });
      }

      const { data: roleRow } = await adminClient
        .from("user_roles")
        .select("role, is_active")
        .eq("user_id", authData.user.id)
        .eq("role", "shopkeeper")
        .eq("is_active", true)
        .maybeSingle();
      const { data: prof } = await adminClient
        .from("profiles")
        .select("is_active, full_name")
        .eq("id", authData.user.id)
        .maybeSingle();

      if (!roleRow || !prof?.is_active) {
        await supabase.auth.signOut();
        return NextResponse.json(
          { error: "This account is inactive. Please contact the Store Admin." },
          { status: 403 }
        );
      }

      await adminClient
        .from("profiles")
        .update({ last_login_at: new Date().toISOString() })
        .eq("id", authData.user.id);

      return NextResponse.json({ ok: true, redirectTo: "/shopkeeper/dashboard" });
    }

    // Authenticate securely via Supabase Auth using non-guessable internal identity
    const { data, error } = await supabase.auth.signInWithPassword({
      email: mapping.internal_auth_identity,
      password: parsed.data.password,
    });

    if (error || !data.user) {
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 401 });
    }

    const { data: roleRow } = await adminClient
      .from("user_roles")
      .select("role, is_active")
      .eq("user_id", data.user.id)
      .eq("role", "shopkeeper")
      .eq("is_active", true)
      .maybeSingle();

    const { data: prof } = await adminClient
      .from("profiles")
      .select("is_active, full_name")
      .eq("id", data.user.id)
      .maybeSingle();

    if (!roleRow || !prof?.is_active) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: "This account is inactive. Please contact the Store Admin." },
        { status: 403 }
      );
    }

    await adminClient
      .from("profiles")
      .update({ last_login_at: new Date().toISOString() })
      .eq("id", data.user.id);

    await adminClient.from("audit_logs").insert({
      actor_id: data.user.id,
      actor_name: prof.full_name,
      actor_role: "shopkeeper",
      action_type: "SHOPKEEPER_LOGIN",
      entity_type: "auth",
      entity_id: data.user.id,
      new_value: { login_id: normalizedLoginId },
    });

    return NextResponse.json({ ok: true, redirectTo: "/shopkeeper/dashboard" });
  } catch (err) {
    console.error("Shopkeeper login error:", err);
    return NextResponse.json({ error: "Unexpected error during login." }, { status: 500 });
  }
}
