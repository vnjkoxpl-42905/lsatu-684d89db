import { SectionReplayEntry } from '@/components/section-report/SectionReplayPlayer';
import type { SectionEvent } from '@/lib/sectionEvents';

const questions = Array.from({ length: 6 }, (_, index) => ({
  qid: `PT000-S2-Q${index + 1}`,
  qnum: index + 1,
}));
const [one, two, three, four, five] = questions.map(({ qid }) => qid);

// Synthetic values in the standalone close writer's section_history row shape.
const row = {
  total_time_ms: 328_000,
  events_json: [
    { t: 0, k: 'visit', q: one },
    { t: 5000, k: 'flag', q: one },
    { t: 9000, k: 'cross', q: one, v: 'A' },
    { t: 14_000, k: 'pick', q: one, v: 'B' },
    { t: 28_000, k: 'uncross', q: one, v: 'A' },
    { t: 42_000, k: 'visit', q: two },
    { t: 78_000, k: 'pick', q: two, v: 'C' },
    { t: 91_000, k: 'visit', q: three },
    { t: 140_000, k: 'pick', q: three, v: 'E' },
    { t: 159_000, k: 'visit', q: one },
    { t: 161_000, k: 'cross', q: one, v: 'A' },
    { t: 172_000, k: 'unflag', q: one },
    { t: 192_000, k: 'visit', q: four },
    { t: 233_000, k: 'pick', q: four, v: 'B' },
    { t: 247_000, k: 'visit', q: five },
    { t: 303_000, k: 'pick', q: five, v: 'D' },
    { t: 328_000, k: 'flag', q: five },
  ] satisfies SectionEvent[],
};

const fixtureText = {
  [one]: {
    stimulus: 'Since the library began opening an hour earlier, weekday checkouts have increased. The director credits the change in hours. But local schools also started a reading challenge that same month.',
    questionStem: 'Which one of the following, if true, most weakens the director’s argument?',
    answerChoices: {
      A: 'The library is open for the same number of hours on Saturdays.',
      B: 'Checkouts rose by about the same amount at nearby libraries that kept their usual hours.',
      C: 'The library uses the same software to track checkouts as it did before.',
      D: 'Some patrons use the library only to return books.',
      E: 'The library owns more books than it did five years ago.',
    },
  },
  [two]: {
    stimulus: 'The park department recorded more bicycle trips on a street after installing a protected lane. Some riders previously used a parallel street.',
    questionStem: 'Which one of the following would be most useful to know in evaluating whether total bicycle trips increased?',
    answerChoices: {
      A: 'How many painted lanes were replaced.',
      B: 'What paint was used on the new lane.',
      C: 'How total trips on both streets changed.',
      D: 'Who approved the lane design.',
      E: 'When the street was first paved.',
    },
  },
};

export default function SectionReplayPreview() {
  return (
    <main className="light min-h-screen bg-stone-50 px-6 py-12 text-foreground">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 border-b border-border pb-5">
        <h1 className="font-serif text-xl">Section report fixture</h1>
        <SectionReplayEntry eventsJson={row.events_json} questions={questions} savedTimeMs={row.total_time_ms}
          fixtureText={fixtureText} />
      </div>
    </main>
  );
}
