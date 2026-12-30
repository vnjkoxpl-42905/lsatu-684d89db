import { RC_COLOR_SCHEMES, type RcColorScheme } from '../hooks/useRcA11y';

/**
 * Everything behind the question screen's Aa button: text size, line spacing,
 * the color scheme and paragraph focus. The drill keeps its settings on the device
 * and a timed section keeps them with the sitting, so each passes its own
 * values. Only what is passed is shown.
 */

interface Options {
  value: number;
  /** `full` is the spoken name, where the word on the button is short. */
  options: readonly { value: number; label: string; full?: string }[];
  onChange: (value: number) => void;
}

interface Props {
  size: Options;
  spacing: Options;
  scheme: RcColorScheme;
  onScheme: (scheme: RcColorScheme) => void;
  paragraphFocus: boolean;
  onParagraphFocus: (on: boolean) => void;
}

/** One word per color pair, shown in that pair. The full name is spoken. */
const SCHEME_WORDS: Record<RcColorScheme, string> = {
  default: 'Standard', grey: 'Gray', purple: 'Green', violet: 'Violet', navy: 'Navy', black: 'Black',
};

function Row({ title, value, options, onChange }: Options & { title: string }) {
  // A size saved before today's options existed stays in force, and says so, until the student picks another.
  const known = options.some((option) => Math.abs(option.value - value) < 0.001);
  const shown = known ? options : [...options, { value, label: 'Saved', full: 'Saved setting' }];
  return (
    <div role="group" aria-label={title}>
      <h3>{title}</h3>
      <div className="q-segments">
        {shown.map((option) => (
          <button key={option.value} type="button" aria-pressed={Math.abs(option.value - value) < 0.001} aria-label={option.full} onClick={() => onChange(option.value)}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function RcDisplayMenu({ size, spacing, scheme, onScheme, paragraphFocus, onParagraphFocus }: Props) {
  return (
    <>
      <Row title="Text size" {...size} />
      <Row title="Line spacing" {...spacing} />
      <div role="group" aria-label="Color scheme">
        <h3>Color scheme</h3>
        <div className="q-segments q-schemes">
          {RC_COLOR_SCHEMES.map(({ id, label }) => (
            <button key={id} type="button" data-scheme={id} aria-pressed={scheme === id} aria-label={id === 'default' ? 'Standard' : label} title={id === 'default' ? 'Standard' : label} onClick={() => onScheme(id)}>
              {SCHEME_WORDS[id]}
            </button>
          ))}
        </div>
      </div>
      <button type="button" className="q-paragraph-focus" aria-pressed={paragraphFocus} onClick={() => onParagraphFocus(!paragraphFocus)}>
        Paragraph focus<small>Shades the paragraph under your mouse</small>
      </button>
    </>
  );
}

export default RcDisplayMenu;
