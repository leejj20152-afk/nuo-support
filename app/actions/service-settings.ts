"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const SETTINGS_ID = "default";

export async function setRequestSubmissionLocked(locked: boolean) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.is_admin) {
    return { ok: false as const, message: "관리자만 의뢰 등록 잠금을 변경할 수 있습니다." };
  }
  if (typeof locked !== "boolean") {
    return { ok: false as const, message: "잠금 상태가 올바르지 않습니다." };
  }

  const client = createAdminClient() ?? (await createClient());
  const { error } = await client.from("app_settings").upsert(
    {
      id: SETTINGS_ID,
      request_submission_locked: locked,
      updated_by: session.user.id,
    },
    { onConflict: "id" },
  );

  if (error) {
    const missing = error.code === "42P01" || error.code === "PGRST205" || error.message.includes("app_settings");
    return {
      ok: false as const,
      message: missing
        ? "의뢰 등록 잠금 설정이 아직 준비되지 않았습니다. supabase/migrate-request-submission-lock.sql을 먼저 실행해 주세요."
        : "의뢰 등록 잠금을 저장하지 못했습니다.",
    };
  }

  revalidatePath("/admin/settings");
  revalidatePath("/jobs");
  revalidatePath("/jobs/new");
  return { ok: true as const, locked };
}
