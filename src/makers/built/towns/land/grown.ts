import { Coast } from '../settlements/land/coast.ts';
import { Fields, type Piece } from '../settlements/land/fields.ts';
import { type Point2, Index, box } from '../settlements/land/geo.ts';
import { World } from '../settlements/growth/history.ts';
import { Region, type Stream } from '../settlements/land/index.ts';
import { people } from '../settlements/growth/people.ts';
import type { Work } from '../../../life/alien/town-plans/plot.ts';
import type { Place } from '../settlements/places.ts';
import { type Lot, Towns } from '../settlements/towns.ts';
import { Net, type Way } from '../settlements/land/ways.ts';

export interface Grown {
  streams: Stream[]; ways: Way[]; works: Work[]; pieces: Piece[]; places: Place[]; markets: number[];
  lots: Lot[]; streets: Towns['streets']; walls: Towns['walls']; greens: Towns['greens'];
  taken: [piece: number, year: number][]; fill: Towns['fill']; yards: Towns['yards'];
  coast: Pick<Coast, 'lane' | 'buoys' | 'berths' | 'lights' | 'arms' | 'quays' | 'shore'> | null;
}
type Loose = Record<string, unknown>;
const bare = <T extends object>(c: { prototype: T }, o: Loose): T => Object.assign(Object.create(c.prototype) as T, o);
export function toldOf(T: Towns): Grown {
  const { W } = T, C = T.coast as Coast | undefined;
  return {
    streams: W.R.streams, ways: W.net.ways, works: W.works, pieces: W.fields.pieces, places: W.places,
    markets: W.markets.map(m => W.places.indexOf(m)),
    lots: T.lots.map(l => ({ ...l, price: Math.min(l.price, 13) })),
    streets: T.streets, walls: T.walls, greens: T.greens, taken: [...T.taken], fill: T.fill, yards: T.yards,
    coast: C ? {
      lane: C.lane, buoys: C.buoys, berths: C.berths, lights: C.lights,
      arms: C.arms, quays: C.quays, shore: C.shore,
    } : null,
  };
}
export function revived(land: string, who: string, k: Grown): Towns {
  const p = people(who), R = new Region(land, 0.12 + 0.75 * p.food.paddy);
  const ways = new Index<{ w: Way; i: number }>(60), pieces = new Index<Piece>(250), lots = new Index<Lot>(60);
  const streets = new Index<{ line: Point2[]; i: number; width: number; year: number; k: number }>(80);
  R.streams = k.streams; R.near = new Index(120);
  for (const s of k.streams) {
    for (let i = 1; i < s.pts.length; i++) R.near.add(box([s.pts[i - 1]!, s.pts[i]!], Math.max(60, 4 * s.w[i]!)), { s, i });
  }
  for (const w of k.ways) {
    const pad = w.width / 2 + (w.kind === 'rail' || w.kind === 'canal' || w.kind === 'motorway' ? 34 : 12);
    for (let i = 1; i < w.pts.length; i++) ways.add(box([w.pts[i - 1]!, w.pts[i]!], pad), { w, i });
  }
  for (const q of k.pieces) pieces.add(box(q.ring), q);
  for (const l of k.lots) lots.add(box(l.ring), l);
  k.streets.forEach(({ line, width, year }, n) => {
    for (let i = 1; i < line.length; i++) streets.add(box([line[i - 1]!, line[i]!], width / 2 + 2), { line, i, width, year, k: n });
  });
  const net = bare(Net, { R, ways: k.ways, works: [], ix: ways });
  const fields = bare(Fields, {
    R, seed: R.set.seed, dry: R.set.climate.rain < 0.4, steps: p.food.paddy > 0.25,
    food: p.food, pieces: k.pieces, ix: pieces,
  });
  const markets = k.markets.map(i => k.places[i]!);
  const W = bare(World, { R, net, p, places: k.places, fields, markets, chief: markets[0], works: k.works, light: [], lane: [], log: [] });
  const T = bare(Towns, {
    W, lots: k.lots, ix: lots, streets: k.streets, sx: streets,
    walls: k.walls, greens: k.greens, taken: new Map(k.taken), fill: k.fill, yards: k.yards,
  });
  if (k.coast) T.coast = bare(Coast, { W, R, T, ...k.coast });
  return T;
}
