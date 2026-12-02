import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const SETTINGS_ID = "default";

export async function isRequestSubmissionLocked() {
  const admin = createAdminClient();
  const client = admin ?? (await createClient());
  const { data, error } = await client
    .from("app_settings")
    .select("request_submission_locked")
    .eq("id", SETTINGS_ID)
    .maybeSingle();

  if (error || !data || typeof data.request_submission_locked !== "boolean") return true;
  return data.request_submission_locked;
}
