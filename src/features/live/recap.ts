import { cardById } from "./cards";
import { isOwnCard } from "./cardIdentity";
import { rcIn } from "./rc";
import { clock, type State } from "./model";

function location(qid: string) {
  const rc = rcIn(qid);
  if (rc) return `PrepTest ${rc.pt}, Section ${rc.section}, Question ${rc.qnum}`;
  const lr = /^PT(\d+)-S(\d+)-Q(\d+)$/.exec(qid);
  return lr && `PrepTest ${lr[1]}, Section ${lr[2]}, Question ${lr[3]}`;
}

/** Allow only question locations, submitted letters, times and catalog titles
 * into a draft. The teacher decides which examples and comments to include. */
export function recapDraft(s: State) {
  const questions = s.order.flatMap((qid) => {
    const title = location(qid);
    if (!title) return [];
    const attempts = s.items[qid].tries.filter((t) => /^[A-E]$/.test(t.pick));
    const first = attempts[0], last = attempts[attempts.length - 1];
    if (!first) return [`- ${title}`];
    const time = Number.isFinite(first.ms) && first.ms > 0 ? ` in ${clock(first.ms)}` : "";
    const retry = attempts.length > 1 ? `. On your last try, you chose ${last.pick}` : "";
    return [`- ${title}. You chose ${first.pick}${time}${retry}.`];
  });
  const ids = Object.keys(s.cards);
  const cards = ids.flatMap((id) => {
    const card = cardById(id);
    return card && !isOwnCard(id) ? [`- ${card.title}`] : [];
  });
  const examples = ids.filter(isOwnCard).length;
  if (examples) cards.push(examples === 1 ? "- One example" : `- ${examples} examples`);
  const sections = [
    questions.length && ["## Questions we reviewed", ...questions].join("\n"),
    cards.length && ["## Cards we used", ...cards].join("\n"),
  ];
  return { title: "Live session recap", body: sections.filter(Boolean).join("\n\n") };
}
