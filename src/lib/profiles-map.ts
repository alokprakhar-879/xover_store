import type { SupabaseClient } from "@supabase/supabase-js";

export interface ProfileSummary {
  id: string;
  full_name: string;
  username: string | null;
}

/**
 * Fetches a map of userId -> ProfileSummary cleanly without relying on
 * PostgREST FK hints to auth.users(id).
 */
export async function fetchProfilesMap(
  db: SupabaseClient,
  ids: Array<string | null | undefined>
): Promise<Map<string, ProfileSummary>> {
  const unique = Array.from(new Set(ids.filter((id): id is string => Boolean(id))));
  const map = new Map<string, ProfileSummary>();
  if (unique.length === 0) return map;

  const { data } = await db
    .from("profiles")
    .select("id, full_name, username")
    .in("id", unique);

  for (const p of (data ?? []) as ProfileSummary[]) {
    map.set(p.id, p);
  }
  return map;
}
