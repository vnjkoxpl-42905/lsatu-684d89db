import { SmartScoreGauge } from "@/components/student693/SmartScoreGauge";
import type { ReactNode } from "react";
import { Tip } from "@/components/student693/Tip";
import type { usePracticeRating } from "@/hooks/usePracticeRating";
import { MIN_RATED_ANSWERS } from "@/lib/practiceRating";
import { launchDrill } from "@/lib/drillLaunch";

export type RatingResult = Pick<ReturnType<typeof usePracticeRating>, "profile" | "loading" | "error"> & { refresh: () => unknown };

type OrbitProps = { overall?: boolean; onOpen: (route: string) => void; children?: ReactNode };

export function HomeRatingCard({ onOpen, children, overall }: OrbitProps) {
  return <>
    <SmartScoreGauge area="LR" />
    <SmartScoreGauge area="RC" />
    <OrbitLaunch overall={overall} onOpen={onOpen}>{children}</OrbitLaunch>
  </>;
}

export function HomeOrbitRating({ result, onOpen, children, overall }: OrbitProps & { result: RatingResult }) {
  const track = overall ? result.profile?.overall : result.profile?.LR;
  const remaining = Math.max(0, MIN_RATED_ANSWERS - (track?.count ?? 0));

  return (
    <>
      <div className="student-orbit-rating">
        <span>{overall ? "Overall rating" : "LR rating"}</span>
        {result.loading ? <span role="status">Loading</span>
          : !result.profile ? <span>Unavailable</span>
          : remaining > 0 ? <span>{remaining} more {remaining === 1 ? "question" : "questions"}</span>
          : <strong>{Math.round(track.rating)}</strong>}
      </div>
      <OrbitLaunch overall={overall} onOpen={onOpen}>{children}</OrbitLaunch>
    </>
  );
}

function OrbitLaunch({ overall, onOpen, children }: OrbitProps) {
  const start = (
        <button
          type="button"
          className="student-orbit-drill"
          aria-label="Start LR Smart Drill"
          onClick={() => onOpen(`/drill?${launchDrill({ kind: "smart-drill", options: { returnTo: "/classroom" } })}`)}
        >
          {overall && "LR"}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" aria-hidden="true">
            <path d="M13.5 3 5 13h6l-1 8 9-11h-6l.5-7Z" />
          </svg>
        </button>
  );
  return (
    <>
      <div className="student-orbit-stage">
        {children}
        {overall ? <Tip label="LR Smart Drill" detail="One question at a time, picked from your answers" side="top">{start}</Tip> : start}
      </div>
      <span className="student-orbit-title" aria-hidden="true">LR Smart Drill</span>
    </>
  );
}
