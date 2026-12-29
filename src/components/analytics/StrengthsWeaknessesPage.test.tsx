import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { PrototypeModel } from "./prototype/model";
import StrengthsWeaknessesPage from "./StrengthsWeaknessesPage";

const row = (topic: string, correct: number, denominator: number) => ({
  topic, correct, denominator, percent: null, evidenceAttemptIds: [], attemptCount: denominator,
});
type Row = ReturnType<typeof row>;
const modelOf = (rows: Row[], rc = { correct: 0, denominator: 0 }, partial = false) => ({
  topics: rows,
  progress: {
    LR: { correct: rows.reduce((n, r) => n + r.correct, 0), denominator: rows.reduce((n, r) => n + r.denominator, 0) },
    RC: rc,
  },
  areaPartial: { LR: partial, RC: false },
  areaUnavailable: { LR: false, RC: false },
}) as unknown as PrototypeModel;

function page(model: PrototypeModel, props: Partial<ComponentProps<typeof StrengthsWeaknessesPage>> = {}) {
  const onSelect = vi.fn();
  const onShowEvidence = vi.fn();
  render(
    <MemoryRouter>
      <StrengthsWeaknessesPage model={model} area="LR" selected={null} onSelect={onSelect} onShowEvidence={onShowEvidence} canPractise evidence={<p>The questions</p>} {...props} />
    </MemoryRouter>,
  );
  return { onSelect, onShowEvidence };
}

describe("StrengthsWeaknessesPage", () => {
  it("puts each question type in one tray, and too few answers in none", () => {
    page(modelOf([row("Main Conclusion", 9, 10), row("Weaken", 6, 10), row("Flaw", 2, 10), row("Role", 1, 2)]));
    expect(screen.getByRole("region", { name: "Strengths" })).toHaveTextContent("Main Conclusion");
    expect(screen.getByRole("region", { name: "In between" })).toHaveTextContent("Weaken");
    expect(screen.getByRole("region", { name: "Work on these" })).toHaveTextContent("Flaw");
    expect(screen.getByRole("region", { name: "Not sorted yet" })).toHaveTextContent("Role1 of 2 right");
    expect(screen.getByRole("region", { name: "Strengths" })).not.toHaveTextContent("Role");
    expect(screen.getByText("The questions")).toBeInTheDocument();
  });

  it("names the one type to work on next, practises it, and comes back here", () => {
    const { onSelect } = page(modelOf([row("Main Conclusion", 9, 10), row("Flaw", 2, 10)]));
    const lead = within(screen.getByRole("region", { name: "Work on this next" }));
    expect(lead.getByRole("heading", { name: "Flaw" })).toBeInTheDocument();
    const href = lead.getByRole("link", { name: "Practise 6 questions" }).getAttribute("href")!;
    expect(href.startsWith("/drill?")).toBe(true);
    expect(new URLSearchParams(href.split("?")[1]).get("returnTo")).toMatch(/^\/review\/strengths/);
    fireEvent.click(lead.getByRole("button", { name: "See the ones you missed" }));
    expect(onSelect).toHaveBeenCalledWith("Flaw");
    fireEvent.click(screen.getByRole("button", { name: "Main Conclusion, 90% right, 9 of 10 first answers" }));
    expect(onSelect).toHaveBeenLastCalledWith("Main Conclusion");
  });

  it("offers no practice to a student who cannot start a drill", () => {
    page(modelOf([row("Flaw", 2, 10)]), { canPractise: false });
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says what to do first when nothing has been answered", () => {
    page(modelOf([]));
    expect(screen.getByRole("heading", { name: "Answer a few more questions" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create a drill" })).toHaveAttribute("href", "/practice/drills");
  });

  it("sorts nothing while part of the record is missing", () => {
    page(modelOf([row("Flaw", 2, 10)], undefined, true));
    expect(screen.getByRole("status")).toHaveTextContent("nothing is sorted right now");
    expect(screen.queryByRole("region", { name: "Work on these" })).toBeNull();
  });

  it("keeps RC as one group and opens its questions", () => {
    const { onShowEvidence } = page(modelOf([], { correct: 12, denominator: 18 }), { area: "RC" });
    expect(screen.getByRole("heading", { name: "6 missed of 18" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "See these questions" }));
    expect(onShowEvidence).toHaveBeenCalled();
  });
});
