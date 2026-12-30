/** Morning through the window the open work rests against. Decoration only. */
export function WindowView() {
  return <div className="rcd-window" aria-hidden="true">
    <svg viewBox="0 0 640 300" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="rcd-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6fb1e4" /><stop offset=".42" stopColor="#c3e2f5" /><stop offset=".62" stopColor="#fff3cf" /></linearGradient>
        <radialGradient id="rcd-sun"><stop offset="0" stopColor="#fffdf2" /><stop offset=".22" stopColor="#fff2bd" /><stop offset="1" stopColor="#fff2bd" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="640" height="300" fill="url(#rcd-sky)" /><circle cx="345" cy="118" r="120" fill="url(#rcd-sun)" /><circle cx="345" cy="118" r="21" fill="#fffef6" />
      <path d="M0 150C70 118 120 128 190 142S320 108 400 136s150 4 240-14v178H0Z" fill="#8fbfce" />
      <path d="M0 172c90-26 150-4 230-8s130-34 220-14 120 14 190-4v154H0Z" fill="#5c9d9c" />
      <path d="M0 194c110-18 190 14 300 0s210-30 340-6v112H0Z" fill="#3c7c5c" />
    </svg>
    <i /><i /><b />
  </div>;
}
