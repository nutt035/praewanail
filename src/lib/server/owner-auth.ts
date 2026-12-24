import "server-only";

import type { User } from "@supabase/supabase-js";
import { isAllowedOwnerEmail } from "@/lib/owner-email";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export async function getOwnerUser(): Promise<User | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  return !error && isAllowedOwnerEmail(user?.email) ? user : null;
}

export async function hasOwnerSession(): Promise<boolean> {
  return Boolean(await getOwnerUser());
}
