import { TimedWorkClient, type TimedObject } from "@/lib/timedWorkClient";
import * as DialogPrimitive from "@radix-ui/react-dialog";
/**
 * The Testing Centre.
 *
 * One stage with two choices, and only two: sit one real section, or sit a full practice test.
 * Both are things you do under a clock with nothing revealed until the end,
 * which is what separates this room from Drill next door — drilling is practice
 * you stop and think inside, and a sitting is not. Keeping them apart is the
 * whole reason this is its own rail entry: nobody should start a 35:00 clock
 * while looking for a ten-question warm-up.
 *
 * Neither door owns a question runner. The section door hands off to
 * SectionSelector, which this page is the only consumer of; the practice-test
 * door hands off to the same two runners, one leg at a time.
 */
import * as React from "react";
import { parseWorkIdentity, withWorkIdentity } from '@/lib/studentWorkIdentity';
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useQuery } from "@tanstack/react-query";
import { useQuestionBank } from "@/contexts/QuestionBankContext";
import { useAuth } from "@/contexts/AuthContext";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { supabase } from "@/integrations/supabase/client";
import { useUserSettings } from "@/contexts/UserSettingsContext";
import { SectionSelector, type ChosenSection } from "@/components/drill/SectionSelector";
import { AccommodationNote } from "@/components/drill/SectionTimingPicker";
import { PrepTestCombobox } from "@/components/testing/PrepTestCombobox";
import { SheetStage } from "@/components/testing/sheet-stage/SheetStage";
import { examSheets, sectionLine, testLine, type PickedExam } from "@/components/testing/sheet-stage/examSheets";
import { loadAllIndexPassages } from "@/features/rc/lib/rcBank";
import { buildRcSections, type RcSection } from "@/features/rc/lib/rcSections";
import {
  buildPracticeTests,
  formatPracticeTestClock,
  legLabel,
  practiceTestPaces,
  practiceTestSectionSeconds,
  practiceTestRaw,
  practiceTestScaled,
  type PracticeTestBlueprint,
  type PracticeTestPaceId,
  type PracticeTestRun,
} from "@/lib/practiceTest";
import {
  abandonAccountPracticeTestRun,
  listAccountPracticeTestRuns,
} from "@/lib/practiceTestStore";
import { prepareOfficialPracticeTest } from '@/lib/timedPracticeTestEntry';
import { practiceTestPath } from "@/lib/practiceTestRunner";
import { PracticeExamsNav } from "./PracticeExamsNav";
import { listPracticeSectionAttempts, type PracticeSectionAttempt } from "@/lib/practiceSectionAttempts";
import { newSectionStartIntent } from "@/lib/timedSectionAdoption";
import { readTrainingRetake } from "@/lib/trainingSittings";
import "./testing-centre.css";
import "./practice-exams.css";

type Door = null | "section" | "test";

/** The panel both doors open into. Named so a door can point at it. */
const PANEL_ID = "testing-door-panel";

/**
 * RC sections, loaded only once something needs them.
 *
 * This used to run on mount, which pulled the whole Reading Comprehension index
 * across the wire to render two buttons. Only the practice-test door needs it —
 * the section door asks SectionSelector for its own — so it waits for `enabled`.
 */
function useRcSections(enabled: boolean) {
  const [sections, setSections] = React.useState<RcSection[] | null>(null);
  const [counts, setCounts] = React.useState<ReadonlyMap<number, number>>(() => new Map());
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadAllIndexPassages()
      .then((passages) => {
        if (cancelled) return;
        setSections(buildRcSections(passages));
        setCounts(new Map(passages.map((p) => [p.passageId, p.questionCount])));
      })
      .catch(() => {
        if (!cancelled) setError("Reading Comprehension sections could not be loaded.");
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { sections, counts, error };
}

/**
 * A status line that assistive tech is actually told about.
 *
 * Every wait on this page used to be a plain paragraph that appeared and
 * disappeared in silence: a screen reader user pressed a door and heard
 * nothing until they went looking.
 */
function Working({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="flex items-center gap-3 py-4 text-sm"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {children}
    </div>
  );
}

function PracticeTestSelector({
  tests,
  onBegin,
  assignedOnly = false,
  initialPt = null,
  onChoose,
  onBack,
}: {
  tests: PracticeTestBlueprint[];
  assignedOnly?: boolean;
  initialPt?: number | null;
  /** Told which PrepTest is chosen, so the page around the form can show it. */
  onChoose?: (pt: number | null) => void;
  /** Back to choosing how to pick, when there was such a step. */
  onBack?: () => void;
  onBegin: (
    blueprint: PracticeTestBlueprint,
    pace: PracticeTestPaceId,
    sectionSeconds: number | null,
  ) => void;
}) {
  const [pt, setPt] = React.useState<number | null>(initialPt);
  const { settings, profileTimingStatus } = useUserSettings();
  const profileBaseMinutes =
    settings.defaultTimingMode === "52.5" ? 52.5 : settings.defaultTimingMode === "70" ? 70 : 35;
  const [explicitBaseMinutes, setExplicitBaseMinutes] = React.useState<number | null>(null);
  const [pace, setPace] = React.useState<PracticeTestPaceId>(() =>
    settings.defaultTimingMode === "unlimited" ? "untimed" : "standard",
  );
  const paceTouched = React.useRef(false);
  const checkingProfileTiming = profileTimingStatus === "loading" && !paceTouched.current;
  const activePace: PracticeTestPaceId = paceTouched.current
    ? pace
    : settings.defaultTimingMode === "unlimited" ? "untimed" : "standard";

  /**
   * The student's own standard clock, the same reading the section door takes
   * (SectionSelector's baseMinutes). Every pace here is a percentage of this,
   * so "Standard" is their normal section rather than a flat 35 minutes. This
   * door ignored the setting entirely before, which meant the same two words
   * named two different clocks in one room.
   */
  const baseMinutes = explicitBaseMinutes ?? profileBaseMinutes;
  const paces = React.useMemo(() => practiceTestPaces(baseMinutes * 60), [baseMinutes]);
  const sectionSeconds = practiceTestSectionSeconds(activePace, baseMinutes * 60);

  // The combobox orders its own rows newest-first. This page still needs the
  // blueprint behind the chosen number, for the shape table below.
  const ptOptions = React.useMemo(
    () => tests.map((t) => ({ pt: t.pt, detail: `${t.questionCount} questions` })),
    [tests],
  );
  const chosen = tests.find((t) => t.pt === pt) ?? null;
  const chosenPt = chosen?.pt ?? null;
  React.useEffect(() => onChoose?.(chosenPt), [chosenPt, onChoose]);
  const clock = formatPracticeTestClock(sectionSeconds);
  const beginHintId = React.useId();

  if (tests.length === 0 && assignedOnly) {
    return (
      <div className="testing-panel">
        <p className="testing-note">
          No practice test has been assigned to you yet. When Joshua assigns
          one, it will be here.
        </p>
      </div>
    );
  }

  if (tests.length === 0) {
    return (
      <div className="testing-panel">
        <p className="testing-note">
          No PrepTest in the bank currently has the two full Logical Reasoning
          sections and the full Reading Comprehension section a sitting needs.
          You can still take a single section.
        </p>
      </div>
    );
  }

  return (
    <div className="testing-panel exam-test-form">
      <div className="testing-field">
        <label htmlFor="testing-pt" id="testing-pt-label">
          PrepTest
        </label>
        <PrepTestCombobox
          emptyMessage="No PrepTest by that number can be sat end to end."
          id="testing-pt"
          labelId="testing-pt-label"
          onChange={setPt}
          options={ptOptions}
          value={pt}
        />
      </div>

      <div className="testing-field">
        <label htmlFor="testing-pace" id="testing-pace-label">
          Timing
        </label>
        {checkingProfileTiming ? <p className="testing-note" id={beginHintId} role="status">Checking profile timing…</p> : <><Select value={activePace} onValueChange={(v) => {
          paceTouched.current = true;
          setExplicitBaseMinutes(baseMinutes);
          setPace(v as PracticeTestPaceId);
        }}>
          <SelectTrigger
            id="testing-pace"
            aria-labelledby="testing-pace-label testing-pace"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="testing-menu">
            {paces.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.label}
                {p.sectionSeconds === null
                  ? " · no clock"
                  : ` · ${Math.round(p.sectionSeconds / 60)} min a section`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {/* The section door has carried this since its timing control was
            built. Without it this door offered accommodations while saying
            nothing about the standing setting those percentages are taken
            from, on the longer of the two commitments. */}
        <p className="testing-note">
          {explicitBaseMinutes !== null && explicitBaseMinutes !== profileBaseMinutes
            ? 'Your selected timing is kept. New setups use your updated profile timing.'
            : <AccommodationNote baseMinutes={profileBaseMinutes} />}
        </p>
        </>}
      </div>

      {chosen && (
        <>
          <div className="testing-shape">
            {chosen.legs.map((leg, i) => (
              <div className="testing-shape-row" key={`${leg.kind}-${leg.section}`}>
                <b>Section {i + 1}</b>
                <span>{legLabel(leg as never)}</span>
                <em>
                  {leg.questionCount} questions
                  {!checkingProfileTiming && clock ? <i>, {clock}</i> : ""}
                </em>
              </div>
            ))}
          </div>
          <p className="testing-note">
            {chosen.questionCount} scored questions, with a ten-minute break
            after the second section.
          </p>
          {/* The clock is read from the chosen pace rather than printed as
              35:00. It was hard-coded, which stopped being true the moment this
              door started honouring the student's own timing mode: an
              accommodated student saw 52:30 on the control and "the real 35:00"
              in the paragraph under it. The clause drops out entirely when
              there is no clock, rather than asserting a number for a sitting
              that is not being timed. */}
          {!chosen.rcFullLength && (
            <p className="testing-note">
              The Reading Comprehension section on this PrepTest runs a few
              questions short, because only questions with a published
              explanation can be drilled. All four passages are there
              {!checkingProfileTiming && clock ? ` and the clock is the real ${clock}` : ""}, so the
              reading load is unchanged. Your score is simply out of{" "}
              {chosen.questionCount} rather than the high seventies.
            </p>
          )}
        </>
      )}

      {/* Not `disabled`. A disabled button is skipped by Tab, so a keyboard
          user never meets it and never learns why the door will not open;
          and this room paints it only half a shade lighter, so a sighted
          student pressed it and got nothing. It stays focusable, says it is
          unavailable, and a press on it goes to the field that is missing.
          The line beside it names the missing field for everyone, and is a
          live region so the change is heard when the PrepTest is chosen. */}
      <div className="testing-actions">
        <Button
          aria-disabled={!chosen || checkingProfileTiming}
          aria-describedby={chosen && !checkingProfileTiming ? undefined : beginHintId}
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          onClick={() => {
            if (checkingProfileTiming) return;
            if (chosen) {
              onBegin(chosen, activePace, sectionSeconds);
              return;
            }
            document.getElementById("testing-pt")?.focus();
          }}
        >
          Begin practice test
        </Button>
        {onBack && <button type="button" className="exam-back" onClick={onBack}>Back</button>}
        {!checkingProfileTiming && <p className="testing-note testing-actions-hint" id={beginHintId} role="status">
          {chosen ? null : "Choose a PrepTest above to begin."}
        </p>}
      </div>
    </div>
  );
}

const PrepTestNumber = ({ pt }: { pt: number }) => (
  <span className="exam-row-pt"><small>PrepTest</small> <b>{pt}</b></span>
);

/** One mark per question, inked up to the number answered. The count is said in words beside it and to a screen reader. */
function QuestionTicks({ label, answered, total, submitted = false, current = false }: {
  label: string;
  answered?: number;
  total: number;
  submitted?: boolean;
  current?: boolean;
}) {
  const count = Math.max(1, total || 25);
  const done = Math.min(count, Math.max(0, answered ?? 0));
  const percent = submitted ? 100 : (done / count) * 100;
  const detail = submitted ? "Submitted" : answered == null && current
    ? "Saved answer count unavailable"
    : `${done} of ${count} answered`;
  return (
    <div
      className="exam-ticks"
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(percent)}
      aria-valuetext={detail}
      title={detail}
      style={{ "--ticks": count, "--inked": `${percent}%` } as React.CSSProperties}
    />
  );
}

export function ResumeList({
  runs,
  sections,
  onResume,
  onResumeSection,
  onDiscard,
}: {
  runs: PracticeTestRun[];
  sections: PracticeSectionAttempt[];
  onResume: (run: PracticeTestRun) => void;
  onResumeSection: (href: string) => void;
  onDiscard: (run: PracticeTestRun) => void;
}) {
  // Discard marks an exam abandoned while preserving its saved account record,
  // and it did that on one click with no confirm and no undo. Below 560px
  // .testing-shape-actions goes full width, which puts it exactly where a thumb
  // lands. The confirm is inline rather than a dialog: this room has no modal,
  // and a two-option question that belongs to one row does not need one.
  const [confirming, setConfirming] = React.useState<string | null>(null);
  const keepRef = React.useRef<HTMLButtonElement | null>(null);

  // Focus the safe option, never the destructive one. A keyboard user who
  // pressed Enter on Discard would otherwise be a single Enter away from the
  // deletion this confirm exists to prevent. Moving focus is also what
  // announces the state change: the group carries the question as its name, so
  // a screen reader reads what is being asked before it reads the choice.
  React.useEffect(() => {
    if (confirming) keepRef.current?.focus();
  }, [confirming]);

  // A sitting can leave from under an open confirm (resumed in another tab,
  // cleared elsewhere). Without this the row is stuck asking about something
  // that is no longer there.
  React.useEffect(() => {
    if (confirming && !runs.some((run) => run.id === confirming)) {
      setConfirming(null);
    }
  }, [runs, confirming]);

  if (runs.length === 0 && sections.length === 0) return null;
  return (
    <section className="exam-list exam-open" aria-labelledby="exams-unfinished">
      <h2 id="exams-unfinished">Unfinished <span>{runs.length + sections.length}</span></h2>
      <ul>
        {runs.map((run) => {
          const leg = run.legs[run.currentLeg];
          return (
            <li className="exam-row" key={run.id}>
              <PrepTestNumber pt={run.pt} />
              <div className="exam-row-what">
                <strong>Full exam</strong>
                <small>
                  Section {Math.min(run.currentLeg + 1, run.legs.length)} of {run.legs.length}
                  {leg?.answered != null && !leg.completedAt && `, ${leg.answered} of ${leg.questionCount} answered`}
                </small>
                <ol className="exam-ticks-row" aria-label="Section progress">
                  {run.legs.map((step, index) => (
                    <li key={index} aria-current={index === run.currentLeg ? "step" : undefined}>
                      <QuestionTicks
                        label={`Section ${index + 1}`}
                        answered={step.answered}
                        total={step.questionCount}
                        submitted={Boolean(step.completedAt)}
                        current={index === run.currentLeg}
                      />
                    </li>
                  ))}
                </ol>
              </div>
              {/* Each control names the sitting it acts on: rows of "Resume" and
                  "Discard" are indistinguishable to a screen reader otherwise. */}
              {confirming === run.id ? (
                <div className="exam-row-actions" role="group" aria-label={`Discard the unfinished PrepTest ${run.pt} exam?`}>
                  <span>Discard this exam?</span>
                  <button
                    type="button"
                    className="exam-quiet"
                    onClick={() => {
                      onDiscard(run);
                      setConfirming(null);
                    }}
                    aria-label={`Yes, discard the unfinished PrepTest ${run.pt} exam`}
                  >
                    Discard
                  </button>
                  <button
                    ref={keepRef}
                    type="button"
                    className="exam-pill"
                    onClick={() => setConfirming(null)}
                    aria-label={`Keep the unfinished PrepTest ${run.pt} exam`}
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <div className="exam-row-actions">
                  {run.timedContractVersion == null && (
                    <button
                      type="button"
                      className="exam-quiet"
                      onClick={() => setConfirming(run.id)}
                      aria-label={`Discard the unfinished PrepTest ${run.pt} exam`}
                    >
                      Discard
                    </button>
                  )}
                  <button type="button" className="exam-pill" onClick={() => onResume(run)} aria-label={`Resume PrepTest ${run.pt}`}>
                    Resume
                  </button>
                </div>
              )}
            </li>
          );
        })}
        {sections.map((section) => (
          <li className="exam-row" key={`${section.kind}-${section.id}`}>
            <PrepTestNumber pt={section.preptest} />
            <div className="exam-row-what">
              <strong>
                {section.kind === "lr-section" ? "Logical Reasoning" : "Reading Comprehension"}
                {section.training && <em>Training</em>}
              </strong>
              <small>Section {section.section}, {section.answered} of {section.total} answered</small>
              {section.total > 0 && (
                <div className="exam-ticks-row">
                  <QuestionTicks
                    label={`PrepTest ${section.preptest} section ${section.section} questions answered`}
                    answered={section.answered}
                    total={section.total}
                    current
                  />
                </div>
              )}
            </div>
            <div className="exam-row-actions">
              <button
                type="button"
                className="exam-pill"
                onClick={() => onResumeSection(section.href)}
                aria-label={`Resume PrepTest ${section.preptest} section ${section.section}`}
              >
                Resume
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The PrepTests this student was assigned. Only read for a student without the
 * Practice tests switch: with it, the whole bank is theirs. Without it, the
 * room holds exactly what Joshua assigned, one sitting per assignment.
 */
function useAssignedPrepTests(enabled: boolean, userId: string | undefined) {
  return useQuery<number[]>({
    queryKey: ["assigned-preptests", userId],
    enabled: enabled && !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("practice_test_assignments" as never)
        .select("pt")
        .eq("student_id", userId!)
        .neq("status", "archived");
      if (error) throw error;
      return ((data ?? []) as Array<{ pt: number }>).map((row) => row.pt);
    },
  });
}

export default function TestingCentre() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const selectedPt = Number(searchParams.get("pt")) || null;
  const { manifest, isLoading, error } = useQuestionBank();
  const { user } = useAuth();
  const permissions = useUserPermissions();
  const assignedOnly = !permissions.loading && !permissions.is_admin && !permissions.has_practice_access;
  const { data: assignedPts } = useAssignedPrepTests(assignedOnly, user?.id);
  // An assigned-only student has one door: the sittings they were given. The
  // section door runs through Drill, which is a switch they do not have.
  const view = searchParams.get("view");
  const retake = React.useMemo(() => readTrainingRetake(searchParams), [searchParams]);
  const requestedDoor: Door = assignedOnly || selectedPt || view === "test" ? "test" : view === "section" ? "section" : null;
  const [door, setDoor] = React.useState<Door>(requestedDoor);
  // The top bar can ask for the same setup twice. The address is the same the second time, so each visit counts.
  const { key: visit } = useLocation();
  const lastVisit = React.useRef(visit);
  React.useEffect(() => {
    setDoor(requestedDoor);
    if (lastVisit.current === visit) return;
    lastVisit.current = visit;
    setSelection(retake ? "specific" : null);
    setRandomPt(null);
  }, [requestedDoor, selectedPt, view, visit, retake]);
  const [chosenSection, setChosenSection] = React.useState<ChosenSection | null>(null);
  const [chosenPt, setChosenPt] = React.useState<number | null>(null);
  const { sections: rcSections, counts: passageCounts, error: rcError } = useRcSections(door === "test" || chosenSection?.kind === "rc");
  const [actionError, setActionError] = React.useState<string | null>(null);
  const runsQuery = useQuery({
    queryKey: ["practice-exam-runs", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const ownerId = user!.id;
      const savedRuns = await listAccountPracticeTestRuns(ownerId);
      return Promise.all(savedRuns.map(async (run) => {
        if (run.status !== "in-progress" || run.timedContractVersion == null) return run;
        try {
          const { parent, checkpoint } = await new TimedWorkClient(ownerId, run.id).refresh();
          if (!checkpoint || parent.current_leg !== run.currentLeg) return run;
          const record = checkpoint.record as TimedObject | undefined;
          const attempts = checkpoint.kind === "lr" ? record?.attempts : checkpoint.attempts;
          if (!Array.isArray(attempts)) return run;
          const answers = attempts.filter((attempt: TimedObject) => /^[A-E]$/.test(String(attempt.selected_answer ?? attempt.selected)));
          return {
            ...run,
            legs: run.legs.map((leg, index) => index === run.currentLeg && !leg.completedAt
              ? { ...leg, answered: Math.min(answers.length, leg.questionCount) }
              : leg),
          };
        } catch {
          // Saved runs remain resumable even if their checkpoint cannot be read.
          return run;
        }
      }));
    },
  });
  const sectionsQuery = useQuery({
    queryKey: ["practice-section-attempts", user?.id],
    enabled: !!user?.id,
    queryFn: () => listPracticeSectionAttempts(user!.id),
  });
  const runs = (runsQuery.data ?? []).filter((run) =>
    run.status === "in-progress" && (!assignedOnly || !!assignedPts?.includes(run.pt)),
  );
  const canResumeSection = permissions.is_admin || permissions.has_drill_access;
  const sections = canResumeSection
    ? (sectionsQuery.data ?? []).filter((section) => section.status === "in-progress")
    : [];

  const tests = React.useMemo(() => {
    const all = manifest && rcSections ? buildPracticeTests(manifest, rcSections) : [];
    if (!assignedOnly) return all;
    const allowed = new Set(assignedPts ?? []);
    return all.filter((t) => allowed.has(t.pt));
  }, [manifest, rcSections, assignedOnly, assignedPts]);

  const completed = [
    ...(runsQuery.data ?? []).filter((run) => run.status === "complete" && (!assignedOnly || assignedPts?.includes(run.pt))).map((run) => {
      const { correct, total } = practiceTestRaw(run);
      const scored = run.legs.every((leg) => leg.correct != null);
      return {
        pt: run.pt,
        name: "Full exam",
        training: false,
        detail: scored ? `${correct} of ${total} correct` : "Score unavailable",
        score: scored ? { value: String(practiceTestScaled(run)), unit: "estimated" } : null,
        at: run.createdAt,
        href: practiceTestPath(run.id),
      };
    }),
    ...(sectionsQuery.data ?? []).filter((section) => section.status === "completed" && canResumeSection).map((section) => ({
      pt: section.preptest,
      name: section.kind === "lr-section" ? "Logical Reasoning" : "Reading Comprehension",
      training: Boolean(section.training),
      detail: section.correct == null ? `Section ${section.section}, score unavailable` : `Section ${section.section}`,
      score: section.correct == null ? null : { value: String(section.correct), unit: `of ${section.total}` },
      at: section.startedAt,
      href: section.href,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const beginTest = async (
    blueprint: PracticeTestBlueprint,
    pace: PracticeTestPaceId,
    sectionSeconds: number | null,
  ) => {
    if (!user) return;
    setActionError(null);
    try {
      const runId = await prepareOfficialPracticeTest(user.id, blueprint.pt, pace, sectionSeconds);
      const identity=parseWorkIdentity(searchParams.toString());
      // Carry the requested assignment only when the student starts that PT.
      navigate(identity && blueprint.pt===selectedPt ? withWorkIdentity(practiceTestPath(runId),identity) : practiceTestPath(runId));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "This exam is unavailable. Try again before starting.");
    }
  };

  const discard = async (run: PracticeTestRun) => {
    if (!user) return;
    setActionError(null);
    try {
      if (run.timedContractVersion != null) { navigate(practiceTestPath(run.id)); return; }
      await abandonAccountPracticeTestRun(user.id, run);
      await runsQuery.refetch();
    } catch {
      setActionError("This exam could not be discarded. It is still saved to your account.");
    }
  };

  const [selection, setSelection] = React.useState<"specific" | "random" | null>(() => (retake ? "specific" : null));
  const [randomPt, setRandomPt] = React.useState<number | null>(null);
  const launchButton = React.useRef<HTMLButtonElement | null>(null);
  const openSetup = (next: Door, button: HTMLButtonElement) => {
    launchButton.current = button;
    setActionError(null);
    setSelection(null);
    setRandomPt(null);
    setDoor(next);
  };
  const setupSelected = Boolean(selection || selectedPt || assignedOnly);
  const backToChoice = selectedPt || assignedOnly ? undefined : () => { setActionError(null); setSelection(null); setRandomPt(null); };
  const choosingSection = door === "section" && !setupSelected;
  // The choice can be made before the list has loaded, so the pick waits for the list, never the student for the button.
  React.useEffect(() => {
    if (door === "test" && selection === "random" && randomPt === null && tests.length) setRandomPt(tests[Math.floor(Math.random() * tests.length)].pt);
  }, [door, selection, randomPt, tests]);

  // Focus follows the step. Choosing removes the button that was pressed, which would drop a keyboard user at the top of the page.
  const setupRef = React.useRef<HTMLDivElement | null>(null);
  const stageRef = React.useRef<HTMLElement | null>(null);
  const lastStep = React.useRef(setupSelected);
  React.useEffect(() => {
    if (!door) return;
    const stepped = lastStep.current !== setupSelected;
    lastStep.current = setupSelected;
    if (!setupSelected && stepped) setupRef.current?.querySelector<HTMLElement>(".exam-choices button")?.focus({ preventScroll: true });
    else if (setupSelected && !setupRef.current?.contains(document.activeElement)) setupRef.current?.focus({ preventScroll: true });
    // On a phone the lower choice can be pressed with the top of the stage already out of view.
    if ((stageRef.current?.getBoundingClientRect().top ?? 0) < 0) stageRef.current?.scrollIntoView?.({ block: "start" });
  }, [door, setupSelected]);
  React.useEffect(() => { if (door !== "section" || !setupSelected) setChosenSection(null); }, [door, setupSelected]);
  React.useEffect(() => { if (door !== "test" || !setupSelected) setChosenPt(null); }, [door, setupSelected]);

  const { settings, profileTimingStatus } = useUserSettings();
  const minutes = profileTimingStatus === "loading" ? undefined
    : settings.defaultTimingMode === "unlimited" ? null : Number(settings.defaultTimingMode) || 35;
  const chosenTest = tests.find((t) => t.pt === chosenPt) ?? null;
  const [lit, setLit] = React.useState<Door>(null);
  const picked = React.useMemo<PickedExam>(() => {
    const groupsOf = (questionCount: number, passageIds?: number[]) => {
      const each = passageIds?.map((id) => passageCounts.get(id) ?? 0) ?? [];
      return each.length && each.every(Boolean) ? each : [questionCount];
    };
    if (chosenSection) return { kind: "section", pt: chosenSection.pt, section: chosenSection.section, groups: groupsOf(chosenSection.questionCount, chosenSection.passageIds) };
    if (chosenTest) return { kind: "test", pt: chosenTest.pt, sections: chosenTest.legs.map((leg) => groupsOf(leg.questionCount, leg.passageIds)) };
    return null;
  }, [chosenSection, chosenTest, passageCounts]);
  const sheets = React.useMemo(() => examSheets(minutes, picked), [minutes, picked]);
  const zone = (name: "section" | "test") => ({
    type: "button" as const,
    className: "exam-zone",
    "data-zone": name,
    "aria-expanded": door === name,
    "aria-controls": PANEL_ID,
    "aria-haspopup": "dialog" as const,
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => { setLit(null); openSetup(name, event.currentTarget); },
    onPointerEnter: (event: React.PointerEvent) => { if (event.pointerType === "mouse") setLit(name); },
    onPointerLeave: () => setLit(null),
    onFocus: (event: React.FocusEvent<HTMLButtonElement>) => { if (event.currentTarget.matches(":focus-visible")) setLit(name); },
    onBlur: () => setLit(null),
  });

  return (
    <>
      <PracticeExamsNav />
      <h1 className="classroom-title exam-title">Practice Exams</h1>

      {/* One stage. The glass sheets behind the words are decoration; the two buttons cover the halves they stand in.
          Choosing keeps the object on the stage and brings its setup up beside it, so nothing covers the page. */}
      <section
        ref={stageRef}
        className="exam-stage"
        aria-label="Start an exam"
        data-open={door ?? undefined}
        data-step={door ? (setupSelected ? "form" : "choice") : undefined}
        data-only={assignedOnly || undefined}
      >
        <SheetStage open={door} lit={lit} sheets={sheets} blank={picked !== null} />
        {!assignedOnly && <span aria-hidden="true" data-sheet-slot="section" />}
        <span aria-hidden="true" data-sheet-slot="test" />
        <span aria-hidden="true" data-sheet-slot="open" data-object={door ?? undefined} />

        {!assignedOnly && (
          <button {...zone("section")}>
            <span className="exam-zone-text">
              <span className="exam-zone-title">Take a section <i><ArrowRight size={18} aria-hidden="true" /></i></span>
              <span className="exam-zone-line">{sectionLine(minutes)}</span>
            </span>
          </button>
        )}
        <button {...zone("test")}>
          <span className="exam-zone-text">
            <span className="exam-zone-title">Take a practice test <i><ArrowRight size={18} aria-hidden="true" /></i></span>
            <span className="exam-zone-line">{testLine(minutes)}</span>
          </span>
        </button>

        {/* What is on the stage, in words. The form says the same to a screen reader. */}
        {door && (
          <p className="exam-now" aria-hidden="true">
            <b>{door === "section" ? "Take a section" : "Take a practice test"}</b>
            <span>
              {chosenSection ? `PrepTest ${chosenSection.pt}, section ${chosenSection.section}, ${chosenSection.questionCount} questions`
                : chosenTest ? `PrepTest ${chosenTest.pt}, ${chosenTest.questionCount} questions`
                  : door === "section" ? sectionLine(minutes) : testLine(minutes)}
            </span>
          </p>
        )}

        <DialogPrimitive.Root modal={false} open={Boolean(door)} onOpenChange={(open) => { if (!open) setDoor(null); }}>
          <DialogPrimitive.Content ref={setupRef} id={PANEL_ID} className="exam-setup" key={door}
            {...(setupSelected ? {} : { "aria-describedby": undefined })}
            onInteractOutside={(event) => event.preventDefault()}
            onCloseAutoFocus={(event) => {
              if (!launchButton.current) return;
              event.preventDefault();
              launchButton.current.focus();
            }}>
            <DialogPrimitive.Title className={setupSelected ? "sr-only" : undefined}>
              {door === "section" ? "Choose a section" : "Choose a practice test"}
            </DialogPrimitive.Title>
            {setupSelected && (
              <DialogPrimitive.Description className="sr-only">
                Review your selection and timing before starting.
              </DialogPrimitive.Description>
            )}
            {!setupSelected && (
              <div className="exam-choices">
                <button type="button" onClick={() => setSelection("specific")}>
                  <strong>{choosingSection ? "Pick a PrepTest and section" : "Pick a PrepTest"}</strong>
                  <ArrowRight size={20} aria-hidden="true" />
                </button>
                <button type="button"
                  aria-labelledby="exam-choice-random-label"
                  aria-describedby="exam-choice-random-detail"
                  onClick={() => setSelection("random")}>
                  <strong id="exam-choice-random-label">Let me choose for you</strong>
                  <span id="exam-choice-random-detail">
                    {choosingSection ? "Review a random Logical Reasoning section before you start." : "Review a random PrepTest before you start."}
                  </span>
                  <ArrowRight size={20} aria-hidden="true" />
                </button>
              </div>
            )}
            {setupSelected && (
              door === "section" ? (
                <div className="testing-panel testing-section-setup">
                  {isLoading && <Working>Loading questions…</Working>}
                  {!isLoading && error && <p className="testing-note">{error}</p>}
                  {!isLoading && !error && manifest && (
                    <SectionSelector
                      manifest={manifest}
                      hideStatus
                      ownerId={user?.id}
                      randomizeOnOpen={selection === "random"}
                      initialSection={selection === "specific" ? retake ?? undefined : undefined}
                      onStartSection={(config) =>
                        navigate("/drill", {
                          state: {
                            mode: "full-section",
                            config,
                            returnTo: "/practice/exams",
                            startSection: user ? newSectionStartIntent(user.id, config.pt, config.section) : undefined,
                          },
                        })
                      }
                      onStartRcSection={(href, state) => navigate(href, { state })}
                      onCancel={backToChoice ?? (() => setDoor(null))}
                      cancelLabel={backToChoice ? "Back" : undefined}
                      onSectionChange={setChosenSection}
                    />
                  )}
                </div>
              ) : door === "test" ? (
                <div>
                  {(isLoading || (!rcSections && !rcError)) && (
                    <div className="testing-panel">
                      <Working>Working out which PrepTests can be sat end to end…</Working>
                    </div>
                  )}
                  {!isLoading && (error || rcError) && (
                    <div className="testing-panel">
                      <p className="testing-note">{error || rcError}</p>
                    </div>
                  )}
                  {!isLoading && !error && !rcError && manifest && rcSections && (selection !== "random" || randomPt !== null || !tests.length) && (
                    <PracticeTestSelector tests={tests} onBegin={beginTest} assignedOnly={assignedOnly} initialPt={randomPt ?? selectedPt} onChoose={setChosenPt} onBack={backToChoice} />
                  )}
                </div>
              ) : null
            )}
            {actionError && <p className="testing-note" role="alert">{actionError}</p>}
            <DialogPrimitive.Close aria-label="Close setup" className="exam-setup-close"><X size={20} aria-hidden="true" /></DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPrimitive.Root>
      </section>

      {(runsQuery.isLoading || sectionsQuery.isLoading) && <Working>Loading your unfinished work…</Working>}
      {runsQuery.isError && <p className="testing-note" role="alert">Your saved exams could not be loaded. Refresh to try again.</p>}
      {sectionsQuery.isError && <p className="testing-note" role="alert">Your saved sections could not be loaded. Refresh to try again.</p>}
      {!door && actionError && <p className="testing-note" role="alert">{actionError}</p>}
      <div className="exam-lists">
        <ResumeList
          runs={runs}
          sections={sections}
          onResume={(run) => navigate(practiceTestPath(run.id))}
          onResumeSection={(href) => navigate(href)}
          onDiscard={discard}
        />
        {completed.length > 0 && (
          <section className="exam-list exam-done" aria-labelledby="exams-completed">
            <h2 id="exams-completed">Completed</h2>
            <ul>
              {completed.slice(0, 3).map((entry) => (
                <li key={entry.href}>
                  <Link className="exam-row" to={entry.href} state={{ viewResults: true }}>
                    <PrepTestNumber pt={entry.pt} />
                    <span className="exam-row-what">
                      <strong>{entry.name}{entry.training && <em>Training</em>}</strong>
                      <small>{entry.detail}</small>
                    </span>
                    {entry.score && <span className="exam-row-score"><b>{entry.score.value}</b> <small>{entry.score.unit}</small></span>}
                    <ArrowRight size={17} aria-hidden="true" />
                    <span className="sr-only">View results</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link className="exam-more" to="/practice/exams/attempts?status=completed">All completed attempts<ArrowRight size={16} aria-hidden="true" /></Link>
          </section>
        )}
      </div>
    </>
  );
}
