import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { STUDENT_BOOKING_FUNCTION } from "./studentBookingFunction";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("student booking function address", () => {
  it("asks for the database's region in the address, with no header the function would refuse", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      new Response("{}", { headers: { "Content-Type": "application/json" } }));
    const client = createClient("https://example.supabase.co", "key", { global: { fetch: fetcher } });

    await client.functions.invoke(STUDENT_BOOKING_FUNCTION, { body: { action: "slots" } });

    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toBe("https://example.supabase.co/functions/v1/student-booking?forceFunctionRegion=us-west-2");
    expect(init?.body).toBe(JSON.stringify({ action: "slots" }));

    // The function's CORS list has no x-region, so sending it gets the call blocked.
    expect(new Headers(init?.headers).has("x-region")).toBe(false);
  });

  it("is the only way the student pages call it", () => {
    for (const path of [
      "src/hooks/useStudentBooking.ts",
      "src/components/booking/BookingView.tsx",
      "src/components/booking/BookingOfferHub.tsx",
      "src/components/schedule/BookSessionPanel.tsx",
    ]) {
      const source = read(path);
      expect(source, path).toContain("invoke(STUDENT_BOOKING_FUNCTION,");
      expect(source, path).not.toMatch(/invoke\(["'`]student-booking/);
    }
  });
});
