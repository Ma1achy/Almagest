/** Maps of balls without ground: a star, from its record and the clock (star.ts), and a ball of gas, from the weather map it is drawn with (giants/). */
import { interp } from '../../../core/math/table';
import { FLOWS, KINDS } from '../giants/kinds';
import { dot } from '../../../makers/land/noise';
import type { V3 } from '../../../core/light/sunlight';
import { spotLight, spotsSeen, spotted } from '../../star/index';
import { sunny } from './derived';
import { addMaps, type Known, type Spot, type WorldMap } from './record';
import { round } from './worlds';

const DEG = Math.PI / 180, asin = (x: number) => Math.asin(Math.max(-1, Math.min(1, x)));

/** Warmth where spots are and where not, and the spots by their size. Granules and flares are smaller and shorter than a map shows. */
export function starMaps({ star }: Known): WorldMap[] {
  if (!star) return [];
  const { look, kelvin, time } = star; if (!(spotted(kelvin, look.day) > 0)) return [];
  const { spots } = spotsSeen(look, kelvin, time); if (!spots.length) return [];
  // As its light has them: the umbra is about a fifth of a spot's face.
  const [umbra, penumbra] = spotLight(kelvin).map(x => kelvin * x ** .25) as [number, number], inner = Math.sqrt(.22);
  const read = (d: V3) => { let t = kelvin; for (const s of spots) { const c = dot(s.at, d); if (c > Math.cos(s.radius)) t = Math.min(t, c > Math.cos(s.radius * inner) ? umbra : penumbra); } return t; };
  const seen: Spot[] = spots.filter(s => s.radius > .02).map(s => ({ at: s.at, wide: s.radius, kind: 0 }));
  return [{ id: 'star-warmth', name: 'Temperature', group: 'Body', unit: 'K', read, scale: { of: 'amount', low: 50 * Math.floor(umbra / 50), high: 50 * Math.ceil((kelvin + 1) / 50) }, ...seen.length ? { spots: { names: ['Spot'], all: () => seen } } : {} }];
}

/** Winds by latitude, and the cloud and the stain in it that its picture is made of. */
export function gasMaps({ gas, planet }: Known): WorldMap[] {
  if (!gas || !planet) return [];
  const K = KINDS[gas.kind], jets = FLOWS[gas.kind]().jets, lats = jets.map(j => j[0]), winds = jets.map(j => j[1]), { size: [w, h], layers } = gas.map.levels[0]!, shift = planet.like ? 0 : planet.seed * .61803398875 % 1;
  // The shader's own way to a texel (kinds/planet/living/giants/model.wgsl, giant_map): its axes are the ground's with the second turned about.
  const texel = (d: V3, c: number) => {
    const x = ((Math.atan2(-d[1], d[0]) / (2 * Math.PI) + shift) % 1 + 1) % 1 * w - .5, y = (asin(d[2]) / Math.PI + .5) * h - .5, i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j;
    const at = (a: number, b: number) => layers[0]![4 * (Math.min(h - 1, Math.max(0, b)) * w + (a % w + w) % w) + c]! / 255; return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q;
  };
  const east = (d: V3) => interp(asin(d[2]) / DEG, lats, winds), most = round(Math.max(...winds.map(Math.abs)));
  const out: WorldMap[] = [{ id: 'bands', name: 'Wind to the east', group: 'Air', unit: 'm/s', read: east, way: d => [east(d), 0], fastest: most, scale: { of: 'signed', most } },
    { id: 'gas-cloud', name: 'Cloud', group: 'Air', unit: '% of its thickest', read: d => 100 * texel(d, 0), scale: { of: 'amount', low: 0, high: 100, ramp: 'grey' } }];
  if (!K.far) out.push({ id: 'stain', name: 'Stain in the cloud', group: 'Air', unit: '% of its deepest', read: d => 100 * texel(d, 1), scale: { of: 'amount', low: 0, high: 100, ramp: 'embers' } });
  return out;
}
addMaps(starMaps); addMaps(gasMaps); addMaps(sunny);
