import { describe, expect, it, vi } from "vitest";
import { liveTransport } from "./api";
import { Refused } from "./sync";

const reply = vi.hoisted(() => ({ error: { code: "", message: "x" } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: () => ({ abortSignal: async () => ({ data: null, error: reply.error }) }) } }));

const refused = async (code: string) => {
  reply.error = { code, message: "x" };
  return liveTransport("1").state(0).then(() => null, (e) => { expect(e.message).toBe("x"); return e instanceof Refused; });
};

describe("what counts as a refusal", () => {
  it.each(["22023", "42501", "55000", "23505", "P0001"])("%s is the database's own answer", async (code) => expect(await refused(code)).toBe(true));
  it.each(["", "57014", "53300", "40001", "55P03", "PGRST301", "PGRST202"])("%s is worth trying again", async (code) => expect(await refused(code)).toBe(false));
});
