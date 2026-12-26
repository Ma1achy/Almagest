// When a geyser plays: known at any time from the seed, with no history to run. Shape after Old Faithful (GSA Today 2013, ABSTRACT; Wikipedia):
// plays of 1.5 to 5 min, 55 to 120 min apart; a short play spends less heat and is followed by a short wait.
import { hash4 } from '../planet-surfaces/core.ts';
export interface Geyser { seed: number; /** mean time between plays, s */ period: number; /** height of the jet, m */ height: number; /** 0 clockwork .. 1 erratic */ loose: number }
export const OLD: Geyser = { seed: 3, period: 5100, height: 44, loose: 1 };
const h = (k: number, s: number) => hash4(k, 17, 5, s) / 4294967296;
/** Length of play k, s: about a third are short. */
export const play = (g: Geyser, k: number) => { const u = h(k, g.seed); return (u < 0.33 ? 95 + 60 * h(k, g.seed + 1) : 200 + 90 * h(k, g.seed + 1)) * g.period / 5100; };
/** Start of play k. The beat is kept by the pipe's steady heat; a short play before it brings it forward, a long one puts it back. */
export const start = (g: Geyser, k: number) => { const s = g.period / 5100, d = play(g, k - 1) / s; return k * g.period + g.loose * s * ((d < 170 ? -720 : 360) + 700 * (h(k, g.seed + 2) - 0.5)); };
/** Height of the jet now, m, and the time since this play began (s; negative: still waiting, splashing in the pipe for the last few minutes). */
export function now(g: Geyser, t: number): { height: number; since: number } {
  const k0 = Math.floor(t / g.period); for (let k = k0 + 1; k >= k0 - 1; k--) { const a = t - start(g, k), D = play(g, k); if (a >= 0 && a < D) { const up = Math.min(1, a / 18), down = a > 0.45 * D ? Math.max(0.08, 1 - (a - 0.45 * D) / (0.55 * D)) : 1; return { height: g.height * up * down * (0.88 + 0.24 * h(Math.floor(a / 3), g.seed + k)), since: a }; } if (a < 0 && a > -240) return { height: h(Math.floor(a / 7), g.seed + k) > 0.6 ? 0.05 * g.height : 0, since: a }; } return { height: 0, since: -1e9 };
}
