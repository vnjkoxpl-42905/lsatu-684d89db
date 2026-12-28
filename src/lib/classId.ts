import { supabase } from "@/integrations/supabase/client";

/**
 * A student's `class_id` never changes while the app is open, but every page
 * that needed it asked the account again. Only a row that was really found is
 * remembered, so a failed read or a sign-up still being set up is asked again.
 */
const known = new Map<string, string>();
const reading = new Map<string, Promise<string | null>>();

export function knownClassId(userId: string | undefined): string | null {
  return (userId && known.get(userId)) || null;
}

/** The stored class id, or null when this account has no students row. */
export function readClassId(userId: string): Promise<string | null> {
  const found = known.get(userId);
  if (found) return Promise.resolve(found);
  const current = reading.get(userId);
  if (current) return current;
  const read = (async () => {
    const { data, error } = await supabase
      .from("students")
      .select("class_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    if (data?.class_id) known.set(userId, data.class_id);
    return data?.class_id ?? null;
  })().finally(() => reading.delete(userId));
  reading.set(userId, read);
  return read;
}

/** Test hook: each test starts without an account read behind it. */
export function forgetClassIds(): void {
  known.clear();
  reading.clear();
}
