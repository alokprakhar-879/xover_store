import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { getAllowedAdminEmails, isSupabaseConfigured } from "@/lib/env";

function getRequestOrigin(request: Request): string {
  const { origin } = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https";
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return origin;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = getRequestOrigin(request);
  const code = searchParams.get("code");
  const next = searchParams.get("next") || "/admin";

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/login/admin?error=not_configured`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login/admin?error=missing_code`);
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(`${origin}/login/admin?error=not_configured`);
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    return NextResponse.redirect(`${origin}/login/admin?error=oauth_failed`);
  }

  const user = data.user;
  const email = (user.email ?? "").toLowerCase();
  const allowedEmails = getAllowedAdminEmails();
  const adminClient = createSupabaseAdminClient();

  if (!adminClient) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/login/admin?error=missing_service_key`);
  }

  const { data: existingRole } = await adminClient
    .from("user_roles")
    .select("role, is_active")
    .eq("user_id", user.id)
    .eq("role", "admin")
    .eq("is_active", true)
    .maybeSingle();

  const isEmailAuthorized = allowedEmails.includes(email);

  if (!isEmailAuthorized && !existingRole) {
    await supabase.auth.signOut();
    return NextResponse.redirect(
      `${origin}/login/admin?error=unauthorized&email=${encodeURIComponent(email)}`
    );
  }

  const fullName =
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    email.split("@")[0];

  await adminClient.from("profiles").upsert(
    {
      id: user.id,
      email,
      full_name: fullName,
      avatar_url: (user.user_metadata?.avatar_url as string | undefined) || null,
      is_active: true,
      can_apply_discount: true,
      can_edit_price: true,
      can_approve_returns: true,
      last_login_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (!existingRole && isEmailAuthorized) {
    await adminClient.from("user_roles").upsert(
      {
        user_id: user.id,
        role: "admin",
        is_active: true,
      },
      { onConflict: "user_id,role" }
    );
  }

  await adminClient.from("audit_logs").insert({
    actor_id: user.id,
    actor_name: fullName,
    actor_role: "admin",
    action_type: "ADMIN_LOGIN",
    entity_type: "auth",
    entity_id: user.id,
    new_value: { email },
  });

  const safeNext = next.startsWith("/admin") ? next : "/admin";
  return NextResponse.redirect(`${origin}${safeNext}`);
}
