import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeQType, normalizeQuestionTextFields } from "../../lib/questionLoader";
import { liveStudentDataPlugin } from "../../../scripts/live-student-data-vite";

type Handler = (req: { url?: string }, res: { statusCode: number; setHeader(name: string, value: string): void; end(data: string): void }, next: () => void) => void;
function middleware() {
  let handler: Handler | undefined;
  const plugin = liveStudentDataPlugin(process.cwd());
  const server = { middlewares: { use(fn: Handler) { handler = fn; } } } as never;
  const hook = plugin.configureServer as { handler?: (server: never) => void } | ((server: never) => void) | undefined;
  if (typeof hook === "function") hook.call(plugin, server); else hook?.handler?.call(plugin, server);
  if (!handler) throw new Error("Live student data middleware was not registered");
  return handler;
}
function request(handler: Handler, url: string) {
  return new Promise<{ status: number; body: string }>((resolve) => {
    const res = { statusCode: 200, headers: {} as Record<string, string>, setHeader(name: string, value: string) { this.headers[name] = value; }, end(body: string) { resolve({ status: this.statusCode, body }); } };
    let next = false;
    handler({ url }, res, () => { next = true; resolve({ status: next ? 0 : 500, body: "next" }); });
  });
}

const forbidden = /correctAnswer|answerChoiceExplanations|breakdown|explanationBlocks|explanationMedia|responseCount|studentPercent|"percent"|"correct"/i;
describe("Vite live student data middleware", () => {
  it("does not intercept unrelated app routes", async () => {
    expect(await request(middleware(), "/classroom")).toEqual({ status: 0, body: "next" });
  });
  it("emits answer-free fronts and matches the normalized real PT101 and PT102 bank records", async () => {
    const handler = middleware();
    for (const pt of [101, 102]) {
      const response = await request(handler, `/__live-data/fronts/PT${pt}.json`);
      expect(response.status).toBe(200);
      expect(response.body).not.toMatch(forbidden);
      const set = JSON.parse(response.body) as { questions: Array<Record<string, unknown>> };
      const bank = JSON.parse(readFileSync("public/data/_bank.generated.json", "utf8")) as Array<{ filename: string; questions: Record<string, unknown>[] }>;
      for (const entry of bank.filter((x) => new RegExp(`PT${pt}-S\\d+-LR`).test(x.filename))) {
        const section = Number(/S(\d+)/.exec(entry.filename)?.[1]);
        const raw = normalizeQuestionTextFields(entry.questions as never[]);
        for (const source of raw as Array<Record<string, unknown>>) {
          if (source.status === "removed") continue;
          const qnum = Number(source.questionNumber), id = `PT${pt}-S${section}-Q${qnum}`;
          const front = set.questions.find((q) => q.qid === id);
          expect(front, id).toBeTruthy();
          expect(front).toMatchObject({
            title: `PrepTest ${pt} · Section ${section} · Question ${qnum}`,
            type: normalizeQType(String(source.questionType ?? ""), String(source.questionStem ?? "")),
            stem: source.questionStem,
            ...(front?.lr ? { lr: { stimulus: source.stimulus ?? "" } } : {}),
          });
          expect(JSON.stringify(front)).not.toMatch(forbidden);
        }
      }
    }
  });
});
