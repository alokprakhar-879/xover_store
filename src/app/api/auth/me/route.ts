import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  getSupabaseConfigIssues,
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "@/lib/env";

export async function GET() {
  const configured = isSupabaseConfigured();
  const serviceRoleConfigured = isServiceRoleConfigured();
  const issues = getSupabaseConfigIssues();

  if (!configured) {
    return NextResponse.json({
      configured: false,
      serviceRoleConfigured,
      issues,
      user: null,
    });
  }

  const user = await getSessionUser();
  return NextResponse.json({
    configured: true,
    serviceRoleConfigured,
    issues,
    user,
  });
}
