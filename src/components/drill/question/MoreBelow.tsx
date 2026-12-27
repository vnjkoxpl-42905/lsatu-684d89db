import * as React from "react";
import { ChevronDown } from "lucide-react";
import { useHasMoreBelow } from "@/components/drill/official/ScrollMoreCue";

/** Says a column runs past the bottom of the screen, and scrolls it. Render it last in the column. */
export default function MoreBelow({ scrollRef }: { scrollRef: React.RefObject<HTMLElement> }) {
  if (!useHasMoreBelow(scrollRef)) return null;
  return (
    <div className="q-more">
      <button type="button" onClick={() => scrollRef.current?.scrollBy({ top: scrollRef.current.clientHeight * 0.8, behavior: "smooth" })}>
        More below <ChevronDown size={15} aria-hidden />
      </button>
    </div>
  );
}
