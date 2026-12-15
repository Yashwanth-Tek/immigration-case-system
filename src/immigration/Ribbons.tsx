/** Large glossy ribbons sweeping across the right of the hero, under a dot grid. They drift slowly; still for people
 * who ask for reduced motion. */
export function Ribbons() {
  return (
    <div className="hero-art" aria-hidden>
      <svg viewBox="0 0 1200 520" preserveAspectRatio="xMaxYMid slice">
        <defs>
          <linearGradient id="rb-teal" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8fdccc" stopOpacity="0.15" />
            <stop offset="0.45" stopColor="#2bb3a0" stopOpacity="0.55" />
            <stop offset="1" stopColor="#0b6e66" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="rb-mint" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#d6f2ea" stopOpacity="0.95" />
            <stop offset="0.5" stopColor="#9fdccd" stopOpacity="0.55" />
            <stop offset="1" stopColor="#e9f7f2" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="rb-blue" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#c7dbf3" stopOpacity="0.15" />
            <stop offset="0.5" stopColor="#8fb7e3" stopOpacity="0.45" />
            <stop offset="1" stopColor="#5aa0c8" stopOpacity="0.35" />
          </linearGradient>
          <linearGradient id="rb-cream" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff8dc" stopOpacity="0.2" />
            <stop offset="0.5" stopColor="#f8efc4" stopOpacity="0.85" />
            <stop offset="1" stopColor="#fffbea" stopOpacity="0.3" />
          </linearGradient>
          <radialGradient id="rb-glow" cx="0.72" cy="0.45" r="0.55">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.75" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="rb-edge" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0f766e" stopOpacity="0.85" />
            <stop offset="0.6" stopColor="#14917f" stopOpacity="0.55" />
            <stop offset="1" stopColor="#5ec7b3" stopOpacity="0.25" />
          </linearGradient>
          <filter id="rb-soft" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.5" />
          </filter>
          <filter id="rb-softer" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="10" />
          </filter>
        </defs>
        <ellipse cx="880" cy="250" rx="420" ry="300" fill="url(#rb-glow)" />
        <g className="ribbon r2" fill="none" strokeLinecap="round">
          <path d="M500 640 C 540 380, 760 130, 1260 50" stroke="url(#rb-blue)" strokeWidth="140" filter="url(#rb-softer)" />
          <ellipse cx="930" cy="300" rx="330" ry="360" transform="rotate(-28 930 300)" stroke="url(#rb-mint)" strokeWidth="92" filter="url(#rb-soft)" />
          <ellipse cx="930" cy="300" rx="330" ry="360" transform="rotate(-28 930 300)" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="3" />
        </g>
        <g className="ribbon r1" fill="none" strokeLinecap="round">
          <path d="M460 -70 C 860 0, 1090 250, 930 640" stroke="url(#rb-teal)" strokeWidth="110" filter="url(#rb-soft)" />
          <path d="M540 -80 C 920 20, 1120 260, 965 630" stroke="url(#rb-cream)" strokeWidth="38" filter="url(#rb-soft)" />
          <path d="M415 -70 C 820 -10, 1045 245, 885 640" stroke="#ffffff" strokeOpacity="0.75" strokeWidth="3" />
          <path d="M565 -85 C 950 15, 1150 265, 995 625" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="2" />
          <ellipse cx="1000" cy="250" rx="230" ry="300" transform="rotate(-38 1000 250)" stroke="url(#rb-teal)" strokeOpacity="0.6" strokeWidth="34" filter="url(#rb-soft)" />
        </g>
        <g className="ribbon r3" fill="none" strokeLinecap="round">
          <path d="M1250 -60 C 1100 130, 1120 360, 1270 620" stroke="url(#rb-edge)" strokeWidth="120" filter="url(#rb-soft)" />
          <path d="M1185 -60 C 1050 130, 1065 360, 1205 620" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="2.5" />
          <path d="M680 580 C 760 410, 900 310, 1250 300" stroke="url(#rb-mint)" strokeWidth="76" filter="url(#rb-soft)" />
        </g>
      </svg>
    </div>
  );
}
