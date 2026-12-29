/**
 * A region as it had grown by its last year, told and not grown again: a thousand years take minutes, and one centimetre of ground more or less makes other streets. Kept are the ways, the
 * fields, the lots and all that was built, with their years; the land under them is solved anew from its heights (land.ts), but for its streams, which the fields follow.
 */
import { Coast } from '../old/settlements/coast.ts';
import { Fields, type Piece } from '../old/settlements/fields.ts';
import { type P2, Index, box } from '../old/settlements/geo.ts';
import { World } from '../old/settlements/history.ts';
import { Region, type Stream } from '../old/settlements/land.ts';
import { people } from '../old/settlements/people.ts';
import type { Work } from '../old/settlements/plot.ts';
import type { Place } from '../old/settlements/places.ts';
import { type Lot, Towns } from '../old/settlements/towns.ts';
import { Net, type Way } from '../old/settlements/ways.ts';

export interface Grown {
  streams: Stream[]; ways: Way[]; works: Work[]; pieces: Piece[]; places: Place[]; /** By their numbers among the places; the first is the chief town. */ markets: number[];
  lots: Lot[]; streets: Towns['streets']; walls: Towns['walls']; greens: Towns['greens']; taken: [piece: number, year: number][]; fill: Towns['fill']; yards: Towns['yards'];
  coast: Pick<Coast, 'lane' | 'buoys' | 'berths' | 'lights' | 'arms' | 'quays' | 'shore'> | null;
}
type Loose = Record<string, unknown>;
const bare = <T extends object>(c: { prototype: T }, o: Loose): T => Object.assign(Object.create(c.prototype) as T, o);
/** Of a region that has grown, what is kept of it. */
export function toldOf(T: Towns): Grown {
  const { W } = T, C = T.coast as Coast | undefined;
  return { streams: W.R.streams, ways: W.net.ways, works: W.works, pieces: W.fields.pieces, places: W.places, markets: W.markets.map(m => W.places.indexOf(m)), /* the builders ask of the price of ground no more than how far it is from 1 to 13 */ lots: T.lots.map(l => ({ ...l, price: Math.min(l.price, 13) })), streets: T.streets, walls: T.walls, greens: T.greens, taken: [...T.taken], fill: T.fill, yards: T.yards,
    coast: C ? { lane: C.lane, buoys: C.buoys, berths: C.berths, lights: C.lights, arms: C.arms, quays: C.quays, shore: C.shore } : null };
}
/** The region again, for whoever draws a year of it; it cannot grow on. */
export function revived(land: string, who: string, k: Grown): Towns {
  const p = people(who), R = new Region(land, 0.12 + 0.75 * p.food.paddy), ways = new Index<{ w: Way; i: number }>(60), pieces = new Index<Piece>(250), lots = new Index<Lot>(60), streets = new Index<{ line: P2[]; i: number; width: number; year: number; k: number }>(80);
  R.streams = k.streams; R.near = new Index(120); for (const s of k.streams) for (let i = 1; i < s.pts.length; i++) R.near.add(box([s.pts[i - 1]!, s.pts[i]!], Math.max(60, 4 * s.w[i]!)), { s, i });
  for (const w of k.ways) for (let i = 1; i < w.pts.length; i++) ways.add(box([w.pts[i - 1]!, w.pts[i]!], w.width / 2 + (w.kind === 'rail' || w.kind === 'canal' || w.kind === 'motorway' ? 34 : 12)), { w, i });
  for (const q of k.pieces) pieces.add(box(q.ring), q); for (const l of k.lots) lots.add(box(l.ring), l);
  k.streets.forEach(({ line, width, year }, n) => { for (let i = 1; i < line.length; i++) streets.add(box([line[i - 1]!, line[i]!], width / 2 + 2), { line, i, width, year, k: n }); });
  const net = bare(Net, { R, ways: k.ways, works: [], ix: ways }), fields = bare(Fields, { R, seed: R.set.seed, dry: R.set.climate.rain < 0.4, steps: p.food.paddy > 0.25, food: p.food, pieces: k.pieces, ix: pieces }), markets = k.markets.map(i => k.places[i]!);
  const W = bare(World, { R, net, p, places: k.places, fields, markets, chief: markets[0], works: k.works, light: [], lane: [], log: [] }), T = bare(Towns, { W, lots: k.lots, ix: lots, streets: k.streets, sx: streets, walls: k.walls, greens: k.greens, taken: new Map(k.taken), fill: k.fill, yards: k.yards });
  if (k.coast) (T as unknown as { coast: Coast }).coast = bare(Coast, { W, R, T, ...k.coast }); return T;
}
