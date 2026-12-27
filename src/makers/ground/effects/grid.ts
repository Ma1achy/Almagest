/** What the laws of `mist_law` (engine/body/shaders/mist.wgsl) read beside their own numbers: the ground's height about the eye of the picture, so that they hug it, and the gusts of the shared wind. Made in a worker. */
import { heldFile } from '../../../core/wasm';
import { GLOW_STEPS } from '../../land/cloud';
import { lampOf } from '../../land/lava-places/heat';
import { isLavaPlace, lavaPlace } from '../../land/lava-places/place';
import { bit, skinAt } from '../../land/lava-places/skin';
import type { V3 } from '../../../core/light/sunlight';
import { keptOf } from '../kept';
import { fullAt, type Maker } from '../makers';
import { GROUND, isRiver, levelAt } from '../core';
import { EFFECTS, HUG, HUG_M, inAir, looseOf, looseWords, LOOSE_WORDS, meanWind, type OnMelt, OVER, type Effect, type InAir } from './index';

/** Light through ice crystals by direction, for a sun at one height (tools/ground/ice.rs): 720 by 720 words. */
const ICE = { 'ice-20': heldFile('ice-20', () => new URL('./ice-20.bin', import.meta.url)), 'ice-low': heldFile('ice-low', () => new URL('./ice-low.bin', import.meta.url)) };
/** Light thrown by even small drops, by angle (tools/ground/drops.rs): eight radii by 1024. */
const DROPS = heldFile('drops', () => new URL('./drops.bin', import.meta.url));
/** The old program's own maps of the wind 8 m up about the eye (its wind.ts), by its ten-minute speed: the largest number, m/s, then toward x and toward y as signed bytes of it, 41 by 41 points 6 m apart, 49 moments a quarter of a second apart. */
const GUSTS = { 'wind-0.6': heldFile('wind-0.6', () => new URL('./wind/0.6.bin', import.meta.url)), 'wind-1.5': heldFile('wind-1.5', () => new URL('./wind/1.5.bin', import.meta.url)), 'wind-14': heldFile('wind-14', () => new URL('./wind/14.bin', import.meta.url)), 'wind-2.5': heldFile('wind-2.5', () => new URL('./wind/2.5.bin', import.meta.url)), 'wind-3': heldFile('wind-3', () => new URL('./wind/3.bin', import.meta.url)), 'wind-5': heldFile('wind-5', () => new URL('./wind/5.bin', import.meta.url)) }, GUST = { n: 41, cellM: 6, moments: 49 };
/** Words before the heights: points a side; m apart; the first point, x and y; then of the gusts: points a side, m apart, the first point x and y, where their bytes begin (0: none), moments; mean wind x and y; what it sends back in the three colours; where the crystals' table begins;
 * the gusts' largest number; where the loose things' sources begin, and how many there are; at 23 how much of the ground is snow whose flakes glitter; then where the light of melt in the air begins (0: none), and its colours; where the table of small drops begins; from word 24 on the radius of a sheet's drops at its edge and within it, um, and its cover; or, for a place whose air bends looks, the air, K, the strength of its swirls and how fast they cross, and at 27 how much warmer the ground is (engine/body/shaders/mirage.wgsl). */
export const EFFECT_HEAD = 28;
/** Nodes of the light that melt throws into the air over it, across, along and up, and the half width and the height they fill, m. */
export const LAMPS = { n: 64, up: 8, halfM: 500, highM: 42 };
/** `loose`: how many pieces may fly about (engine/surface/loose.ts). */
export interface EffectMade { words: Uint32Array<ArrayBuffer>; bodies: InAir[]; loose: number; /** Where the colours of melt's light begin (engine/body/cloud.ts, colour). */ glow?: number }
export function makeEffect(of: string | Effect | Effect<OnMelt>): EffectMade {
  const e = typeof of === 'string' ? EFFECTS[of] ?? OVER[of]! : of, melt = isLavaPlace(e.on) ? lavaPlace(e.on).scene : null, { eye, look } = melt ? { eye: melt.stand.eye as V3, look: melt.stand.at as V3 } : 'from' in e && e.from ? e.from : keptOf(e.on as Maker), dx = 2 * HUG_M / HUG, x0 = eye[0] - HUG_M, y0 = eye[1] - HUG_M, points = Float32Array.from({ length: 2 * HUG * HUG }, (_, i) => i & 1 ? y0 + Math.floor((i >> 1) / HUG) * dx : x0 + (i >> 1) % HUG * dx);
  const under = (at: Float32Array, wide: number) => { if (melt) return Float32Array.from({ length: at.length / 2 }, (_, i) => melt.height(at[2 * i]!, at[2 * i + 1]!, wide)); const on = e.on as Maker, g = fullAt(on, [...at], wide), level = isRiver(on) ? levelAt(on, at) : null; return Float32Array.from({ length: at.length / 2 }, (_, i) => Math.max(g[GROUND * i]!, level?.[i] ?? -1e9)); };
  const bodies = inAir(e, eye, look), loose = looseWords(looseOf(e, eye, look, (x, y) => under(new Float32Array([x, y]), dx)[0]!, melt ? seams(eye, look) : [])), none = new Uint8Array(0), gusts = e.gusts ? new Uint8Array(GUSTS[e.gusts].bytes()) : none, ice = e.ice ? new Uint8Array(ICE[e.ice].bytes()) : none;
  const gustsAt = EFFECT_HEAD + HUG * HUG, iceAt = gustsAt + Math.max(0, gusts.length / 4 - 1), looseAt = iceAt + ice.length / 4, lampsAt = looseAt + loose.words.length, nodes = melt ? LAMPS.n ** 2 * LAMPS.up : 0, dropsAt = lampsAt + nodes + (melt ? 3 * GLOW_STEPS : 0), drops = e.sheet ? new Uint8Array(DROPS.bytes()) : none, words = new Uint32Array(dropsAt + drops.length / 4), f = new Float32Array(words.buffer), bytes = new Uint8Array(words.buffer);
  words[0] = HUG; f.set([dx, x0, y0], 1); words[4] = GUST.n; f.set([GUST.cellM, eye[0] - GUST.cellM * (GUST.n - 1) / 2, eye[1] - GUST.cellM * (GUST.n - 1) / 2], 5); words[8] = e.gusts ? gustsAt : 0; words[9] = GUST.moments; f.set(meanWind(e.state), 10); f.set(bodies[0]?.sent ?? [1, 1, 1], 12);
  words[15] = e.ice ? iceAt : 0; f[16] = e.gusts ? new DataView(gusts.buffer).getFloat32(0, true) : 0; words[17] = looseAt; words[18] = loose.words.length / LOOSE_WORDS; f[23] = e.on === 'snow' ? e.state.snow : 0; if ('bent' in e && e.bent) f.set([e.state.t + 273.15, 6e-13 * (10 * e.state.excess ** 1.33 / 200) ** 1.33, Math.hypot(...meanWind(e.state)) / 2, e.state.excess], 24);
  f.set(under(points, dx), EFFECT_HEAD); if (e.gusts) bytes.set(gusts.subarray(4), 4 * gustsAt); bytes.set(ice, 4 * iceAt); words.set(loose.words, looseAt); if (melt) { words[20] = lampsAt; words[21] = lampsAt + nodes; words.set(meltLight(melt.lights, eye), lampsAt); }
  if (e.sheet) { words[22] = dropsAt; f.set(e.sheet, 24); bytes.set(drops, 4 * dropsAt); }
  if (loose.all || 'bent' in e && e.bent) bodies.push({ law: 'loose', at: [0, 0, 0], half: [0, 0, 0], much: 0, a: 0, sent: [1, 1, 1] });
  return { words, bodies, loose: loose.all, ...(melt ? { glow: lampsAt + nodes } : {}) };
}

/** Open seams before the eye that throw sparks, at most 26 (shots.rs, loose): looked for by chance, the nearer the likelier. */
function seams(eye: V3, look: V3): { at: V3; own: number }[] {
  const out: { at: V3; own: number }[] = [], ahead = Math.atan2(look[1] - eye[1], look[0] - eye[0]), one = { z: 0, c: [0, 0, 0] as V3, a: 0, glass: 0, kelvin: 0 };
  for (let i = 0; i < 60000 && out.length < 26; i++) { const a = ahead + 1.3 * (bit(i, 11) - 0.5), d = 2.5 + 26 * bit(i, 12) * bit(i, 13), x = eye[0] + d * Math.cos(a), y = eye[1] + d * Math.sin(a); if (skinAt(x, y, 0.02, one).kelvin > 1250) out.push({ at: [x, y, one.z], own: bit(out.length, 77) }); }
  return out;
}
/** The mean light that melt sends through each node of the air over it, all ways round, from its lights (makers/land/planet-lava/trace.ts, LN numbers each), in the words of a cloud lit by melt (makers/land/cloud.ts). */
function meltLight(lights: Float32Array, eye: V3): Uint32Array {
  const { n, up, halfM, highM } = LAMPS, out = new Uint32Array(n * n * up), sum = [0, 0, 0];
  for (let k = 0, o = 0; k < up; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, o++) {
    const x = eye[0] + halfM * (2 * i / (n - 1) - 1), y = eye[1] + halfM * (2 * j / (n - 1) - 1), z = eye[2] - 1.5 + highM * k / (up - 1) + 0.5; sum.fill(0);
    for (let q = 0; q < lights.length; q += 10) { const X = x - lights[q]!, Y = y - lights[q + 1]!, Z = z - lights[q + 2]!, d2 = X * X + Y * Y + Z * Z, w = Math.max(Z / Math.sqrt(d2), 0.05) / (4 * Math.PI * (d2 + lights[q + 9]! / 4 + 1)); for (let c = 0; c < 3; c++) sum[c]! += w * lights[q + 6 + c]!; }
    const l = lampOf(sum, 1); out[o] = Math.round(65535 * l.much) | Math.round(65535 * l.heat) << 16;
  }
  return out;
}
