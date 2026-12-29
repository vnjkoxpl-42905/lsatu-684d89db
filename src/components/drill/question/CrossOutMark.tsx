/**
 * Rule out an answer: the letter's own circle with one pen stroke through it,
 * which is exactly what the choice looks like once it is crossed out. The stock
 * strikethrough is a letter S that means "format this text", and it read as one
 * more answer letter.
 */
export default function CrossOutMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="2 2 16 16" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden>
      <circle cx="10" cy="10" r="6.1" strokeWidth="1.4" opacity=".62" />
      <path d="M3.6 16.4 16.4 3.6" strokeWidth="1.9" />
    </svg>
  );
}
