// Swings the scales in the browser tab icon. Browsers don't animate an SVG tab icon by themselves,
// so this redraws it on a small canvas and swaps the icon link. index.html keeps the still version,
// which is what shows before this runs, with reduced motion, and while the tab is in the background.
import { BASE, BEAM, HANG_Y, PANS, PIVOT, POST } from "./ScalesLogo";

const SIZE = 64;
const MAX_TILT = (9 * Math.PI) / 180;
/** One full swing there and back; matches the 1.6s each way in styles.css. */
const PERIOD_MS = 3200;
const FRAME_MS = 70;

export function startSwingingFavicon(): void {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  const ctx = document.createElement("canvas").getContext("2d");
  if (!link || !ctx) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const still = link.href;
  ctx.canvas.width = ctx.canvas.height = SIZE;
  const post = new Path2D(POST);
  const base = new Path2D(BASE);
  const beam = new Path2D(BEAM);
  const pans = PANS.map((pan) => ({ x: pan.x, path: new Path2D(pan.d) }));
  const rotateAbout = (x: number, y: number, angle: number) => {
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.translate(-x, -y);
  };

  const draw = (tilt: number) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    const fill = ctx.createLinearGradient(0, 0, SIZE, SIZE);
    fill.addColorStop(0, "#0f766e");
    fill.addColorStop(1, "#075b57");
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(0, 0, SIZE, SIZE, 18);
    ctx.fill();

    // The 24-unit drawing sits inside a 32-unit tile, as in index.html.
    ctx.scale(SIZE / 32, SIZE / 32);
    ctx.translate(4, 4);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(post);
    ctx.stroke(base);
    rotateAbout(PIVOT.x, PIVOT.y, tilt);
    ctx.stroke(beam);
    for (const pan of pans) {
      ctx.save();
      rotateAbout(pan.x, HANG_Y, -tilt);
      ctx.stroke(pan.path);
      ctx.restore();
    }
    link.href = ctx.canvas.toDataURL("image/png");
  };

  let timer: number | undefined;
  const sync = () => {
    window.clearInterval(timer);
    if (document.hidden) {
      // Background tabs only get a tick a second, which would look like a stutter; rest instead.
      link.href = still;
      return;
    }
    const started = performance.now();
    timer = window.setInterval(() => {
      draw(MAX_TILT * Math.sin(((performance.now() - started) / PERIOD_MS) * 2 * Math.PI));
    }, FRAME_MS);
  };
  document.addEventListener("visibilitychange", sync);
  sync();
}
