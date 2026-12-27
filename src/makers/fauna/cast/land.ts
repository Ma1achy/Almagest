/** The ground of the places where casts stand (src/makers/flora/growth/ages.ts, elsewhere.ts), as their makers' land files had it (animals-2/place.ts): x0, y0, step, count, then rows of heights, m. */
import { CAST_PLACES as AGES } from '../../flora/forest/elsewhere';
import { CAUSED, CausedPlace } from '../../flora/sites/caused';
import { country, type Country } from '../../flora/sites/causes/land';
import { CASTS } from './casts';

const N = 240, made = new Map<string, Float32Array>(), known = new Map<string, { L: Country; x0: number; y0: number; step: number }>();
/** The place of a cast that is in this engine. */
export const placeOf = (cast: string): string | undefined => { const p = /^place (\S+)/m.exec(CASTS[cast]?.text ?? '')?.[1]; return p && p in AGES ? p : undefined; };
/** Casts whose place this is, by the name a world gives its maker (`l-…`). */
export const castAt = (maker: string): string | undefined => { const c = maker.startsWith('l-') ? maker.slice(2) : ''; return c in CASTS && placeOf(c) ? c : undefined; };
function ground(place: string) {
  let g = known.get(place);
  if (!g) { const P = AGES[place]!(), step = P.step ?? 0.25, m = P.middle ?? P.eye; known.set(place, g = { L: country(P.ground), x0: Math.fround(m[0] - N * step / 2), y0: Math.fround(m[1] - N * step / 2), step: Math.fround(step) }); }
  return g;
}
export function landOf(place: string): Float32Array {
  let h = made.get(place); if (h) return h;
  const { L, x0, y0, step } = ground(place); h = new Float32Array(4 + N * N); h.set([x0, y0, step, N]);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[4 + j * N + i] = L.high(x0 + i * step, y0 + j * step, 0.05);
  made.set(place, h); return h;
}
/** Height under a point of that net, as the casts read it, without making all of it. */
export function heightAt(place: string, x: number, y: number): number {
  const { L, x0, y0, step } = ground(place), c = (v: number, o: number) => Math.min(Math.max((v - o) / step, 0), N - 1.001), u = c(x, x0), v = c(y, y0), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, g = (i: number, j: number) => L.high(x0 + i * step, y0 + j * step, 0.05);
  return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
}
/** The spot of that land that the engine's place counts from. */
export const middleOf = (cast: string): readonly [number, number] => new CausedPlace(CAUSED[`l-${cast}`]!()).middle;
