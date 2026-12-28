import { lightSpeedMS } from '../../../../core/physics/constants';
// source: cloud/planet-giants bands.py (night), beyond.py (tail_light)
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { linesIn } from '../../../../core/physics/light/emission/lines';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { radiance } from '../../../../core/physics/light/planck';
import { Dice } from '../../../../core/random/dice';

export const H_ALPHA = .6563, H_BETA = .4861;
/** How well the eye sees them (CIE 1931), and lumens a watt at its best. */
const NMGY = 3.631e-32, C = lightSpeedMS, LUMENS = 683;
/** The eye's curve in daylight (CIE 1931, every 20 nm from .40), and the light a black body gives by it, cd m-2. */
const SEEN = [.0004, .004, .023, .06, .13902, .323, .71, .954, .995, .87, .631, .381, .175, .061, .017, .0041];
export const candelas = (kelvin: number) => LUMENS * SEEN.reduce((a, v, i) => { const um = .4 + .02 * i; return a + v * radiance(kelvin, um) * NMGY * C / (um * 1e-6) ** 2 * 2e-8; }, 0);
const body = (bands: Bands, kelvin: number): Vector3 => {
  const c = bands.channels.map(ch => ch.reduce((a, [um, w]) => a + w * radiance(kelvin, um, bands.z), 0));
  return [c[0]!, c[1]!, c[2]!];
};

// source: cloud/planet-giants (45, 12 kR)
export const auroraOf = (bands: Bands): Vector3 => linesIn(bands, [[H_ALPHA, 8.30e-6], [H_BETA, 4.95e-6]]);
// source: cloud/planet-giants (9500 K, 15 s, 100 lm/W)
export function flashOf(bands: Bands): Vector3 { const k = .947 * 100 / 15 / Math.PI / candelas(9500); return body(bands, 9500).map(x => x * k) as Vector3; }
// source: ESTIMATE, theoretical scaled tail; face in cd m-2
export function tailOf(bands: Bands, kelvin: number, face: number): Vector3 {
  const a = linesIn(bands, [[H_ALPHA, TAIL[0] * face / LUMENS], [H_BETA, TAIL[1] * face / LUMENS]]), white = body(bands, kelvin), k = TAIL[2] * face / candelas(kelvin); return a.map((x, c) => x + k * white[c]!) as Vector3;
}
export const TAIL = [.01017, .00133, .00238] as const;

export function flashes(): { lon: number; lat: number; joules: number }[] {
  const g = new Dice(4), many = (n: number, f: () => number) => Array.from({ length: n }, f), lat = [[46, 5, 420], [-48, 6, 260], [13, 3, 90], [-16, 3, 70]].flatMap(([m, s, n]) => many(n!, () => m! + s! * g.normal())), n = lat.length;
  const lon = many(n, () => g.between(0, 360)), homes = many(60, () => g.between(0, 360)), sure = many(n, () => g.one()), home = many(n, () => g.below(60)), off = many(n, () => 1.6 * g.normal()), log = many(n, () => 8.6 + .7 * g.normal());
  return lat.map((la, i) => ({ lon: sure[i]! < .8 ? homes[home[i]!]! + off[i]! : lon[i]!, lat: la, joules: log[i]! }));
}
export const CELL = 4, CELLS = [360 / CELL, 180 / CELL] as const, FLASH = 5, FLASHES = 840;
export function flashList(): Float32Array<ArrayBuffer> {
  const [nx, ny] = CELLS, all = flashes().map(f => { const x = ((f.lon / 360) % 1 + 1) % 1, y = Math.min(Math.max((f.lat + 90) / 360, 0), .5 - 1e-9); return { x, y, e: f.joules, cell: Math.floor(y * 360 / CELL) * nx + Math.floor(x * nx) }; }).sort((a, b) => a.cell - b.cell);
  const out = new Float32Array(2 * nx * ny + FLASH * all.length);
  all.forEach((f, i) => { if (!out[2 * f.cell + 1]) out[2 * f.cell] = i; out[2 * f.cell + 1]!++; const X = f.x * 2048, Y = f.y * 2048; out.set([Math.floor(X), X % 1, Math.floor(Y), Y % 1, f.e], 2 * nx * ny + FLASH * i); });
  return out;
}
