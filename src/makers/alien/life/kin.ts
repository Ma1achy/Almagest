/**
 * What all imagined life of one world has in common, in its sea and on its land: drawn from the one seed of that life (universe/common.ts `carried`) and from its star. Species keep their own needs and their own
 * designs: a maker asks those first, and among the finished kinds that suit takes the nearest to this record. Only what is grown new is built from it.
 */
import { draw } from '../../../core/chain';

export type Shares = readonly [red: number, green: number, blue: number];
export interface Kin {
  /** What lives on light takes it here, nm, over this half width; `lean`, -1 to 1: how far to the long side of what the star gives most of. `sent`: what thick tissue sends back at 610, 550 and 465 nm. */
  pigment: { peakNm: number; widthNm: number; lean: number; strength: number; sent: Shares };
  /** Of animals: the body, and its marks. */ skin: Shares; marks: Shares;
  /** Of the light that living things give, nm; null: none do. */ glowNm: number | null;
  /** How a body is built round its middle: in two halves, or so many alike; 0: round, without a front. */ sides: 0 | 2 | 3 | 5;
  /** Parts round a stem. */ whorl: 2 | 3 | 4 | 5;
  /** What holds a body up. */ frame: 'shell' | 'inner' | 'none';
}
const NM = [610, 550, 465] as const;
/** Where a black body gives most photons, nm times K; and what of it eyes and leaves can use, nm. */
const PHOTONS = 3.6697e6, FROM = 430, TO = 700;
/** The laws of cloud/alien-seas (makers/alien-seas/core/planet-ocean/src/alien/seas.rs `catchers`, makers/alien-seas/core/planet-ocean/src/alien/life.rs `flesh`): a main pigment a little short of the best light, a second in the blue, a third in the red; light sent back by thick tissue, Kubelka and Munk 1931. */
const SHORT = 28, LEAN = 12, WIDTH = 58, BLUE = [425, 50, 5] as const, RED = [676, 14, 1.6] as const, BASE = 0.05;
const flesh = (dyes: readonly (readonly [number, number, number])[]): Shares => NM.map(l => { const x = BASE + dyes.reduce((s, [at, wide, k]) => s + k * Math.exp(-(((l - at) / wide) ** 2)), 0); return 0.96 * (1 + x - Math.sqrt(x * x + 2 * x)); }) as unknown as Shares;
/** A colour by its turn, how much of it there is, 0 to 1, and how light. */
const hue = (turn: number, much: number, light: number): Shares => [0, 1, 2].map(k => light * (1 - much * (0.5 - 0.5 * Math.cos(2 * Math.PI * (turn - k / 3))))) as unknown as Shares;
/** By chance, each with its weight. */
const pick = <T>(u: number, of: readonly (readonly [T, number])[]): T => { let s = u * of.reduce((a, [, w]) => a + w, 0); for (const [x, w] of of) if ((s -= w) < 0) return x; return of[of.length - 1]![0]; };

/** `starK`: temperature of the star that gives most light there. */
export function kinOf(seed: number, starK: number): Kin {
  const u = (what: string) => draw(seed, `kin.${what}`), lean = 2 * u('lean') - 1, strength = 5.5 + 3 * u('strength'), peakNm = Math.min(TO, Math.max(FROM, PHOTONS / starK)) - SHORT + LEAN * lean, turn = u('hue');
  const sides = pick(u('sides'), [[2, 0.6], [3, 0.15], [5, 0.15], [0, 0.1]] as const);
  return {
    pigment: { peakNm, widthNm: WIDTH, lean, strength, sent: flesh([[peakNm, WIDTH, strength], BLUE, RED]) },
    skin: hue(turn, 0.25 + 0.5 * u('much'), 0.12 + 0.5 * u('light')), marks: hue(turn + 0.5 + 0.3 * (u('marks') - 0.5), 0.4 + 0.5 * u('marks-much'), 0.08 + 0.7 * u('marks-light')),
    // Most of what glows in our own sea does so between these.
    glowNm: u('glows') < 0.75 ? 440 + 66 * u('glow') : null,
    sides, whorl: sides === 3 || sides === 5 ? sides : pick(u('whorl'), [[2, 0.4], [3, 0.25], [4, 0.2], [5, 0.15]] as const), frame: pick(u('frame'), [['shell', 0.4], ['inner', 0.35], ['none', 0.25]] as const),
  };
}
