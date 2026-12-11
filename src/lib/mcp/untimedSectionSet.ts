/**
 * assign_homework copies a homework set and saves no section clock. When the
 * set is one whole PrepTest section, the student's own default clock applies
 * (normally 35:00), whatever the title says. On 2026-12-11 "PT101.S3 (LR) ·
 * Untimed" reached two students that way with a running clock.
 *
 * A section set that says untimed is refused, with the call that does save the
 * clock. Sets that are not one whole section have no section clock and pass.
 */

import sections from "./sectionCatalog.generated.json";

const QID_PATTERN = /^PT(\d+)-S(\d+)-Q\d+$/;

type CatalogSection = { prep_test: number; section_number: number; section_type: string; question_ids: string[] };
const rcSectionsByQids = new Map<string, { pt: number; section: number }>(
  (sections as CatalogSection[])
    .filter((entry) => entry.section_type === "RC")
    .map((entry) => [[...entry.question_ids].sort().join(","), { pt: entry.prep_test, section: entry.section_number }]),
);

/**
 * The PrepTest section a set belongs to, or null. LR qids name their section
 * (PT101-S3-Q4), and any set drawn from one section runs on a section clock.
 * RC qids are bare numbers, so an RC set counts only when it is exactly one
 * catalog section's questions, in any order.
 */
export function wholeSectionOf(qids: readonly string[] | null | undefined): { pt: number; section: number } | null {
  if (!qids?.length) return null;
  if (!QID_PATTERN.test(qids[0])) return rcSectionsByQids.get([...qids].sort().join(",")) ?? null;
  let found: { pt: number; section: number } | null = null;
  for (const qid of qids) {
    const match = QID_PATTERN.exec(qid);
    if (!match) return null;
    const pt = Number(match[1]);
    const section = Number(match[2]);
    if (!found) found = { pt, section };
    else if (found.pt !== pt || found.section !== section) return null;
  }
  return found;
}

const SAYS_UNTIMED = /\b(untimed|no\s+(clock|timer|time\s+limit))\b/i;

export function untimedSectionSetRefusal(set: {
  title?: string | null;
  description?: string | null;
  question_qids?: readonly string[] | null;
}): string | null {
  const section = wholeSectionOf(set.question_qids);
  if (!section) return null;
  if (!SAYS_UNTIMED.test(`${set.title ?? ""}\n${set.description ?? ""}`)) return null;
  return `"${set.title ?? "This set"}" is PrepTest ${section.pt}, Section ${section.section}, and it says untimed, `
    + "but assign_homework cannot save a section clock, so the student would get their default timer. Nothing was assigned. "
    + `Use preview_teaching_assignment, then assign_teaching_work, with item { kind: "prep_test_section", prep_test: ${section.pt}, `
    + `section_number: ${section.section} } and settings.timing_mode "unlimited".`;
}
