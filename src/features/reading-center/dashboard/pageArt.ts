import type { ShelfActivity, ShelfBook } from "../lib/shelf";

/** What is printed on the open book: a landscape on the left, this book's own figures on the right. */
export const ART_WIDTH = 1024;
export const ART_HEIGHT = Math.round(1024 * (2.1 / 1.5));
/** Pages are laid out on a 1024 unit sheet and painted at three quarters of that, still finer than the screen shows them. */
const DETAIL = 0.75;
const PAPER = "#f8f7f4", INK = "#20252a", SOFT = "#5b6167";
const SERIF = "News693, Georgia, serif", UI = "Inter693, Arial, sans-serif";

interface Palette { sky: string[]; light: string; far: string; near: string; cloth: string; alt: string; desk: string }
/** Cloth and landscape share a hue, so a spine on the shelf and its open plate read as the same book. */
export const ACTIVITY_ART: Record<ShelfActivity, Palette> = {
  "LR Training": { sky: ["#1d2147", "#4a4c86", "#a58fae", "#f0c9a6"], light: "#fff0d6", far: "#7d7aa6", near: "#12152e", cloth: "#2f4591", alt: "#6d8ad6", desk: "#3d4f97" },
  "RC Training": { sky: ["#2c1d36", "#76496a", "#cf8f87", "#f6d3a4"], light: "#fff1d4", far: "#a06f86", near: "#1c1122", cloth: "#74386f", alt: "#c2688c", desk: "#7a4577" },
  "Speed Reading": { sky: ["#123029", "#3d6f5f", "#a9c1a0", "#f5e6b8"], light: "#fffbe6", far: "#7fa28d", near: "#0b1f19", cloth: "#1d6049", alt: "#6bab7f", desk: "#2f7059" },
};

/** Stable per book: the same work always gets the same landscape and the same spine. */
export function seedOf(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return hash >>> 0;
}
function random(seed: number) {
  let state = seed || 1;
  return () => {
    state = Math.imul(state ^ (state >>> 15), 2246822519) + 0x6d2b79f5 | 0;
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}
const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
const mix = (a: string, b: string, t: number) => `rgb(${[0, 1, 2].map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t)).join(",")})`;

function paper(ctx: CanvasRenderingContext2D, gutter: "left" | "right") {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, ART_WIDTH, ART_HEIGHT);
  const fibre = random(77);
  for (let i = 0; i < 1500; i++) {
    ctx.fillStyle = fibre() > 0.5 ? "rgba(110,100,80,.035)" : "rgba(255,255,255,.4)";
    ctx.fillRect(fibre() * ART_WIDTH, fibre() * ART_HEIGHT, 1 + fibre() * 5, 1);
  }
  const fold = gutter === "left" ? ctx.createLinearGradient(0, 0, 210, 0) : ctx.createLinearGradient(ART_WIDTH, 0, ART_WIDTH - 210, 0);
  fold.addColorStop(0, "rgba(40,30,20,.42)"); fold.addColorStop(0.25, "rgba(40,30,20,.15)"); fold.addColorStop(1, "rgba(40,30,20,0)");
  ctx.fillStyle = fold;
  ctx.fillRect(0, 0, ART_WIDTH, ART_HEIGHT);
}

function landscape(ctx: CanvasRenderingContext2D, activity: ShelfActivity, seed: number, x: number, y: number, w: number, h: number) {
  const art = ACTIVITY_ART[activity], next = random(seed);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y);
  const horizon = h * (0.5 + next() * 0.06);
  const sky = ctx.createLinearGradient(0, 0, 0, horizon + h * 0.1);
  art.sky.forEach((colour, i) => sky.addColorStop([0, 0.42, 0.78, 1][i], colour));
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.15 + next() * 0.5})`;
    const r = 0.8 + next() * 1.5;
    ctx.beginPath(); ctx.arc(next() * w, next() * horizon * 0.5, r, 0, 7); ctx.fill();
  }
  const sunX = w * (0.28 + next() * 0.44), sunY = horizon - h * (0.05 + next() * 0.15), sun = w * 0.075;
  const glow = ctx.createRadialGradient(sunX, sunY, sun * 0.4, sunX, sunY, w * 0.55);
  glow.addColorStop(0, "rgba(255,236,200,.85)"); glow.addColorStop(0.3, "rgba(255,220,170,.26)"); glow.addColorStop(1, "rgba(255,220,170,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = art.light; ctx.beginPath(); ctx.arc(sunX, sunY, sun, 0, 7); ctx.fill();

  const layers = 6;
  for (let layer = 0; layer < layers; layer++) {
    const t = layer / (layers - 1);
    const base = horizon + (h - horizon) * (0.02 + 0.8 * Math.pow(t, 1.25));
    const rough = activity === "RC Training" ? 1.5 : activity === "Speed Reading" ? 1.15 : 0.85;
    const waves = [1.1, 2.4, 5.2, 11].map((f, i) => ({ f: f * (0.8 + next() * 0.5), p: next() * 7, a: h * [0.045, 0.026, 0.01, 0.004][i] * rough * (1.15 - t * 0.5) }));
    const ridge = (px: number) => base + waves.reduce((sum, wave) => {
      const s = Math.sin((px / w) * Math.PI * wave.f + wave.p);
      return sum + (activity === "RC Training" ? 1 - 2 * Math.abs(s) : s) * wave.a;
    }, 0);
    const fill = ctx.createLinearGradient(0, base - h * 0.06, 0, base + h * 0.22);
    fill.addColorStop(0, mix(art.far, art.near, t)); fill.addColorStop(1, mix(art.far, art.near, Math.min(1, t * 0.8 + 0.06)));
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.moveTo(0, h);
    for (let px = 0; px <= w; px += 4) ctx.lineTo(px, ridge(px));
    ctx.lineTo(w, h); ctx.fill();
    if (activity === "Speed Reading" && layer > 1) {
      const size = h * (0.02 + t * 0.075);
      for (let px = -size; px < w + size; px += size * (0.42 + next() * 0.75)) {
        const height = size * (0.8 + next() * 0.9), foot = ridge(Math.max(0, Math.min(w, px))) + 4;
        ctx.beginPath(); ctx.moveTo(px, foot - height); ctx.lineTo(px + height * 0.2, foot); ctx.lineTo(px - height * 0.2, foot); ctx.fill();
      }
    }
    if (activity === "LR Training" && layer > 3) {
      ctx.strokeStyle = mix(art.far, art.near, Math.min(1, t * 0.9)); ctx.lineWidth = 1 + t;
      for (let i = 0; i < 260; i++) {
        const px = next() * w, foot = ridge(px) + next() * h * 0.05, blade = h * (0.012 + next() * 0.03) * t;
        ctx.beginPath(); ctx.moveTo(px, foot); ctx.quadraticCurveTo(px + blade * 0.15, foot - blade * 0.7, px + blade * 0.55, foot - blade); ctx.stroke();
      }
    }
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(20,20,30,.35)"; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
}

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const element = document.createElement("canvas");
  element.width = ART_WIDTH * DETAIL; element.height = Math.round(ART_HEIGHT * DETAIL);
  // The finished page is read back as pixels, so it is drawn where reading is quick.
  const ctx = element.getContext("2d", { willReadFrequently: true });
  ctx?.scale(DETAIL, DETAIL);
  return [element, ctx];
}

/** The left page. */
export function drawPlate(activity: ShelfActivity, id: string, caption = true): HTMLCanvasElement {
  const [element, ctx] = canvas();
  if (!ctx) return element;
  paper(ctx, "right");
  landscape(ctx, activity, seedOf(id), 92, 104, ART_WIDTH - 232, ART_HEIGHT - 300);
  ctx.fillStyle = SOFT; ctx.textAlign = "center";
  ctx.font = `italic 420 46px ${SERIF}`;
  if (caption) ctx.fillText(activity, 92 + (ART_WIDTH - 232) / 2, ART_HEIGHT - 116);
  return element;
}

/** The right page. Only recorded figures are printed; an empty page stays blank. */
export function drawFigures(book: ShelfBook | null): HTMLCanvasElement {
  const [element, ctx] = canvas();
  if (!ctx) return element;
  paper(ctx, "left");
  if (!book) return element;
  const left = 176, right = ART_WIDTH - 96, wide = right - left;
  ctx.fillStyle = INK; ctx.textAlign = "left";
  let size = 330;
  ctx.font = `420 ${size}px ${SERIF}`;
  while (size > 120 && ctx.measureText(book.lead.value).width > wide) { size -= 12; ctx.font = `420 ${size}px ${SERIF}`; }
  ctx.fillText(book.lead.value, left - size * 0.03, 470);
  ctx.fillStyle = SOFT; ctx.font = `450 50px ${UI}`;
  let line = "", y = 470 + Math.max(96, size * 0.4);
  for (const word of book.lead.label.split(" ")) {
    if (line && ctx.measureText(`${line} ${word}`).width > wide) { ctx.fillText(line, left, y); y += 64; line = word; }
    else line = line ? `${line} ${word}` : word;
  }
  ctx.fillText(line, left, y);
  y = Math.max(y + 170, 830);
  for (const fact of book.facts) {
    ctx.font = `450 48px ${SERIF}`; ctx.fillStyle = INK; ctx.textAlign = "left";
    ctx.fillText(fact.label, left, y);
    const from = left + ctx.measureText(fact.label).width + 18;
    ctx.textAlign = "right"; ctx.font = `520 48px ${SERIF}`;
    ctx.fillText(fact.value, right, y);
    const to = right - ctx.measureText(fact.value).width - 18;
    ctx.fillStyle = "rgba(60,64,70,.5)";
    for (let dot = from; dot < to; dot += 17) { ctx.beginPath(); ctx.arc(dot, y - 5, 2.4, 0, 7); ctx.fill(); }
    y += 104;
  }
  // Work that has little recorded yet gets ruled lines, a page still waiting to be written on.
  if (book.facts.length < 2) {
    ctx.fillStyle = "rgba(60,64,70,.17)";
    for (; y < ART_HEIGHT - 190; y += 92) ctx.fillRect(left, y, wide, 2.5);
  }
  return element;
}
