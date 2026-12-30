import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';

/**
 * The single markdown renderer for every piece of RC content: passage text,
 * summaries, prompts, choice text, and explanation bodies.
 *
 * Deliberately narrow: paragraphs, bold, italics, line breaks, blockquotes and
 * lists render; links, images, headings and raw HTML do not. Lists are allowed
 * because authored explanation blocks genuinely contain them, and dropping them
 * would mangle the author's content.
 */

export const rcMarkdownComponents: Components = {
  a: ({ children }) => <>{children}</>,
  img: () => null,
  // Authored content occasionally uses a heading where a bold line is meant;
  // render it as an ordinary paragraph rather than injecting document structure.
  h1: ({ children }) => <p>{children}</p>,
  h2: ({ children }) => <p>{children}</p>,
  h3: ({ children }) => <p>{children}</p>,
  h4: ({ children }) => <p>{children}</p>,
  h5: ({ children }) => <p>{children}</p>,
  h6: ({ children }) => <p>{children}</p>,
};

/** Marks the lines of a passage that are not paragraphs of it: "Passage A", and the italic note on its source. */
const passageComponents: Components = {
  ...rcMarkdownComponents,
  p: ({ node, children }) => {
    const [only, ...rest] = (node?.children ?? []).filter((child) => child.type !== 'text' || child.value.trim());
    const heading = only?.type === 'element' && rest.length === 0 && (only.tagName === 'strong' || only.tagName === 'em');
    return <p data-heading={heading ? only.tagName : undefined}>{children}</p>;
  },
};

interface RcMarkdownProps {
  children: string | null | undefined;
  className?: string;
  /** The passage itself, whose paragraphs are counted. */
  isPassage?: boolean;
}

export function RcMarkdown({ children, className, isPassage = false }: RcMarkdownProps) {
  if (!children) return null;
  return (
    <div className={className}>
      <ReactMarkdown components={isPassage ? passageComponents : rcMarkdownComponents} skipHtml>
        {children}
      </ReactMarkdown>
    </div>
  );
}

export default RcMarkdown;
