/**
 * The numbers of the running engine over the scene, in the dot letters of the interface. It has a small canvas of its own, so that
 * writing them anew does not draw the interface again, and it takes no pointer.
 */
import { AMBER, Dots, FAINT, GREEN, GREY, WHITE, fit } from './screen';

export interface Told { text: string; tone?: 'quiet' | 'bad' }
/** Times as the frame numbers keep them: the newest at `head - 1`, `count` are filled. */
export interface Times { gaps: Float32Array; work: Float32Array; spike: Uint8Array; head: number; count: number }
export interface Numbers { lines: Told[]; times?: Times; /** ms between two pictures of this screen. */ beat?: number | null }
export const STEP = 11, GRAPH = 40;
/** Dots the overlay takes, for a window of `W` by `H`. It stays clear of the bottom line and, on a phone, of the wheel. */
export const roomFor = (W: number, H: number): [number, number] => [Math.min(236, W < 330 ? W - 4 : W - 160), Math.max(40, H - (W < 330 ? 150 : 44))];

export function paintNumbers(d: Dots, n: Numbers) {
  d.clear();
  const graph = !!n.times?.count, most = Math.max(1, Math.floor((d.h - 8 - (graph ? GRAPH + 8 : 0)) / STEP));
  // The last lines are the errors: where there is little room, what stands before them is left out, never they.
  const bad = n.lines.filter(l => l.tone === 'bad'), plain = n.lines.filter(l => l.tone !== 'bad'), shown = [...plain.slice(0, Math.max(0, most - bad.length)), ...bad.slice(0, most)];
  shown.forEach((l, i) => d.text(fit(l.text, d.w - 12), 6, 6 + i * STEP, l.tone === 'bad' ? AMBER : l.tone === 'quiet' ? GREY : WHITE));
  if (graph) bars(d, n.times!, 6, 6 + shown.length * STEP + 4, Math.min(220, d.w - 12), n.beat ?? 1000 / 60);
  d.finish();
}
/** One dot across for each picture, the newest at the right; its height is the time since the one before. Green: until the chip was done. */
function bars(d: Dots, t: Times, x: number, y: number, w: number, beat: number) {
  const n = Math.min(t.count, w), size = t.gaps.length, at = (i: number) => (t.head - n + i + size * 2) % size;
  let top = beat * 3; for (let i = 0; i < n; i++) top = Math.max(top, Math.min(200, t.gaps[at(i)]!));
  const high = (ms: number) => Math.min(GRAPH, Math.max(1, Math.round(ms / top * GRAPH)));
  for (let i = 0; i < n; i++) {
    const k = at(i), X = x + w - n + i, h = high(t.gaps[k]!), done = t.work[k]!;
    // A late one stands out as a whole bar; the others are a line whose unevenness can be seen.
    if (t.spike[k]) d.rect(X, y + GRAPH - h, 1, h, AMBER); else d.dot(X, y + GRAPH - h, WHITE);
    if (Number.isFinite(done)) d.dot(X, y + GRAPH - high(done), GREEN);
  }
  // Where every picture would stand if none were late.
  d.line(x, y + GRAPH - high(beat), x + w - 1, y + GRAPH - high(beat), FAINT, 2);
}

export class Overlay {
  private canvas = document.createElement('canvas');
  private dots = new Dots(1, 1);
  private timer = 0;
  constructor(root: HTMLElement, private read: () => Numbers, private size: () => { W: number; H: number; each: number }) { this.canvas.id = 'numbers'; this.canvas.setAttribute('aria-hidden', 'true'); this.canvas.hidden = true; root.append(this.canvas); }
  show(on: boolean) {
    clearInterval(this.timer); this.canvas.hidden = !on;
    if (on) { this.draw(); this.timer = window.setInterval(() => this.draw(), 350); }
  }
  draw() {
    const { W, H, each } = this.size(), [w, h] = roomFor(W, H);
    if (w !== this.dots.w || h !== this.dots.h) { this.dots = new Dots(w, h); this.canvas.width = w; this.canvas.height = h; }
    this.canvas.style.width = w * each + 'px'; this.canvas.style.height = h * each + 'px';
    paintNumbers(this.dots, this.read());
    this.canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(this.dots.data.buffer), w, h), 0, 0);
  }
}
