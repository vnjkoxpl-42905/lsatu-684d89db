/**
 * The `student-booking` edge function, pinned to run beside the database.
 *
 * Supabase runs an edge function near the caller by default. This one makes
 * several database trips in a row, so running it far from the database
 * (Oregon, us-west-2) made every trip cross the continent.
 *
 * The region goes in the address on purpose. The library's own `region` option
 * also sends an `x-region` header, which Supabase's shared CORS list (used by
 * this function) does not allow, so the browser would block the call.
 */
export const STUDENT_BOOKING_FUNCTION = "student-booking?forceFunctionRegion=us-west-2";
