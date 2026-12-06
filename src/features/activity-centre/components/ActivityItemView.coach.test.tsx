import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SEED_ACTIVITIES } from "../content";
import { ActivityItemView } from "./ActivityItemView";

// The activity-coach edge function judges by whatever rubric it is given, and
// its built-in default is Negation Station's. Before per-Activity briefs
// existed, every Activity was judged as a negation drill. Since source-bound
// grading (2026-10-01) the server loads the Activity, its items and its own
// brief from the assignment or preview it is told about. The client must send
// only that source identity and the student's answer: never a rubric, prompt
// or answer key it could have tampered with.

const invoke = vi.fn();
const OWNER = "11111111-1111-4111-8111-111111111111";
const SOURCE = { sourceKind: "assignment" as const, sourceId: "12345678-1234-4123-8123-123456789012" };

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: OWNER } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: OWNER } }, error: null }) },
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
  },
}));

vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));

function renderItem(activityIndex: number, withCoach: boolean) {
  const activity = SEED_ACTIVITIES[activityIndex];
  const item = activity.items[0];
  render(
    <ActivityItemView
      item={item}
      format={activity.item_format}
      isLast={false}
      coach={withCoach ? activity.instructions.coach : undefined}
      coachSource={SOURCE}
      onResolved={vi.fn()}
      onRecord={vi.fn().mockResolvedValue(undefined)}
      onNext={vi.fn()}
    />,
  );
  return { activity, item };
}

async function submit(text: string) {
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: text } });
  const button = screen
    .getAllByRole("button")
    .find((b) => /check|submit/i.test(b.textContent ?? ""));
  fireEvent.click(button!);
  await waitFor(() => expect(invoke).toHaveBeenCalled());
  return invoke.mock.calls[0][1].body as Record<string, unknown>;
}

describe("ActivityItemView sends a source-bound Coach request", () => {
  beforeEach(() => {
    localStorage.clear();
    invoke.mockReset();
    invoke.mockResolvedValue({ data: { verdict: "correct", feedback: "Yes." }, error: null });
  });

  // Filtered on the format: spoken sections and the paper-first Conditional
  // Rephrase activity never enter this prose path.
  it.each(
    SEED_ACTIVITIES.map((a, i) => [a.slug, i, a.item_format] as const)
      .filter(([, , format]) => format === "free-text")
      .map(([slug, i]) => [slug, i] as const),
  )(
    "%s sends its source and answer, never its own rubric or key",
    async (_slug, index) => {
      const { item } = renderItem(index, true);
      const body = await submit("a student response");

      expect(invoke.mock.calls[0][0]).toBe("activity-coach");
      expect(body).toMatchObject({
        contractVersion: 1,
        ...SOURCE,
        itemOrder: item.order,
        studentResponse: "a student response",
        attemptNo: 1,
      });
      expect(typeof body.requestId).toBe("string");
      for (const clientSupplied of ["coach", "statement", "creditedAnswers", "category", "explanation"]) {
        expect(body).not.toHaveProperty(clientSupplied);
      }
    },
  );

  it("sends no grading call at all without a source", async () => {
    const activity = SEED_ACTIVITIES[0];
    render(
      <ActivityItemView
        item={activity.items[0]}
        format={activity.item_format}
        isLast={false}
        onResolved={vi.fn()}
        onRecord={vi.fn().mockResolvedValue(undefined)}
        onNext={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "a student response" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => /check|submit/i.test(b.textContent ?? ""))!);
    await screen.findByRole("alert");
    expect(invoke).not.toHaveBeenCalled();
  });
});
