// The firm's scales mark, with the beam swinging gently and the pans hanging level beneath it.
// The motion lives in styles.css (.scales-logo) and is switched off for people who ask for reduced motion.
// The shapes are shared with the browser tab icon, which favicon.ts draws in step with this one.

/** Where the beam pivots on the post, in the 24-unit drawing. */
export const PIVOT = { x: 12, y: 5 };
/** Height at which each pan hangs from the beam. */
export const HANG_Y = 8;
export const POST = "M12 3v18";
export const BASE = "M7 21h10";
export const BEAM = "M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2";
export const PANS = [
  { x: 5, d: "m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" },
  { x: 19, d: "m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" },
];

export function ScalesLogo({ size = 18 }: { size?: number }) {
  return (
    <svg
      className="scales-logo"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={BASE} />
      <path d={POST} />
      <g className="scales-beam">
        <path d={BEAM} />
        {PANS.map((pan) => (
          <path key={pan.x} className="scales-pan" style={{ transformOrigin: `${pan.x}px ${HANG_Y}px` }} d={pan.d} />
        ))}
      </g>
    </svg>
  );
}
