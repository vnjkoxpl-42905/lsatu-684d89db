/** A piece of a card. Pieces that share a key light up together wherever they appear. */
export interface Piece { t: string; p?: string; not?: boolean }
export interface CardRow { label: Piece[]; answer: Piece[] }
export interface Card { id: string; set: string; title: string; ask: string; text: Piece[]; rows: CardRow[] }

const rule = (id: string, title: string, text: Piece[], a: Piece, b: Piece): Card => ({
  id, set: "Conditionals", title, text, ask: "Write the rule with an arrow. Then write its contrapositive.",
  rows: [
    { label: [{ t: "Diagram" }], answer: [a, { t: "→" }, b] },
    { label: [{ t: "Contrapositive" }], answer: [{ ...b, not: !b.not }, { t: "→" }, { ...a, not: !a.not }] },
  ],
});
const negate = (id: string, title: string, text: Piece[], answer: Piece[]): Card => ({
  id, set: "Negation", title, text, ask: "Say the least that would make this false.", rows: [{ label: [{ t: "Negation" }], answer }],
});

/** The blank card he types on. */
export { OWN, isOwnCard } from "./cardIdentity";
import { OWN } from "./cardIdentity";
export const CARDS: Card[] = [
  { id: OWN, set: "", title: "Your own example", ask: "", text: [], rows: [] },
  rule("only-if", "Only if", [{ t: "The gate opens", p: "a" }, { t: "only if", p: "i" }, { t: "the correct code is entered.", p: "b" }], { t: "Gate opens", p: "a" }, { t: "Correct code", p: "b" }),
  rule("all", "All", [{ t: "All", p: "i" }, { t: "managers", p: "a" }, { t: "undergo annual training.", p: "b" }], { t: "Manager", p: "a" }, { t: "Annual training", p: "b" }),
  rule("unless", "Unless", [{ t: "The game is played", p: "b" }, { t: "unless", p: "i" }, { t: "it rains.", p: "a" }], { t: "Rains", p: "a", not: true }, { t: "Game played", p: "b" }),
  rule("no", "No", [{ t: "No", p: "i" }, { t: "square", p: "a" }, { t: "is a circle.", p: "b" }], { t: "Square", p: "a" }, { t: "Circle", p: "b", not: true }),
  negate("none", "None", [{ t: "None", p: "i" }, { t: "of the members voted." }], [{ t: "At least one", p: "i" }, { t: "member voted." }]),
  negate("every", "All", [{ t: "All", p: "i" }, { t: "of the members voted." }], [{ t: "At least one", p: "i" }, { t: "member did not vote." }]),
  negate("most", "Most", [{ t: "Most", p: "i" }, { t: "of the members voted." }], [{ t: "Half or fewer", p: "i" }, { t: "of the members voted." }]),
  {
    id: "flaw", set: "Flaw", title: "Three kinds of Flaw answer", ask: "What do you ask when a choice starts this way?", text: [],
    rows: [
      { label: [{ t: "Takes for granted, assumes, presumes", p: "1" }], answer: [{ t: "An assumption.", p: "1" }, { t: "Does the author need this to be true?" }] },
      { label: [{ t: "Fails to consider, overlooks, ignores", p: "2" }], answer: [{ t: "An objection.", p: "2" }, { t: "If this were true, would it hurt the conclusion?" }] },
      { label: [{ t: "Concludes one thing on the basis of another", p: "3" }], answer: [{ t: "A description.", p: "3" }, { t: "Did the author actually do this?" }] },
    ],
  },
];
export const cardById = (id: string) => CARDS.find((c) => c.id === id);
export const words = (list: Piece[]) => list.map((x) => (x.not ? `not ${x.t}` : x.t)).join(" ");
