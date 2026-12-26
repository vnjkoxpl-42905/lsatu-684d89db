import { lazy, Suspense, useState } from "react";
import { Grid2X2 } from "lucide-react";
import "./teacher-dock.css";

const ConnectedTeacherDock = lazy(() => import("./ConnectedTeacherDock"));

export default function ClassroomTeacherDock({ actorId }: { actorId: string }) {
  const [activated, setActivated] = useState(false);
  const launcher = (
    <nav className="obs-dock teacher-quick-dock" aria-label="Teacher dock" data-expanded="false">
      <button type="button" className="teacher-dock-launcher" aria-expanded={false}
        aria-busy={activated} aria-label="Open quick actions" onClick={() => setActivated(true)}>
        <Grid2X2 aria-hidden="true" strokeWidth={1.75} />
      </button>
    </nav>
  );

  return (
    <div className="home-desk home-obs classroom-teacher-dock" data-motion-skip>
      <Suspense fallback={launcher}>
        {activated ? <ConnectedTeacherDock actorId={actorId} /> : launcher}
      </Suspense>
    </div>
  );
}
