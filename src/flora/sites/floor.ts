/** Small plants of a site, by living-ground/place.ts `floor`: each sort on a jittered lattice of its own, thinner and wider with the distance from the eye. */
import { hash4 } from '../../photometric/body/land/noise';
import { TAU, type V3, noise, smooth, unit } from '../kit';
import { WANTS } from '../herbs/wants';
import { type Site, bell } from './site';

/** From how far to how far a band is seen, m, and how many times thinner it is than the first. The old maker's last one, from 60 m to 80 m, is left out: it alone would hold a third of all plants. */
export const BANDS = [{ from: 0, to: 9, thin: 1 }, { from: 9, to: 26, thin: 2 }, { from: 26, to: 60, thin: 4 }] as const;
export interface Company { herbs: readonly string[]; /** Kinds that do better or worse here than their wants say: factors. */ much?: Readonly<Record<string, number>>; more?: number; /** No plants this close to the first look, m. */ clear?: number }
/** `up`: the way it grows; `turn`: about that, radians; `own`: 0 to 1. */
export interface Sprout { x: number; y: number; z: number; up: V3; turn: number; size: number; form: number; own: number }

/** Plants of the sort numbered `q` in one band whose foot is in the box. `light`: share of the sky left open by the trees. */
export function* floor(site: Site, o: Company, light: (x: number, y: number) => number, eye: readonly [number, number], q: number, band: number, x0: number, y0: number, x1: number, y1: number, amount = 1): Iterable<Sprout> {
  const name = o.herbs[q]!, W = WANTS[name]!, few = W.n < 1.2, f = BANDS[band]!.thin, size = few ? 1 : Math.min(2.4, f ** 0.55), much = (o.more ?? 1) * (o.much?.[name] ?? 1), n = W.n * much / (few ? 1 : size * size), d = 1 / Math.sqrt(n * 1.6), seed = site.seed;
  for (let j = Math.floor(y0 / d) - 1; j <= Math.ceil(y1 / d) + 1; j++) for (let i = Math.floor(x0 / d) - 1; i <= Math.ceil(x1 / d) + 1; i++) {
    const h = hash4(i, j, 300 + q * 7 + f, seed), x = (i + 1.2 * ((h & 1023) / 1023 - 0.5)) * d, y = (j + 1.2 * (((h >>> 10) & 1023) / 1023 - 0.5)) * d;
    if (x < x0 || x >= x1 || y < y0 || y >= y1 || Math.hypot(x - eye[0], y - eye[1]) < (o.clear ?? 0) * (W.n > 20 ? 0.6 : 1)) continue;
    const u = hash4(j, i, 301 + q * 7 + f, seed), p = site.at(x, y);
    if (site.water !== undefined && (p.z < site.water - 0.02 && W.wet[0] < 0.97 || p.z < site.water - (name === 'water-lily' ? 1.3 : 0.7))) continue;
    if (name === 'water-lily') { if (site.water === undefined || p.z > site.water - 0.12) continue; p.z = site.water; p.gx = p.gy = 0; }
    const sl = Math.hypot(p.gx, p.gy), k = bell((p.wet - W.wet[0]) / W.wet[1]) * bell((light(x, y) - W.light[0]) / W.light[1]) * bell((p.T - W.T[0]) / W.T[1]) * smooth(0, 0.22, p.soil) * smooth(1.6, 0.8, sl);
    const pt = smooth(-0.25, 0.4, noise(x / W.patch + q * 7.7, y / W.patch, q * 1.3, seed + 5) + 0.5 * noise(x / W.patch * 3.1, y / W.patch * 3.1 + q, q, seed + 6));
    if ((u & 65535) / 65535 > 0.625 * 1.6 * k * (0.12 + 0.88 * pt) * amount) continue;
    const nz = 1 / Math.sqrt(1 + sl * sl);
    yield { x, y, z: p.z - 0.004, up: unit([-p.gx * nz * 0.5, -p.gy * nz * 0.5, 1]), turn: (u >>> 8 & 4095) / 4095 * TAU, size: size * (W.s ?? 1) * (0.7 + 0.6 * ((u >>> 16) & 255) / 255) * (0.6 + 0.4 * smooth(0.05, 0.5, k)), form: h >>> 21 & 3, own: ((h >>> 23) & 255) / 255 };
  }
}
