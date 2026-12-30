import * as React from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import { RcMarkdown, rcMarkdownComponents } from './RcMarkdown';
import { namedParagraphs, paragraphNumber, quoteRanges, splitEvidence, type RcEvidence } from '../lib/rcEvidence';
import type { RcPassage } from '../lib/rcTypes';

/** What the passage should be showing. A new `id` each time, so asking for the same line again scrolls back to it. */
export interface RcShownEvidence { id: number; target: RcEvidence }

interface Lookup {
  hasQuote: (text: string) => boolean;
  paragraphs: number;
  show: (target: RcEvidence) => void;
}

const LookupContext = React.createContext<Lookup | null>(null);
/** A phrase already inside a button cannot hold another one. */
const InsideContext = React.createContext(false);

/** Lets the explanations below it take the student to the lines they talk about. */
export function RcEvidenceProvider({ passage, onShow, children }: { passage: RcPassage; onShow: (target: RcEvidence) => void; children: React.ReactNode }) {
  const show = React.useRef(onShow);
  show.current = onShow;
  const lookup = React.useMemo<Lookup>(() => ({
    hasQuote: (text) => quoteRanges(passage.text, text) !== null,
    paragraphs: namedParagraphs(passage),
    show: (target) => show.current(target),
  }), [passage]);
  return <LookupContext.Provider value={lookup}>{children}</LookupContext.Provider>;
}

function plain(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(plain).join('');
  return React.isValidElement<{ children?: React.ReactNode }>(node) ? plain(node.props.children) : '';
}

function Point({ target, children }: { target: RcEvidence; children: React.ReactNode }) {
  const lookup = React.useContext(LookupContext);
  return (
    <button type="button" className="q-quote" title="Show in the passage" onClick={() => lookup?.show(target)}>
      <InsideContext.Provider value={true}>{children}</InsideContext.Provider>
      <span className="sr-only"> (show in the passage)</span>
    </button>
  );
}

function Phrase({ as: Tag, children }: { as: 'em' | 'strong'; children?: React.ReactNode }) {
  const lookup = React.useContext(LookupContext);
  const inside = React.useContext(InsideContext);
  const text = plain(children);
  const phrase = <Tag>{children}</Tag>;
  return lookup && !inside && lookup.hasQuote(text) ? <Point target={{ kind: 'quote', text }}>{phrase}</Point> : phrase;
}

function Prose({ as: Tag, children }: { as: 'p' | 'li'; children?: React.ReactNode }) {
  const lookup = React.useContext(LookupContext);
  if (!lookup) return <Tag>{children}</Tag>;
  return (
    <Tag>
      {React.Children.map(children, (child) => typeof child !== 'string' ? child : splitEvidence(child).map((part, index) => {
        if (index % 2 === 0) return part;
        const paragraph = paragraphNumber(part, lookup.paragraphs);
        const target: RcEvidence | null = paragraph ? { kind: 'paragraph', number: paragraph }
          : lookup.hasQuote(part) ? { kind: 'quote', text: part } : null;
        return target ? <Point key={index} target={target}>{part}</Point> : part;
      }))}
    </Tag>
  );
}

const components: Components = {
  ...rcMarkdownComponents,
  em: ({ children }) => <Phrase as="em">{children}</Phrase>,
  strong: ({ children }) => <Phrase as="strong">{children}</Phrase>,
  p: ({ children }) => <Prose as="p">{children}</Prose>,
  li: ({ children }) => <Prose as="li">{children}</Prose>,
};

/** Explanation prose. Beside its passage, quotes and named paragraphs become the way back to the text. */
export function RcEvidenceText({ children }: { children: string | null | undefined }) {
  const lookup = React.useContext(LookupContext);
  if (!lookup || !children) return <RcMarkdown>{children}</RcMarkdown>;
  return <div><ReactMarkdown components={components} skipHtml>{children}</ReactMarkdown></div>;
}
