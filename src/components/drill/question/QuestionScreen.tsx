import * as React from "react";
import "./question.css";
import DrillNotesPanel from "@/components/drill/official/DrillNotesPanel";
import { useTheme } from "@/contexts/ThemeContext";
import { cn } from "@/lib/utils";
import { QuestionSurfaceContext } from "./questionSurface";

/** Popovers and dialogs leave the screen's own element, so they carry the skin themselves. */
export function useQuestionSurface(): string {
  return cn("q-pop", useTheme().theme === "dark" && "dark");
}

interface Props {
  /** `QuestionTopBar`. It stays usable while paused, so Resume and Help are always there. */
  top?: React.ReactNode;
  /** For a light page with its own header and step buttons: fills that page, always light. */
  embedded?: boolean;
  /** `QuestionFoot`. */
  foot?: React.ReactNode;
  children: React.ReactNode;
  /** Which section this is. Each has its own colour (question.css). */
  subject?: "lr" | "rc";
  isPaused?: boolean;
  onResume?: () => void;
  /** "Section", "Question" or "Drill". */
  pauseNoun?: string;
  /** The docked notes drawer. Omit where the surface has its own notepad. */
  notes?: { open: boolean; panel: React.ComponentProps<typeof DrillNotesPanel> };
}

/**
 * The full page a question is worked on, Logical Reasoning or Reading
 * Comprehension: one bar, the question, the question numbers. Follows the
 * student's light or dark setting. Blind review and answer review use it too.
 */
export default function QuestionScreen({ top, embedded = false, foot, children, subject = "lr", isPaused, onResume, pauseNoun = "Section", notes }: Props) {
  const dark = useTheme().theme === "dark" && !embedded;
  return (
    <QuestionSurfaceContext.Provider value={true}>
    <div className={cn("q-screen", embedded && "q-embedded", dark && "dark")} data-subject={subject}>
      {top}
      <main className="q-main">
        {/* `inert` because the question must not be readable behind the pause screen, by eye or by screen reader. */}
        <div className="q-work" aria-hidden={isPaused ? "true" : undefined} {...(isPaused ? { inert: "" } : {})}>
          <div className="q-stage">
            <div className="q-body">{children}</div>
            {foot}
          </div>
          {notes?.open && (
            <>
              <button type="button" className="q-scrim" aria-label="Close notes" onClick={notes.panel.onClose} />
              <div className="q-dock"><DrillNotesPanel {...notes.panel} /></div>
            </>
          )}
        </div>
        {isPaused && (
          <div role="dialog" aria-modal="true" aria-label={`${pauseNoun} paused`} className="q-paused">
            <h2>{pauseNoun} paused</h2>
            <p>The clock is stopped.</p>
            <button type="button" className="q-pill" data-main="true" onClick={onResume}>Resume</button>
          </div>
        )}
      </main>
    </div>
    </QuestionSurfaceContext.Provider>
  );
}
