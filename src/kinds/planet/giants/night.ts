/** What a giant sends out by itself besides warmth: its aurora, one long exposure of its lightning (bands.py `night` of cloud/planet-giants), and the air it loses to its star (beyond.py `tail_light`). */
import type { Bands } from '../../../core/light/bands';
import type { V3 } from '../../../core/light/sunlight';
import { radiance } from '../../../core/light/planck';
import { Dice } from './dice';

/** Lines of hydrogen, um. */
export const H_ALPHA = .6563, H_BETA = .4861;
/** How well the eye sees them (CIE 1931), and lumens a watt at its best. */
const NMGY = 3.631e-32, C = 299792458, LUMENS = 683;
/** Light of narrow lines, W m-2 sr-1 at their wavelengths, in the channels of a picture: each fills the stretch of the band about the sample it falls to. */
export function linesIn(bands: Bands, lines: readonly (readonly [um: number, watts: number])[]): V3 {
  return bands.channels.map(ch => {
    const at = [...ch].sort((a, b) => a[0] - b[0]), nu = (um: number) => C / (um * 1e-6); let sum = 0;
    for (const [um, watts] of lines) {
      const seen = um * (1 + bands.z);
      at.forEach(([x, w], i) => { const a = i ? .5 * (at[i - 1]![0] + x) : at[1] ? x - .5 * (at[1]![0] - x) : .95 * x, b = at[i + 1] ? .5 * (at[i + 1]![0] + x) : i ? x + .5 * (x - at[i - 1]![0]) : 1.05 * x; if (seen >= a && seen < b) sum += w * watts / (nu(a) - nu(b)) / NMGY / (1 + bands.z) ** 3; });
    }
    return sum;
  }) as unknown as V3;
}
/** The eye's curve in daylight (CIE 1931, every 20 nm from .40), and the light a black body gives by it, cd m-2. */
const SEEN = [.0004, .004, .023, .06, .13902, .323, .71, .954, .995, .87, .631, .381, .175, .061, .017, .0041];
export const candelas = (kelvin: number) => LUMENS * SEEN.reduce((a, v, i) => { const um = .4 + .02 * i; return a + v * radiance(kelvin, um) * NMGY * C / (um * 1e-6) ** 2 * 2e-8; }, 0);
const body = (bands: Bands, kelvin: number): V3 => bands.channels.map(ch => ch.reduce((a, [um, w]) => a + w * radiance(kelvin, um, bands.z), 0)) as unknown as V3;

/** Aurora straight up where it is as bright as its mean: 45 and 12 thousand rayleigh of the old maker, whose screen colour the two lines alone give when they hold this much. */
export const auroraOf = (bands: Bands): V3 => linesIn(bands, [[H_ALPHA, 8.30e-6], [H_BETA, 4.95e-6]]);
/** Lightning is a hot gas: its old screen colour is that of 9,500 K. For one joule over each square metre of cloud in the 15 seconds of the picture: 100 lumens a watt, .938 of them in that colour. */
export function flashOf(bands: Bands): V3 { const k = .947 * 100 / 15 / Math.PI / candelas(9500); return body(bands, 9500).map(x => x * k) as V3; }
/** Of the tail, for a unit of its depth: its red line and starlight that it scatters, by the light that a white face there would send (`face`, cd m-2). THEORETICAL, and far brighter than a real one, so that it can be seen. */
export function tailOf(bands: Bands, kelvin: number, face: number): V3 {
  const a = linesIn(bands, [[H_ALPHA, TAIL[0] * face / LUMENS], [H_BETA, TAIL[1] * face / LUMENS]]), white = body(bands, kelvin), k = TAIL[2] * face / candelas(kelvin); return a.map((x, c) => x + k * white[c]!) as V3;
}
/** Shares of the two lines (W for each lumen of a white face, by 683) and of white in the old colour 1 : .30 : .42, whose strength is .0074 of a white face. */
export const TAIL = [.01017, .00133, .00238] as const;

/** Flashes of the exposure: longitude and latitude (degrees), log of joules of light. Storm belts of both halves, four of five in sixty clusters. */
export function flashes(): { lon: number; lat: number; joules: number }[] {
  const g = new Dice(4), many = (n: number, f: () => number) => Array.from({ length: n }, f), lat = [[46, 5, 420], [-48, 6, 260], [13, 3, 90], [-16, 3, 70]].flatMap(([m, s, n]) => many(n!, () => m! + s! * g.normal())), n = lat.length;
  const lon = many(n, () => g.between(0, 360)), homes = many(60, () => g.between(0, 360)), sure = many(n, () => g.one()), home = many(n, () => g.below(60)), off = many(n, () => 1.6 * g.normal()), log = many(n, () => 8.6 + .7 * g.normal());
  return lat.map((la, i) => ({ lon: sure[i]! < .8 ? homes[home[i]!]! + off[i]! : lon[i]!, lat: la, joules: log[i]! }));
}
/** Cells of the list, in degrees a side; numbers of a flash. */
export const CELL = 4, CELLS = [360 / CELL, 180 / CELL] as const, FLASH = 5, FLASHES = 840;
/** The list for the shader, in numbers that half floats hold: for each cell, by latitude and then longitude, its first flash and how many; then the flashes: longitude and latitude as 2048ths of a turn and 2048ths of those, log of joules. */
export function flashList(): Float32Array<ArrayBuffer> {
  const [nx, ny] = CELLS, all = flashes().map(f => { const x = ((f.lon / 360) % 1 + 1) % 1, y = Math.min(Math.max((f.lat + 90) / 360, 0), .5 - 1e-9); return { x, y, e: f.joules, cell: Math.floor(y * 360 / CELL) * nx + Math.floor(x * nx) }; }).sort((a, b) => a.cell - b.cell);
  const out = new Float32Array(2 * nx * ny + FLASH * all.length);
  all.forEach((f, i) => { if (!out[2 * f.cell + 1]) out[2 * f.cell] = i; out[2 * f.cell + 1]!++; const X = f.x * 2048, Y = f.y * 2048; out.set([Math.floor(X), X % 1, Math.floor(Y), Y % 1, f.e], 2 * nx * ny + FLASH * i); });
  return out;
}
