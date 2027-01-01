import { RowRoom } from '../../../../../../../src/engine/render/debug-picture/rows/places';
import { expect, it } from 'vitest';
import { cross, dot, len, scale, sub, unit } from '../../../../../../../src/core/math/vec';
import { CELLS, STORE, axisOf, direction, faceOf, nodeAt, onFace, texelM } from '../../../../../../../src/core/math/geometry/cube';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import { BOUNDS_WORDS, pageRelief } from '../../../../../../../src/engine/render/ground/relief';
import { COVERED_AT } from '../../../../../../../src/engine/render/matter/surface/soil';
import { SIDE } from '../../../../../../../src/kinds/land/planet/land/ground/under';
import type { PageJob } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { FlatGround } from '../../../../../../../src/session/things/ground';
import { sight } from './sight';

const R = 1e6;
const places: [string, Vec3][] = [['inside a face', unit([.3, .2, 1])], ['at an edge between faces', unit([1.0002, .2, 1])], ['at a corner of three faces', unit([1.0001, .9999, 1])]];

function heightM(d: Vec3, level: number, stage: number) {
  let h = 0;
  for (let k = 2; k <= level; k++) {
    const wide = 2 ** (2 - k) * 4e5;
    h += .03 * wide * Math.sin((d[0] * 7 + d[1] * 3) * R / wide + k) * Math.cos((d[2] * 5 - d[1] * 4) * R / wide + 2 * k);
  }
  return h * (stage ? 1 : .6);
}

function pageOf({ face, level, i, j }: PageJob, texels: boolean, stage: number) {
  const at = (x: number, y: number) => heightM(direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)), level, stage);
  const nodes = Float64Array.from({ length: (SIDE + 1) ** 2 }, (_, n) => at(n % (SIDE + 1) * CELLS / SIDE, Math.floor(n / (SIDE + 1)) * CELLS / SIDE));
  const lowM = Math.min(...nodes), highM = Math.max(...nodes), middleM = (lowM + highM) / 2, height = new Float32Array(2 * STORE * STORE);
  if (texels) for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) height[2 * (y * STORE + x)] = at(x - 1, y - 1) - middleM;
  return { heightM: nodes, lowM, highM, names: ['dust'], shares: new Float32Array(nodes.length).fill(1), waters: new Float32Array(nodes.length),
    ...!stage && { stage: 'coarse' as const }, ...texels && { relief: pageRelief({ height }, SIDE, texelM(R, level)) } };
}

it.each(places.flatMap(([where, base]) => [[where, base, Infinity], [where + ', with room for 24 pages a frame', base, 24 * 62_656]] as [string, Vec3, number][]))('joins the ground of all pages with no step and no gap at every moment of loading, %s', (_, base, bytes) => {
  const east = unit(cross([0, 1, 0], base)), back = unit(sub(scale(base, .3), east)), right = unit(cross(base, back)), down = scale(cross(back, right), -1);
  const view = (upM: number) => ({ eye: scale(base, (R + heightM(base, 12, 1) + upM) / 1000), axes: [right, down, back] as [Vec3, Vec3, Vec3], focalPx: 130, widthPx: 150, heightPx: 90 });
  let seed = 7, stage = 0;
  const waiting: (() => void)[] = [];
  const chance = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  const ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => { const at = stage; waiting.push(() => { done(pageOf(job, !!job.relief, at) as never, 0); }); } });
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
    const drawn = new Map(patches.map(patch => {
      const page = ground.page(patch)!, relief = page.relief!, corner = len(page.pointsM[0]!) - R - relief[BOUNDS_WORDS + STORE + 1]!;
      page.pointsM.forEach((p, n) => { facets = Math.max(facets, Math.abs(len(p) - R - corner - relief[BOUNDS_WORDS + (Math.floor(n / (SIDE + 1)) * CELLS / SIDE + 1) * STORE + n % (SIDE + 1) * CELLS / SIDE + 1]!) / texelM(R, patch.name.level)); });
      const { face, level, i, j } = patch.name;
      levels.add(level);
      return [[face, level, i, j].join('/'), { corner, heights: relief.subarray(BOUNDS_WORDS), gone: patch.edges >> COVERED_AT & 15 }] as const;
    }));
    if (ground.passing) fading++;
    const on = (d: Vec3) => {
      const { face, u, v } = faceOf(d);
      for (let level = 0; level < 20; level++) {
        const wide = 2 ** level, x = (u + 1) / 2 * wide, y = (v + 1) / 2 * wide, i = Math.min(wide - 1, Math.max(0, Math.floor(x))), j = Math.min(wide - 1, Math.max(0, Math.floor(y)));
        const page = drawn.get([face, level, i, j].join('/')), s = Math.min(1, Math.max(0, x - i)), t = Math.min(1, Math.max(0, y - j));
        if (!page || page.gone >> Number(s >= .5) + 2 * Number(t >= .5) & 1) continue;
        const a = Math.min(CELLS - 1, Math.floor(s * CELLS)), b = Math.min(CELLS - 1, Math.floor(t * CELLS)), p = s * CELLS - a, q = t * CELLS - b, o = (b + 1) * STORE + a + 1, h = page.heights;
        return { h: page.corner + (1 - q) * ((1 - p) * h[o]! + p * h[o + 1]!) + q * ((1 - p) * h[o + STORE]! + p * h[o + STORE + 1]!), level };
      }
      return undefined;
    };
    for (const [n, { name: { face, level, i, j }, edges }] of patches.entries()) {
      if ((edges >> COVERED_AT & 15) === 15 || (n + frame) % 4) continue;
      const wide = 2 ** level;
      for (let k = 0; k < 6; k++) for (const [x, y, dx, dy] of [[0, (k + .37) / 6, -1, 0], [1, (k + .37) / 6, 1, 0], [(k + .37) / 6, 0, 0, -1], [(k + .37) / 6, 1, 0, 1]] as const) {
        const near = (sign: number) => { const d = onFace(face, 2 * (i + x) / wide - 1 + sign * 1e-10 * dx, 2 * (j + y) / wide - 1 + sign * 1e-10 * dy); return on(d.map(c => c / Math.abs(d[axisOf(face)]!)) as Vec3); };
        const mine = near(-1), other = near(1);
        if (!mine || !other) { gaps++; continue; }
        looked++;
        const step = Math.abs(mine.h - other.h) / texelM(R, Math.min(mine.level, other.level));
        if (step > worst) { worst = step; where = [frame, face, mine.level, other.level, dot(seen.eye, base)].join(' '); }
      }
    }
  }
  let still = 0, turns = 0;
  for (; turns < 160 && still < 4; turns++) { still = waiting.length || ground.passing ? 0 : still + 1; for (const answer of waiting.splice(0)) answer(); ground.askRoots(1); ground.select(view(600), false, 10 + turns); ground.end(); }
  const seen = view(600), stands = new Map(ground.select(seen, false, 10 + turns).filter(({ slot }) => slot >= 0).map(patch => [[patch.name.face, patch.name.level, patch.name.i, patch.name.j].join('/'), { patch, heights: ground.page(patch)!.relief!.subarray(BOUNDS_WORDS) }]));
  // the land lies up to nine kilometres above and under the ball, so a place is looked for at its own height
  const see = sight(seen, R, [...stands.values()].map(({ patch }) => ground.page(patch)!.pointsM)), inSight = (way: Vec3, level: number) => see(way, heightM(way, level, 1));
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
    off = Math.max(off, Math.abs(corner + met[0]!.heights[(CELLS + 1) * STORE + CELLS + 1]! - heightM(way, level, 1)) / texelM(R, level));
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
