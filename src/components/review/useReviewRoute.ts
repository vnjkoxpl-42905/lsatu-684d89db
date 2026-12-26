import * as React from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import type { SittingPart } from "@/lib/sittingReview";
import { findItem, questionParam, type ReviewItem } from "./reviewQueue";

/**
 * Keeps the open question and the list filters in the address, so Back closes
 * a question instead of leaving the page, and a refresh keeps the place.
 * `leg` and `q` are the names Review queue links already use.
 */
export function useReviewRoute(parts: SittingPart[]) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const leg = params.get("leg");
  const question = params.get("q");
  const onlyMissed = params.get("show") === "missed";
  const type = params.get("type");
  const open = React.useMemo(() => findItem(parts, leg, question), [parts, leg, question]);

  // Going back takes a moment. A second press in that time must not go back twice.
  const closing = React.useRef(false);
  React.useEffect(() => { closing.current = false; }, [open]);

  const write = (change: (next: URLSearchParams) => void, options: { replace: boolean; opened?: boolean }) => {
    const next = new URLSearchParams(params);
    change(next);
    setParams(next, {
      replace: options.replace,
      state: { ...(location.state as object | null), ...(options.opened ? { openedQuestion: true } : {}) },
    });
  };
  const point = (next: URLSearchParams, item: ReviewItem) => {
    next.set("leg", String(item.leg));
    next.set("q", questionParam(item.q));
  };

  return {
    open,
    onlyMissed,
    type,
    /** Narrow the list to the misses of one question type, or clear that. */
    setType: (value: string | null) => write((next) => {
      if (value) { next.set("type", value); next.set("show", "missed"); } else next.delete("type");
    }, { replace: true }),
    setOnlyMissed: (value: boolean) => write((next) => { if (value) next.set("show", "missed"); else next.delete("show"); }, { replace: true }),
    openItem: (item: ReviewItem, missedOnly = onlyMissed, everyType = false) => write((next) => {
      if (everyType) next.delete("type");
      point(next, item);
      if (missedOnly) next.set("show", "missed"); else next.delete("show");
    }, { replace: false, opened: true }),
    stepTo: (item: ReviewItem) => write((next) => point(next, item), { replace: true }),
    close: () => {
      if (closing.current) return;
      closing.current = true;
      // Opened from the list: step back to it. Opened from a link: no list is behind it.
      if ((location.state as { openedQuestion?: boolean } | null)?.openedQuestion) { navigate(-1); return; }
      write((next) => { next.delete("leg"); next.delete("q"); }, { replace: true });
    },
  };
}
