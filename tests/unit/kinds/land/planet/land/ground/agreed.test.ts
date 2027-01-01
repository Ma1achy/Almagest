import { RowRoom } from '../../../../../../../src/engine/render/debug-picture/rows/places';
import { expect, it } from 'vitest';
import { cross, dot, len, scale, sub, unit } from '../../../../../../../src/core/math/vec';
import { CELLS, STORE, axisOf, direction, nodeAt, onFace, texelM } from '../../../../../../../src/core/math/geometry/cube';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import { BOUNDS_WORDS } from '../../../../../../../src/engine/render/ground/relief';
import { FlatGround } from '../../../../../../../src/session/things/ground';
import { heightM, pageOf, seamsOf } from './seams';
import { sight } from './sight';

const R = 1e6;
const places: [string, Vec3][] = [['inside a face', unit([.3, .2, 1])], ['at an edge between faces', unit([1.0002, .2, 1])], ['at a corner of three faces', unit([1.0001, .9999, 1])]];

it.each(places.flatMap(([where, base]) => [[where, base, Infinity], [where + ', with room for 24 pages a frame', base, 24 * 62_656]] as [string, Vec3, number][]))('joins the ground of all pages with no step and no gap at every moment of loading, %s', (_, base, bytes) => {
  const east = unit(cross([0, 1, 0], base)), back = unit(sub(scale(base, .3), east)), right = unit(cross(base, back)), down = scale(cross(back, right), -1);
  const view = (upM: number) => ({ eye: scale(base, (R + heightM(R, base, 12, 1) + upM) / 1000), axes: [right, down, back] as [Vec3, Vec3, Vec3], focalPx: 130, widthPx: 150, heightPx: 90 });
  let seed = 7, stage = 0;
  const waiting: (() => void)[] = [];
  const chance = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  const ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => { const at = stage; waiting.push(() => { done(pageOf(R, job, !!job.relief, at) as never, 0); }); } });
  let looked = 0, worst = 0, where = '', facets = 0, fading = 0, gaps = 0;
  const levels = new Set<number>();
  for (let frame = 0; frame < 150; frame++) {
    if (frame === 70) { stage = 1; ground.terms.solving = 'solved'; }
    if (frame < 8) for (const answer of waiting.splice(0)) answer();
    else for (let n = 0; n < 9 && waiting.length; n++) waiting.splice(Math.floor(chance() * waiting.length), 1)[0]!();
    const seen = view(frame < 50 ? 4e4 : frame < 100 ? 3000 : 600);
    ground.askRoots(1);
    const patches = ground.select(seen, false, frame / 60, new RowRoom(bytes)).filter(({ slot }) => slot >= 0);
    ground.end();
    if (frame < 8 || frame % 5) continue;
    if (ground.passing) fading++;
    const seams = seamsOf(ground, patches, R, n => (n + frame) % 4 === 0);
    for (const level of seams.levels) levels.add(level);
    facets = Math.max(facets, seams.facets);
    gaps += seams.gaps;
    looked += seams.looked;
    if (seams.worst > worst) { worst = seams.worst; where = [frame, seams.where, dot(seen.eye, base)].join(' '); }
  }
  let still = 0, turns = 0;
  for (; turns < 160 && still < 4; turns++) { still = waiting.length || ground.passing ? 0 : still + 1; for (const answer of waiting.splice(0)) answer(); ground.askRoots(1); ground.select(view(600), false, 10 + turns); ground.end(); }
  const seen = view(600), stands = new Map(ground.select(seen, false, 10 + turns).filter(({ slot }) => slot >= 0).map(patch => [[patch.name.face, patch.name.level, patch.name.i, patch.name.j].join('/'), { patch, heights: ground.page(patch)!.relief!.subarray(BOUNDS_WORDS) }]));
  // the land lies up to nine kilometres above and under the ball, so a place is looked for at its own height
  const see = sight(seen, R, [...stands.values()].map(({ patch }) => ground.page(patch)!.pointsM)), inSight = (way: Vec3, level: number) => see(way, heightM(R, way, level, 1));
  let folds = 0, fold = 0;
  // the slope over a line, which each of its two pages works out from the texel on either side of it; pixels read it from the pages above too
  for (const { patch: { name: { face, level, i, j } }, heights } of stands.values()) for (const [right, across, down] of [[1, 1, STORE], [0, STORE, 1]] as const) {
    const two = stands.get([face, level, i + right, j + 1 - right].join('/'));
    // the widest pages lie beside some out of the picture, which have no texels to share
    if (!two || level < 5) continue;
    for (let n = 1; n < CELLS; n += 3) {
      const d = onFace(face, 2 * (i + (right ? 1 : n / CELLS)) / 2 ** level - 1, 2 * (j + (right ? n / CELLS : 1)) / 2 ** level - 1), way = unit(d.map(c => c / Math.abs(d[axisOf(face)]!)) as Vec3);
      if (!inSight(way, level)) continue;
      const slope = (page: Float32Array, at: number) => { const o = STORE + 1 + n * down + at * across; return (page[o + across]! - page[o - across]!) / 2 / texelM(R, level); };
      folds++;
      fold = Math.max(fold, Math.abs(slope(heights, CELLS) - slope(two.heights, 0)));
    }
  }
  // where four pages as wide meet they show their own ground, whatever the pages above them share at that place
  let meetings = 0, off = 0;
  for (const { patch: { name: { face, level, i, j } } } of stands.values()) {
    const wide = 2 ** level, way = direction(face, nodeAt(level, (i + 1) * CELLS), nodeAt(level, (j + 1) * CELLS));
    const met = [0, 1, 2, 3].map(q => stands.get([face, level, i + (q & 1), j + (q >> 1)].join('/')));
    if (level < 5 || i + 1 >= wide || j + 1 >= wide || met.some(page => !page) || !inSight(way, level)) continue;
    const page = ground.page(met[0]!.patch)!, corner = len(page.pointsM[0]!) - R - met[0]!.heights[STORE + 1]!;
    meetings++;
    off = Math.max(off, Math.abs(corner + met[0]!.heights[(CELLS + 1) * STORE + CELLS + 1]! - heightM(R, way, level, 1)) / texelM(R, level));
  }
  console.log({ turns, meetings, off, folds, fold, looked, worst, where, facets, fading, gaps, levels: levels.size });
  expect(gaps).toBe(0);
  expect(levels.size).toBeGreaterThan(bytes === Infinity ? 8 : 6);
  expect(fading, 'ground passes over while we look').toBeGreaterThan(3);
  expect(facets, 'the corners of a page stand on its heights, in texels').toBeLessThan(1e-3);
  expect(meetings).toBeGreaterThan(5);
  expect(off, 'the ground where four pages meet, against their own land, in texels').toBeLessThan(.01);
  expect(folds).toBeGreaterThan(300);
  expect(fold, 'the largest fold between two pages as wide once all stands, as a slope').toBeLessThan(.002);
  expect(worst, 'the largest step between two pages, in texels of the wider one').toBeLessThan(.02);
});
