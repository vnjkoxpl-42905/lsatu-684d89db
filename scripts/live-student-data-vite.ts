import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { normalizeQType, normalizeQuestionTextFields } from "../src/lib/questionLoader";
import { CARDS } from "../src/features/live/cards";

const LETTERS = ["A", "B", "C", "D", "E"] as const;
interface Front {
  qid: string; title: string; type: string; stem: string;
  choices: { letter: typeof LETTERS[number]; text: string }[];
  lr?: { stimulus: string };
  rc?: { passage: { passageId: number; setNumber: number; text: string; title: string | null; topic: string | null; format: string | null }; questionId: number };
}

/** Emits one student-safe file per PrepTest. No answer key, explanation, or response stats are copied. */
export function liveStudentDataPlugin(root = process.cwd()): Plugin {
  const assets = new Map<string, string>();
  const build = () => {
    assets.clear();
    const byPt = new Map<number, Front[]>();
    const bank = JSON.parse(fs.readFileSync(path.join(root, "public/data/_bank.generated.json"), "utf8")) as Array<{ filename: string; questions: Record<string, unknown>[] }>;
    for (const sectionFile of bank) {
      const match = /PT(\d+)-S(\d+)-LR/i.exec(sectionFile.filename);
      if (!match) continue;
      const pt = Number(match[1]), section = Number(match[2]);
      const list = byPt.get(pt) ?? [];
      const normalized = normalizeQuestionTextFields(sectionFile.questions as never[]);
      for (const raw of normalized as Array<Record<string, unknown>>) {
        const qnum = Number(raw.questionNumber ?? 0);
        if (!qnum || raw.status === "removed" || typeof raw.questionStem !== "string" || !raw.answerChoices) continue;
        const answerChoices = raw.answerChoices as Record<string, string>;
        list.push({
          qid: `PT${pt}-S${section}-Q${qnum}`, title: `PrepTest ${pt} · Section ${section} · Question ${qnum}`,
          type: normalizeQType(String(raw.questionType ?? ""), raw.questionStem), stem: raw.questionStem,
          choices: LETTERS.map((letter) => ({ letter, text: String(answerChoices[letter] ?? "") })),
          lr: { stimulus: String(raw.stimulus ?? "") },
        });
      }
      byPt.set(pt, list);
    }
    const rcRoot = path.join(root, "public/data/rc");
    for (const name of fs.readdirSync(rcRoot).filter((x) => /^RC-PT\d+\.json$/i.test(x))) {
      const file = JSON.parse(fs.readFileSync(path.join(rcRoot, name), "utf8")) as { preptest: number; passages: Array<Record<string, unknown>> };
      const list = byPt.get(file.preptest) ?? [];
      for (const passage of file.passages) for (const raw of (passage.questions as Array<Record<string, unknown>> ?? [])) {
        const section = Number(passage.section), qnum = Number(raw.position), passageId = Number(passage.passageId);
        list.push({
          qid: `rc:${file.preptest}.${section}.${qnum}:${passageId}`,
          title: `PrepTest ${file.preptest} · Section ${section} · Question ${qnum}`,
          type: String(raw.questionType ?? ""), stem: String(raw.prompt ?? "").replace(/[*_]/g, ""),
          choices: (raw.choices as Array<Record<string, unknown>> ?? []).map((choice) => ({ letter: choice.letter as Front["choices"][number]["letter"], text: String(choice.text ?? "") })),
          rc: { passage: { passageId, setNumber: Number(passage.setNumber), text: String(passage.text ?? ""), title: passage.title as string | null, topic: passage.topic as string | null, format: passage.format as string | null }, questionId: Number(raw.questionId) },
        });
      }
      byPt.set(file.preptest, list);
    }
    for (const [pt, questions] of byPt) assets.set(`__live-data/fronts/PT${pt}.json`, JSON.stringify({ preptest: pt, questions }));
    assets.set("__live-data/card-fronts.json", JSON.stringify(CARDS.map((card) => ({
      id: card.id, set: card.set, title: card.title, ask: card.ask, text: card.text,
      labels: card.rows.map((row) => row.label),
    }))));
  };
  const serve = (req: { url?: string }, res: { statusCode: number; setHeader(name: string, value: string): void; end(data: string): void }, next: () => void) => {
    const key = (req.url ?? "").split("?")[0].replace(/^\//, "");
    if (!key.startsWith("__live-data/fronts/") && key !== "__live-data/card-fronts.json") return next();
    const data = assets.get(key);
    if (!data) { res.statusCode = 404; res.end("{}"); return; }
    res.statusCode = 200; res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache"); res.end(data);
  };
  return { name: "live-student-data", configureServer(server) { build(); server.middlewares.use(serve); }, buildStart() { build(); },
    generateBundle() { for (const [fileName, source] of assets) this.emitFile({ type: "asset", fileName, source }); } };
}
