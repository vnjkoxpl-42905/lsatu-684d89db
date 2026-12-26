/**
 * Copy and sample data for the public entry page.
 *
 * Rules this file lives under:
 * - Every claim must be true of the shipped app (PRODUCT.md, "Truthfulness over
 *   performance"). No scores, testimonials, student counts or prices.
 * - The page speaks as the platform. Joshua is named, never impersonated.
 * - The sample argument is original. Never put a real LSAT question here.
 * - No em dashes.
 */

export const CONSULTATION_PATH = '/book/consultation';

/**
 * The 18 Logical Reasoning types students see in the app, with what each one
 * asks. Kept as plain data so the entry page never pulls in the question bank;
 * entryContent.test.ts fails if this list drifts from CANONICAL_QTYPES.
 */
export const QUESTION_TYPES: Array<{ name: string; asks: string }> = [
  { name: 'Flaw', asks: 'What is wrong with the reasoning?' },
  { name: 'Necessary Assumption', asks: 'What does the argument need to be true?' },
  { name: 'Weaken', asks: 'What makes the conclusion less likely?' },
  { name: 'Strengthen', asks: 'What makes the conclusion more likely?' },
  { name: 'Sufficient Assumption', asks: 'What would guarantee the conclusion if you added it?' },
  { name: 'Principle-Strengthen', asks: 'Which general rule would support this reasoning?' },
  { name: 'Evaluate', asks: 'What would you need to know to judge the argument?' },
  { name: 'Most Strongly Supported', asks: 'What do the statements give you the best reason to believe?' },
  { name: 'Must Be True', asks: 'What has to follow from the statements?' },
  { name: 'Agree/Disagree', asks: 'What do the two speakers agree or disagree about?' },
  { name: 'Must Be False', asks: "What can't be true if the statements are?" },
  { name: 'Method of Reasoning', asks: 'How does the argument make its case?' },
  { name: 'Main Conclusion', asks: 'What is the argument trying to get you to accept?' },
  { name: 'Parallel Flaw', asks: 'Which argument makes the same mistake?' },
  { name: 'Role', asks: 'What is this one statement doing in the argument?' },
  { name: 'Parallel Reasoning', asks: 'Which argument is built the same way?' },
  { name: 'Principle-Conform', asks: 'Which situation fits the principle?' },
  { name: 'Paradox', asks: 'What explains how both facts can be true?' },
];

export type FeatureId = 'drill' | 'journal' | 'bootcamps' | 'week';

export const FEATURES: Array<{ id: FeatureId; name: string; body: string }> = [
  {
    id: 'drill',
    name: 'Smart Drill',
    body: 'It picks your next question from how you did on the last ones, and leans toward the types you miss.',
  },
  {
    id: 'journal',
    name: 'Wrong Answer Journal',
    body: 'You write down why your answer looked right, why it was wrong, and what to do next time.',
  },
  {
    id: 'bootcamps',
    name: 'Bootcamps',
    body: 'When the same mistake keeps coming back, there is a course on that skill. You take the one you need.',
  },
  {
    id: 'week',
    name: 'Your week',
    body: 'Joshua sets your work for the week, with a due date on each piece.',
  },
];

/** One original question, followed through all four panels. */
export const SAMPLE = {
  type: 'Flaw',
  stimulus:
    "Every bakery on Elm Street that stays open all winter cuts its hours. Rosa's Bakery, on Elm Street, has cut its hours. So Rosa's Bakery will stay open all winter.",
  stem: "The reasoning is flawed because the argument",
  choices: [
    { letter: 'A', text: 'relies on a sample of bakeries that is too small', state: 'plain' as const },
    { letter: 'B', text: 'overlooks that other bakeries may have cut their hours too', state: 'picked' as const },
    {
      letter: 'C',
      text: 'treats something every bakery that stays open does as if it were enough to keep a bakery open',
      state: 'correct' as const,
    },
  ],
  journal: [
    { label: 'Why I picked my answer', text: "It's true that other bakeries could have cut their hours." },
    {
      label: 'Why the right answer is right',
      text: 'Cutting hours is something the open bakeries all do. That does not mean it keeps a bakery open.',
    },
    { label: 'The trap', text: 'Mixing up what is required with what is enough.' },
    { label: 'Next time', text: 'Ask which way the rule runs before I look at the choices.' },
  ],
};

/** Titles as they appear in the app (src/lib/bootcampInline.tsx). */
export const BOOTCAMPS: Array<{ title: string; note: string; match?: boolean }> = [
  { title: 'Intro to LR', note: 'Conclusions, premises, and how an argument fits together' },
  { title: 'Flaw and Famous Flaws', note: 'Common reasoning mistakes and how to name them', match: true },
  { title: 'Causation Station', note: 'What it takes to show that one thing caused another' },
  { title: 'Engaging With The Passage', note: 'Reading Comprehension, one paragraph at a time' },
];

export const WEEK: Array<{ title: string; meta: string; status: 'Completed' | 'In progress' | 'Not started' }> = [
  { title: 'Flaw and Famous Flaws, first lesson', meta: 'About 30 min', status: 'Completed' },
  { title: 'Flaw drill, 10 questions', meta: 'About 25 min · Due Wed', status: 'In progress' },
  { title: 'Journal the ones you missed', meta: 'About 20 min · Due Thu', status: 'Not started' },
  { title: 'One timed section', meta: 'About 35 min · Due Sat', status: 'Not started' },
];

export const STEPS: Array<{ title: string; body: string }> = [
  {
    title: 'Free consultation',
    body: '30 minutes on Google Meet. You talk through your test date, your target score, and what has been giving you trouble.',
  },
  {
    title: 'One-to-one sessions',
    body: 'You and Joshua work through questions together, starting with the ones you miss most.',
  },
  {
    title: 'Practice in between',
    body: 'Your assigned work is on LSAT U. Joshua can see how it went, and you can message him when you are stuck.',
  },
];
