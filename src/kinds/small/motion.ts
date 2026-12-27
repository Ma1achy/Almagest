/**
 * How small things move, as formulas of time (motion.ts of cloud/inner-zoom, line by line). In water a micrometre-sized body has no coast: it stops within a hair of an atom's width once it stops pushing.
 * So speed is set by the push now, and heat never lets it be. Any moment is reached at once and gives the same place, whichever way one comes to it. Metres and seconds.
 */
import { steps, window, type Moment } from '../../universe/time/clock';
import { u01 } from './noise';

const { sin, cos, sqrt, floor, min, PI } = Math;
/** Bell curve bounded at 6, by twelve draws. */
export const bell = (...w: number[]): number => { let s = -6; for (let i = 0; i < 12; i++) s += u01(...w, 7000 + i); return s; };
export const KB = 1.380649e-23;
/** Diffusion of a ball of radius r (m), m2/s: Stokes and Einstein. */
export const diffusion = (r: number, T = 293, eta = 1e-3): number => KB * T / (6 * PI * eta * r);
/** How far a ball goes on after its push ends, m: speed times mass over drag. */
export const coast = (r: number, v: number, rho = 1050, eta = 1e-3): number => v * 2 * rho * r * r / (9 * eta);
export const WINDOW_S = 64;
/** Brownian path by midpoints, `u` of the way through window `k`: between windows it is pinned to a slow wander, so that it stays in its room (wrong for times beyond a window). */
export function jostleIn(seed: number, axis: number, k: number, u: number, D: number, W = WINDOW_S, deep = 14): number {
  const s = sqrt(2 * D * W), pin = (n: number) => bell(seed, axis, n, 1) * s; let a = pin(k), b = pin(k + 1), w = 1, id = 1;
  for (let i = 0; i < deep; i++) { w /= 2; const m = (a + b) / 2 + bell(seed, axis, k, id, 2) * sqrt(D * W * w); if (u < 0.5) { b = m; u *= 2; id *= 2; } else { a = m; u = u * 2 - 1; id = id * 2 + 1; } }
  return a + (b - a) * u;
}
export const jostle = (seed: number, axis: number, t: number, D: number, W = WINDOW_S, deep = 14): number => { const k = floor(t / W); return jostleIn(seed, axis, k, t / W - k, D, W, deep); };

export interface Swim { speed: number; run: number; tumble: number; r: number; range: number }
export const SWIMMERS = { rod: { speed: 22e-6, run: 1, tumble: 0.12, r: 0.6e-6, range: 120e-6 }, whip: { speed: 110e-6, run: 1.6, tumble: 0.25, r: 4e-6, range: 600e-6 }, ciliate: { speed: 900e-6, run: 6, tumble: 0.6, r: 40e-6, range: 6e-3 } } as const satisfies Record<string, Swim>;
const LEGS = 32;
/** The 32 runs of a swimmer: its headings, and where each run begins. Their sum is taken out, so that it stays in its room. */
export interface Runs { S: Swim; a: Float64Array; x: Float64Array; y: Float64Array; mx: number; my: number }
export function runsOf(kind: keyof typeof SWIMMERS, seed: number): Runs {
  const S = SWIMMERS[kind], a = Float64Array.from({ length: LEGS }, (_, i) => 2 * PI * u01(seed, i, 3)), x = new Float64Array(LEGS), y = new Float64Array(LEGS); let mx = 0, my = 0;
  for (const q of a) { mx += cos(q); my += sin(q); } mx /= LEGS; my /= LEGS;
  for (let i = 1; i < LEGS; i++) { x[i] = x[i - 1]! + cos(a[i - 1]!) - mx; y[i] = y[i - 1]! + sin(a[i - 1]!) - my; }
  return { S, a, x, y, mx, my };
}
/** Runs in straight lines and turns on the spot. `share` of the 32 done. Without heat's own part. `a`: its heading; `next` and `turning`: the one after, and how far it has turned to it. */
export function along({ S, a, x, y, mx, my }: Runs, share: number): { p: [number, number]; a: number; pushing: boolean; next: number; turning: number } {
  const q = share * LEGS, m = min(LEGS - 1, floor(q)), f = q - m, on = S.run / (S.run + S.tumble), g = min(1, f / on), d = S.speed * S.run;
  return { p: [(x[m]! + (cos(a[m]!) - mx) * g) * d, (y[m]! + (sin(a[m]!) - my) * g) * d], a: a[m]!, pushing: f < on, next: a[(m + 1) % LEGS]!, turning: f < on ? 0 : (f - on) / (1 - on) };
}
const lap = (S: Swim) => LEGS * (S.run + S.tumble);
/** The old formula whole: place and heading at t. */
export function swim(kind: keyof typeof SWIMMERS, seed: number, t: number): { p: [number, number]; a: number; pushing: boolean } {
  const r = runsOf(kind, seed), T = lap(r.S), { p, a, pushing } = along(r, t / T - floor(t / T)), D = diffusion(r.S.r);
  return { p: [p[0] + jostle(seed, 1, t, D), p[1] + jostle(seed, 2, t, D)], a, pushing };
}

const LAPS = { rod: steps(lap(SWIMMERS.rod)), whip: steps(lap(SWIMMERS.whip)), ciliate: steps(lap(SWIMMERS.ciliate)) } as const, WINDOW = steps(WINDOW_S);
/** What every swimmer needs of a moment: how far into its 32 runs each kind is, and into heat's window. */
export interface Now { share: Readonly<Record<keyof typeof SWIMMERS, number>>; k: number; u: number }
export function nowOf(t: Moment): Now { const w = window(t, WINDOW); return { share: { rod: window(t, LAPS.rod).share, whip: window(t, LAPS.whip).share, ciliate: window(t, LAPS.ciliate).share }, k: Number(BigInt.asIntN(32, w.number)), u: w.share }; }
const DEEP = 14;
/** One swimmer of a picture: at the clock's zero it is where the picture has it, turned as there. */
export class Swimmer {
  private readonly runs: Runs; private readonly D: number; private readonly c: number; private readonly s: number; private readonly start: [number, number];
  /** Heat's path, an axis each: the halves of the window that hold the last moment asked for, so that only the finest are worked out anew. */
  private readonly held = [0, 1].map(() => ({ k: NaN, id: new Int32Array(DEEP + 1), a: new Float64Array(DEEP + 1), b: new Float64Array(DEEP + 1) }));
  constructor(private readonly kind: keyof typeof SWIMMERS, private readonly seed: number, private readonly turn: number) {
    this.runs = runsOf(kind, seed); this.D = diffusion(this.runs.S.r); this.start = [jostleIn(seed, 1, 0, 0, this.D), jostleIn(seed, 2, 0, 0, this.D)];
    this.c = cos(turn - this.runs.a[0]!); this.s = sin(turn - this.runs.a[0]!);
  }
  /** Way from where the picture has it, m, and its heading. Without the jostle. */
  run(t: Now): { x: number; y: number; a: number } {
    const { p, a, next, turning } = along(this.runs, t.share[this.kind]), way = ((next - a) % (2 * PI) + 3 * PI) % (2 * PI) - PI, e = turning * turning * (3 - 2 * turning);
    return { x: p[0] * this.c - p[1] * this.s, y: p[0] * this.s + p[1] * this.c, a: this.turn + a + way * e - this.runs.a[0]! };
  }
  /** What heat adds to it, m, followed down to steps of about `fine` m. */
  shaken(t: Now, fine: number): [number, number] {
    const { D, seed } = this, deep = Math.max(1, min(DEEP, Math.ceil(Math.log2(2 * D * WINDOW_S / (fine * fine))))), one = (axis: number) => {
      const h = this.held[axis]!, s = sqrt(2 * D * WINDOW_S); if (h.k !== t.k) { h.k = t.k; h.id.fill(0); h.id[0] = 1; h.a[0] = bell(seed, axis + 1, t.k, 1) * s; h.b[0] = bell(seed, axis + 1, t.k + 1, 1) * s; }
      let id = 1, u = t.u, w = 1, had = true;
      for (let i = 1; i <= deep; i++) {
        w /= 2; const right = u >= 0.5, now = 2 * id + Number(right); u = 2 * u - Number(right);
        if (!had || h.id[i] !== now) { had = false; const a = h.a[i - 1]!, b = h.b[i - 1]!, m = (a + b) / 2 + bell(seed, axis + 1, t.k, id, 2) * sqrt(D * WINDOW_S * w); h.id[i] = now; h.a[i] = right ? m : a; h.b[i] = right ? b : m; for (let j = i + 1; j <= DEEP; j++) h.id[j] = 0; }
        id = now;
      }
      return h.a[deep]! + (h.b[deep]! - h.a[deep]!) * u - this.start[axis]!;
    };
    return [one(0), one(1)];
  }
}
