/** The page around the sign-in ("Golden hour"): the firm's photo in warm light across the page, the firm's name and a
 * line about the work on the left, and whatever step is showing on a pane of glass on the right. Every step before the
 * app opens uses it (loading, the form, a problem), so the page stays put between them. */
import "@fontsource-variable/source-serif-4/wght-italic.css";

import { type ReactNode, useEffect, useRef } from "react";

import { ScalesLogo } from "../ScalesLogo";
import { tenantTitle } from "./api";
import photo from "./threshold.webp";

/** Dust drifting in the sunlight, drawn over the photo. It stays still when the device asks for less motion. */
function Dust() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    const speck = document.createElement("canvas");
    const paint = speck.getContext("2d");
    if (!canvas || !ctx || !paint) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // One soft speck, painted once and stamped for every mote.
    speck.width = speck.height = 32;
    const glow = paint.createRadialGradient(16, 16, 0, 16, 16, 16);
    glow.addColorStop(0, "rgba(255, 240, 205, 1)");
    glow.addColorStop(0.35, "rgba(255, 226, 170, 0.35)");
    glow.addColorStop(1, "rgba(255, 226, 170, 0)");
    paint.fillStyle = glow;
    paint.fillRect(0, 0, 32, 32);

    // The same motes every visit: a fixed seed, not Math.random.
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const motes = Array.from({ length: 150 }, () => ({
      x: random(),
      y: random(),
      size: random() * 1.7 + 0.5,
      dx: (random() - 0.35) * 0.006,
      dy: -(random() * 0.008 + 0.002),
      phase: random() * 6.28,
      twinkle: random() * 0.9 + 0.4,
    }));
    const wrap = (n: number) => ((n % 1) + 1) % 1;
    let width = 0;
    let height = 0;
    let frame = 0;

    const draw = (seconds: number) => {
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
      const count = Math.min(motes.length, Math.round(width / 8));
      for (let n = 0; n < count; n++) {
        const mote = motes[n];
        const x = wrap(mote.x + mote.dx * seconds) * width;
        const y = wrap(mote.y + mote.dy * seconds) * height;
        // Fade out towards the right and the bottom, where the photo itself fades.
        const fade = Math.min(1, (width - x) / (width * 0.3), (height - y) / (height * 0.3));
        const reach = mote.size * 3.2;
        ctx.globalAlpha = (0.3 + 0.7 * Math.abs(Math.sin(seconds * mote.twinkle + mote.phase))) * fade;
        ctx.drawImage(speck, x - reach, y - reach, reach * 2, reach * 2);
      }
    };
    const size = () => {
      const sharp = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * sharp);
      canvas.height = Math.round(height * sharp);
      ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
      if (still) draw(3);
    };
    const tick = (now: number) => {
      draw(now / 1000);
      frame = requestAnimationFrame(tick);
    };

    const watcher = new ResizeObserver(size);
    watcher.observe(canvas);
    size();
    if (!still) frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="sign-in-dust" />;
}

export default function SignInPage({ children }: { children: ReactNode }) {
  return (
    <main className="sign-in" id="main-content">
      <div className="sign-in-scene" aria-hidden>
        <img className="sign-in-glow" src={photo} alt="" />
        <div className="sign-in-photo">
          <img src={photo} alt="" />
        </div>
        <div className="sign-in-rays">
          <i />
          <i />
          <i />
        </div>
        <Dust />
      </div>
      <div className="sign-in-firm">
        <span>
          <ScalesLogo />
        </span>
        <div>
          {tenantTitle()}
          <small>Immigration cases</small>
        </div>
      </div>
      <div className="sign-in-copy">
        <p className="sign-in-eyebrow">Immigration case workspace</p>
        <p className="sign-in-headline">
          A clear path <br />
          through every <em>case</em>.
        </p>
      </div>
      <section className="sign-in-side">
        <div className="sign-in-box">{children}</div>
      </section>
    </main>
  );
}
