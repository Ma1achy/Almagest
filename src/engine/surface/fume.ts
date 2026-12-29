/** Fire and smoke that belong to a thing: a kind says where its own are (`Kind.fume`), in the makers' words (body/fume.wgsl reads them); the march of the air takes them in, before the ground, the sky and things alike. */
import { FUME, FUME_AT, MOST_FUME, type FumeNow } from '../../photometric/body/fume';
import type { Bands } from '../../photometric/body/frame';
import { radiance } from '../../photometric/body/planck';
import { mean3, planckFloats } from '../matter/table';
import type { V3 } from '../matter/types';
import type { Seen } from '../items';

/** On the thing's own axes, m: a ball that holds all of it, and what it is: 4 jet, 5 net of smoke, 6 fall into air, 7 torch, then its numbers. */
export interface Fume { mid: V3; reachM: number; words: Uint32Array<ArrayBuffer> }

const SUN_SR = Math.PI * (6.957e8 / 1.495978707e11) ** 2, ids = new WeakMap<Uint32Array, number>(); let next = 1;
const idOf = (w: Uint32Array<ArrayBuffer>) => ids.get(w) ?? (ids.set(w, next), next++);
const colours = new WeakMap<Bands, Float32Array<ArrayBuffer>>();
/** Sunlight at 1 au on a facing square metre, in the bands. */
export const sunIn = (bands: Bands): number[] => mean3(bands, x => radiance(5772, x, bands.z)).map(x => x * SUN_SR);
/** The bands' part of the head, from the first word on. */
function bandWords(bands: Bands): Float32Array<ArrayBuffer> {
  let f = colours.get(bands);
  if (f) return f;
  f = new Float32Array(FUME_AT); const um = mean3(bands, x => x), seen = um[1] < 0.8, light = (T: number) => mean3(bands, x => radiance(T, x, bands.z)), sun = light(5772);
  // The makers' lamps give light of a warmth by its flow in klm: their sunlight was 133 klx, shared out as brightness over three colours.
  const lamp = (T: number) => { const l = light(T), lum = l.reduce((a, x, c) => a + [0.2126, 0.7152, 0.0722][c]! * x / sun[c]!, 0) * 133 / SUN_SR; return seen ? l.map(x => x / lum) : [0, 0, 0]; };
  f.set(um, FUME.um); f.set(sun.map(x => x * SUN_SR / 133), FUME.scale); f.set(lamp(4200), FUME.shock); f.set(lamp(14000), FUME.torch); f.set(planckFloats(bands), FUME.kelvin);
  colours.set(bands, f); return f;
}
/** The largest in view, as the shaders read them; null: none. */
export function fumesNow(all: Iterable<Seen>, there: (s: Seen) => number, bands: Bands): FumeNow | null {
  const list: { s: Seen; f: Fume; mid: V3; size: number }[] = [];
  for (const s of all) for (const f of s.entry.kind.fume?.(s.entry.item.data) ?? []) { const mid = [0, 1, 2].map(k => s.at[k]! + f.mid[0] * s.axes[0][k]! + f.mid[1] * s.axes[1][k]! + f.mid[2] * s.axes[2][k]!) as unknown as V3; list.push({ s, f, mid, size: f.reachM / Math.max(Math.hypot(...mid), f.reachM) }); }
  if (!list.length) return null;
  const kept = list.sort((a, b) => b.size - a.size).slice(0, MOST_FUME).sort((a, b) => idOf(a.f.words) - idOf(b.f.words)), head = new Uint32Array(bandWords(bands).slice().buffer), f = new Float32Array(head.buffer), at = new Map<Uint32Array, number>(), data: Uint32Array<ArrayBuffer>[] = [];
  let words = 0; head[FUME.count] = kept.length;
  kept.forEach(({ s, f: q, mid }, i) => {
    if (!at.has(q.words)) { at.set(q.words, FUME_AT + words); data.push(q.words); words += q.words.length; }
    const o = FUME.list + FUME.row * i; f.set(s.at, o); head[o + 3] = q.words[0]!; f.set(s.axes[0], o + 4); head[o + 7] = at.get(q.words)! + 1; f.set(s.axes[1], o + 8); f[o + 11] = q.reachM; f.set(s.axes[2], o + 12); f[o + 15] = there(s); f.set(mid, FUME.mids + 4 * i);
  });
  return { head, data, words, key: data.map(idOf).join() };
}
