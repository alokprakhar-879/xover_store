import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getAllowedAdminEmails,
  getSupabaseConfigIssues,
  isSupabaseConfigured,
  usernameToSyntheticEmail,
} from "@/lib/env";

const loginSchema = z.object({
  username: z.string().trim().min(2, "Enter a valid Login ID").max(80),
  password: z.string().min(4, "Enter your password"),
});

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    const issues = getSupabaseConfigIssues().filter((i) => !i.includes("service_role"));
    return NextResponse.json(
      {
        error: `Supabase environment variables are missing or invalid (${issues.join(", ")}). Update them in Vercel Settings → Environment Variables and click Redeploy.`,
      },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid credentials." },
        { status: 400 }
      );
    }

    const rawId = parsed.data.username.toLowerCase();
    const allowedAdmins = getAllowedAdminEmails();
    if (rawId.includes("@") && (allowedAdmins.includes(rawId) || rawId.endsWith("@gmail.com"))) {
      return NextResponse.json(
        {
          error:
            "This looks like an email / Admin account. Admin signs in with Google on the Admin Portal (/login/admin). Shopkeepers use the Login ID created by Admin (e.g. counter1).",
        },
        { status: 400 }
      );
    }

    const username = rawId;
    const adminClient = createSupabaseAdminClient();
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ error: "Auth service unavailable." }, { status: 503 });
    }

    let authEmail = usernameToSyntheticEmail(username);
    if (adminClient) {
      const { data: profile } = await adminClient
        .from("profiles")
        .select("id, email, is_active, full_name")
        .eq("username", username)
        .maybeSingle();

      if (profile) {
        if (!profile.is_active) {
          return NextResponse.json(
            { error: "Your Shopkeeper account is deactivated. Please contact the Admin." },
            { status: 403 }
          );
        }
        if (profile.email) authEmail = profile.email;
      }
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: authEmail,
      password: parsed.data.password,
    });

    if (error || !data.user) {
      return NextResponse.json({ error: "Invalid Login ID or password." }, { status: 401 });
    }

    if (adminClient) {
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
          { error: "Account is not authorized or has been deactivated." },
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
        new_value: { username },
      });
    }

    return NextResponse.json({ ok: true, redirectTo: "/shopkeeper" });
  } catch (err) {
    console.error("Shopkeeper login error:", err);
    return NextResponse.json({ error: "Unexpected error during login." }, { status: 500 });
  }
}
