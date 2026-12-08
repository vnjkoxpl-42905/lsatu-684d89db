import * as React from "react";
import { ChevronDown } from "lucide-react";

/**
 * Whether a scroll container still has content below what is on screen.
 *
 * Rechecks on scroll, when the container resizes, and when anything inside it
 * changes (a new question, an explanation opening, the student's text size).
 */
export function useHasMoreBelow(ref: React.RefObject<HTMLElement>): boolean {
  const [more, setMore] = React.useState(false);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // A couple of pixels of slack so sub-pixel rounding never leaves the cue
    // showing at the very bottom.
    const check = () => setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 2);
    check();
    el.addEventListener("scroll", check, { passive: true });
    const resize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null;
    resize?.observe(el);
    const mutation =
      typeof MutationObserver !== "undefined" ? new MutationObserver(check) : null;
    mutation?.observe(el, { childList: true, subtree: true, characterData: true, attributes: true });
    return () => {
      el.removeEventListener("scroll", check);
      resize?.disconnect();
      mutation?.disconnect();
    };
  }, [ref]);

  return more;
}

/**
 * The "more below" cue for a Question screen column. Most questions fit on a
 * laptop screen, but the longest ones, and any question read at a larger text
 * size, run past the bottom of their column. Without a cue a student can take
 * four choices for five. Render it as the LAST child of the scroll container.
 *
 * It is a solid bar pinned to the bottom edge of the column, not a fade over
 * the text: the column's visible text ends cleanly above the bar, so the cue
 * never sits on top of a line the student is reading (it used to cover the
 * first line of choice E). The bar only exists while something is out of
 * sight; once the student reaches the bottom it goes, and the last line it
 * was standing in front of is the one they have just scrolled to.
 */
export function ScrollMoreCue({
  scrollRef,
  label = "More below",
  background,
}: {
  scrollRef: React.RefObject<HTMLElement>;
  label?: string;
  /** The bar's colour. Left out, the bar takes the column's own colour (the
   *  stimulus column is tinted), falling back to white. */
  background?: string;
}) {
  const more = useHasMoreBelow(scrollRef);
  const [columnColour, setColumnColour] = React.useState("#fff");
  React.useLayoutEffect(() => {
    if (!more || background || !scrollRef.current) return;
    const bg = getComputedStyle(scrollRef.current).backgroundColor;
    const transparent = !bg || bg === "transparent" || /rgba\(.*,\s*0\)$/.test(bg);
    setColumnColour(transparent ? "#fff" : bg);
  }, [more, background, scrollRef]);
  if (!more) return null;
  const fill = background ?? columnColour;

  return (
    <div
      className="sticky bottom-0 z-10 flex shrink-0 justify-center border-t border-slate-200 py-1.5"
      // Sticky stops at the column's bottom padding, which would leave a
      // sliver of text showing under the bar. The shadow paints over that
      // gap without adding scroll height.
      style={{ background: fill, boxShadow: `0 16px 0 ${fill}` }}
      data-testid="scroll-more-cue"
    >
      <button
        type="button"
        onClick={() => {
          const el = scrollRef.current;
          if (el) el.scrollBy({ top: el.clientHeight * 0.8, behavior: "smooth" });
        }}
        className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-0.5 font-sans text-[13px] font-medium text-slate-700 shadow-sm hover:bg-slate-50"
      >
        {label}
        <ChevronDown className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
