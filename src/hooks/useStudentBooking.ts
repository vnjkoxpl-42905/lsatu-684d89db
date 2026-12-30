import { useQuery, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { edgeErrorText } from "@/lib/edgeFunctionError";
import { STUDENT_BOOKING_FUNCTION } from "@/lib/studentBookingFunction";

export type StudentPass = {
  status: string;
  total_credits: number;
  used_credits: number;
  credits_remaining: number;
  session_length_minutes: number;
  expires_at: string | null;
} | null;

export type StudentBookingBase = {
  id: string;
  start_at: string;
  end_at: string;
  status: string;
  meet_url: string | null;
  calendar_status?: string | null;
};

export type StudentRedemptionBooking = StudentBookingBase & {
  source: "redemption";
  reschedule_count: number;
  google_event_id: string | null;
  can_reschedule: boolean;
};

export type StudentSingleSessionBooking = StudentBookingBase & {
  source: "single_session";
  google_event_id: string | null;
  can_reschedule: false;
};

export type StudentBooking = StudentRedemptionBooking | StudentSingleSessionBooking;

export type StudentBookingOffer = {
  id: string;
  label: string;
  provider: string;
  url: string;
  credits: number;
};

export type StudentBookingInfo = {
  pass: StudentPass;
  bookings: StudentBooking[];
  /** The student's effective offer registry, used to pick the right booking link. */
  offers?: StudentBookingOffer[];
};

async function callBooking<T>(action: "info" | "slots"): Promise<T | null> {
  // Firing before auth hydration sends the anon key as the bearer, and the
  // edge function rejects it ("missing sub claim") with a 401.
  const { waitForAccessToken } = await import("@/lib/waitForSession");
  const token = await waitForAccessToken();
  if (!token) throw new Error("not_signed_in");
  const { data, error } = await supabase.functions.invoke(STUDENT_BOOKING_FUNCTION, {
    body: { action },
  });
  // The real code (no_active_pass, rate_limited, ...) sits on the Response;
  // the booking tab turns it into a sentence the student can act on.
  if (error) throw new Error(await edgeErrorText(error));
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return data as T | null;
}

export type StudentBookingSlots = {
  pass: { credits_remaining: number; session_length_minutes: number } | null;
  slots: { start_at: string; end_at: string }[];
};

/** How long an answer may be shown before a new screen asks again. */
const FRESH_MS = 30_000;

const infoQuery = (userId?: string) => ({
  queryKey: ["student-booking", "info", userId],
  queryFn: async () => (await callBooking<StudentBookingInfo>("info")) ?? { pass: null, bookings: [] },
  staleTime: FRESH_MS,
});
const slotsQuery = (userId?: string) => ({
  queryKey: ["student-booking", "slots", userId],
  queryFn: async () => (await callBooking<StudentBookingSlots>("slots")) ?? { pass: null, slots: [] },
  staleTime: FRESH_MS,
});

/** Ask for the balance and the open times together, ahead of the Book tab. */
export function prefetchBooking(queryClient: QueryClient, userId: string) {
  void queryClient.prefetchQuery(infoQuery(userId));
  void queryClient.prefetchQuery(slotsQuery(userId));
}

/**
 * One read for the Book tab, through the same cache the calendar uses, so the
 * two never ask the server the same question twice. `force` is for after a
 * booking or a failed one: it drops any answer already on its way, because that
 * answer may describe the calendar from before.
 */
export async function readBooking<K extends "info" | "slots">(queryClient: QueryClient, kind: K, userId: string, force: boolean): Promise<K extends "info" ? StudentBookingInfo : StudentBookingSlots> {
  const query = kind === "info" ? infoQuery(userId) : slotsQuery(userId);
  if (force) await queryClient.cancelQueries({ queryKey: query.queryKey });
  return queryClient.fetchQuery({ ...query, ...(force ? { staleTime: 0 } : {}) } as never);
}

/**
 * Single source of truth for the authenticated student's booking state.
 * Backed by the `get_student_booking` service RPC (safe DTO, never token_hash).
 * Feeds every student calendar surface (Today / month / week / day).
 */
export function useStudentBooking() {
  const { user } = useAuth();
  return useQuery({
    ...infoQuery(user?.id),
    enabled: !!user,
    refetchOnMount: "always",
  });
}

/**
 * Times a student can still book. An answer may be a few minutes old here,
 * because the server checks the time again before it books it.
 */
export function useOpenTimes(enabled: boolean) {
  const { user } = useAuth();
  return useQuery({ ...slotsQuery(user?.id), enabled: enabled && !!user, staleTime: 5 * 60_000 });
}
