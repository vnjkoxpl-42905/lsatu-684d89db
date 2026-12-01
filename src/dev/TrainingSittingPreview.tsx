import * as React from 'react';
import { QuestionBankProvider, useQuestionBank } from '@/contexts/QuestionBankContext';
import { SectionSelector } from '@/components/drill/SectionSelector';
import { ChoicesGate, SentenceRevealBar, revealStimulus } from '@/components/drill/TrainingReveal';
import { setTrainingCapabilityForPreview } from '@/lib/trainingCapability';
import { useAuth } from '@/contexts/AuthContext';
import type { FullSectionConfig } from '@/types/drill';
import '@/components/classroom/classroom.css';
import '@/pages/testing-centre.css';

/**
 * DEV ONLY. The Training Sitting setup screen and the two reveal aids, on
 * fixture data. Starting a section here opens the preview runner below
 * instead of a real sitting, so nothing is written to any account.
 *
 * The question is written for this preview. It is not from any PrepTest.
 */
setTrainingCapabilityForPreview(true);

const question = {
  qid: 'preview-1',
  stimulus:
    'Last spring the town council moved the farmers market from the riverside lot to the square. ' +
    'Stall holders now report that weekly sales have fallen by a third. ' +
    'Dr. Okafor, who chairs the market committee, says the new site is to blame. ' +
    'But the same spring brought the wettest May on record, and every outdoor market in the county saw fewer shoppers.',
  stem: 'Which one of the following, if true, most weakens Dr. Okafor\'s argument?',
  choices: {
    A: 'Indoor shops near the square reported steady sales over the same period.',
    B: 'Markets in the county that did not move saw sales fall by about a third as well.',
    C: 'The riverside lot had more parking than the square.',
    D: 'Some stall holders prefer the square because it is closer to their homes.',
    E: 'The council plans to review the move after one full year.',
  } as Record<string, string>,
};

function PreviewRunner({ config }: { config: FullSectionConfig }) {
  const [revealed, setRevealed] = React.useState<number | undefined>(undefined);
  const [choicesShown, setChoicesShown] = React.useState(false);
  const [answer, setAnswer] = React.useState('');
  const training = config.training;
  const { visibleText, shown, total } = revealStimulus(question.stimulus, !!training?.lineByLine, !!answer, revealed);
  const hidden = !!training?.anticipation && !answer && !choicesShown;
  return (
    <section aria-label="Preview runner" className="grid gap-0 overflow-hidden rounded-lg border border-border bg-white lg:grid-cols-2">
      <div className="p-6 sm:p-8">
        <div className="prose prose-lg max-w-none text-[19px] leading-[1.7] text-neutral-900" aria-live={total ? 'polite' : undefined} data-testid="stimulus">
          {visibleText}
        </div>
        <SentenceRevealBar shown={shown} total={total} onReveal={setRevealed} />
      </div>
      <div className="p-6 sm:p-8 lg:border-l border-border">
        <p className="mb-4 text-[19px] font-semibold leading-[1.6] tracking-tight text-neutral-900">{question.stem}</p>
        {hidden ? (
          <ChoicesGate onShow={() => setChoicesShown(true)} />
        ) : (
          <div role="radiogroup" aria-label="Answer choices" className="space-y-1">
            {Object.entries(question.choices).map(([key, text]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={answer === key}
                onClick={() => setAnswer(key)}
                className={`flex w-full gap-3 rounded-md px-3 py-2.5 text-left text-[17px] ${answer === key ? 'bg-neutral-100' : 'hover:bg-neutral-50'}`}
              >
                <span className="font-semibold">{key}</span>
                <span>{text}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function PreviewBody() {
  const { manifest, isLoading } = useQuestionBank();
  const { user } = useAuth();
  const [config, setConfig] = React.useState<FullSectionConfig | null>(null);
  if (config) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button type="button" className="underline" onClick={() => setConfig(null)}>Back to setup</button>
          <code data-testid="started-config" className="rounded bg-muted px-2 py-1 text-xs">
            {JSON.stringify({ pt: config.pt, section: config.section, training: config.training ?? null })}
          </code>
        </div>
        <PreviewRunner config={config} />
      </div>
    );
  }
  if (isLoading || !manifest) return <p className="text-sm text-muted-foreground">Loading sections…</p>;
  return (
    <div className="mx-auto max-w-xl">
      <SectionSelector
        manifest={manifest}
        ownerId={user?.id ?? 'preview-owner'}
        hideStatus
        onStartSection={setConfig}
        onCancel={() => undefined}
      />
    </div>
  );
}

export default function TrainingSittingPreview() {
  return (
    <QuestionBankProvider>
      <main className="classroom-shell min-h-screen bg-background p-6">
        <PreviewBody />
      </main>
    </QuestionBankProvider>
  );
}
