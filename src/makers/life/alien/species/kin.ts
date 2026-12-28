import { draw } from '../../../../core/random/chain';

export type Shares = readonly [red: number, green: number, blue: number];
export interface Kin {
  pigment: { peakNm: number; widthNm: number; lean: number; strength: number; sent: Shares };
    skin: Shares; marks: Shares;
    glowNm: number | null;
    sides: 0 | 2 | 3 | 5;
    whorl: 2 | 3 | 4 | 5;
    frame: 'shell' | 'inner' | 'none';
}
const NM = [610, 550, 465] as const;
const PHOTONS_NM_K = 3.6697e6, FROM_NM = 430, TO_NM = 700;
// source: cloud/alien-seas (seas.rs, life.rs), Kubelka & Munk 1931
const SHORT = 28, LEAN = 12, WIDTH = 58, BLUE = [425, 50, 5] as const, RED = [676, 14, 1.6] as const, BASE = 0.05;
const fleshBand = (dyes: readonly (readonly [number, number, number])[], l: number): number => {
  const x = BASE + dyes.reduce((s, [at, wide, k]) => s + k * Math.exp(-(((l - at) / wide) ** 2)), 0);
  return 0.96 * (1 + x - Math.sqrt(x * x + 2 * x));
};
const flesh = (dyes: readonly (readonly [number, number, number])[]): Shares => [fleshBand(dyes, NM[0]), fleshBand(dyes, NM[1]), fleshBand(dyes, NM[2])];
const hueBand = (turn: number, much: number, light: number, k: number): number => light * (1 - much * (0.5 - 0.5 * Math.cos(2 * Math.PI * (turn - k / 3))));
const hue = (turn: number, much: number, light: number): Shares => [hueBand(turn, much, light, 0), hueBand(turn, much, light, 1), hueBand(turn, much, light, 2)];
const pick = <T>(u: number, of: readonly (readonly [T, number])[]): T => { let s = u * of.reduce((a, [, w]) => a + w, 0); for (const [x, w] of of) if ((s -= w) < 0) return x; return of[of.length - 1]![0]; };

export function kinOf(seed: number, starK: number): Kin {
  const u = (what: string) => draw(seed, `kin.${what}`), lean = 2 * u('lean') - 1, strength = 5.5 + 3 * u('strength'), peakNm = Math.min(TO_NM, Math.max(FROM_NM, PHOTONS_NM_K / starK)) - SHORT + LEAN * lean, turn = u('hue');
  const sides = pick(u('sides'), [[2, 0.6], [3, 0.15], [5, 0.15], [0, 0.1]] as const);
  return {
    pigment: { peakNm, widthNm: WIDTH, lean, strength, sent: flesh([[peakNm, WIDTH, strength], BLUE, RED]) },
    skin: hue(turn, 0.25 + 0.5 * u('much'), 0.12 + 0.5 * u('light')), marks: hue(turn + 0.5 + 0.3 * (u('marks') - 0.5), 0.4 + 0.5 * u('marks-much'), 0.08 + 0.7 * u('marks-light')),
    glowNm: u('glows') < 0.75 ? 440 + 66 * u('glow') : null,
    sides, whorl: sides === 3 || sides === 5 ? sides : pick(u('whorl'), [[2, 0.4], [3, 0.25], [4, 0.2], [5, 0.15]] as const), frame: pick(u('frame'), [['shell', 0.4], ['inner', 0.35], ['none', 0.25]] as const),
  };
}
