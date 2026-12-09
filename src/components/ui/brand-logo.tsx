/** The app mark: a crescent for the Halal screen and a line that bases, then climbs (Stage 2). Same drawing as assets/brand/logo.svg. */
export function BrandLogo({ size = 44, className = "" }: { size?: number; className?: string }) {
  return <svg viewBox="0 0 512 512" width={size} height={size} className={className} role="img" aria-label="Halal Stock Terminal">
    <defs>
      <linearGradient id="hst-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0f1b2d" /><stop offset="1" stopColor="#053b30" /></linearGradient>
      <linearGradient id="hst-rise" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#10b981" /><stop offset="1" stopColor="#6ee7b7" /></linearGradient>
      <linearGradient id="hst-moon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fde68a" /><stop offset="1" stopColor="#f59e0b" /></linearGradient>
      <mask id="hst-crescent"><rect width="512" height="512" fill="#fff" /><circle cx="214" cy="146" r="86" fill="#000" /></mask>
    </defs>
    <rect x="16" y="16" width="480" height="480" rx="112" fill="url(#hst-bg)" />
    <rect x="16" y="16" width="480" height="480" rx="112" fill="none" stroke="#34d399" strokeOpacity=".35" strokeWidth="8" />
    <circle cx="170" cy="176" r="98" fill="url(#hst-moon)" mask="url(#hst-crescent)" />
    <g fill="#1f3b4d"><rect x="300" y="300" width="34" height="112" rx="8" /><rect x="356" y="254" width="34" height="158" rx="8" /><rect x="412" y="200" width="34" height="212" rx="8" fill="#22495c" /></g>
    <path d="M84 398 L176 398 L236 344 L290 368 L410 232" fill="none" stroke="url(#hst-rise)" strokeWidth="40" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M446 188 L452 290 L356 238 Z" fill="#6ee7b7" stroke="#6ee7b7" strokeWidth="14" strokeLinejoin="round" />
  </svg>;
}
