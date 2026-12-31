import { expect, it } from 'vitest';
import { cross, scale, sub, unit } from '../../../../../../../src/core/math/vec';
import { CELLS, STORE, direction, nodeAt, onFace, axisOf, texelM } from '../../../../../../../src/core/math/geometry/cube';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import { FIELD_SIDE, coverOf, fieldsOf, heightsOf, packCoverShares, packFields, pageRelief, toneOf, toneOver } from '../../../../../../../src/engine/render/ground/relief';
import { SIDE } from '../../../../../../../src/kinds/land/planet/land/ground/under';
import type { PageJob } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { COVERED_AT } from '../../../../../../../src/engine/render/matter/surface/soil';
import { FlatGround } from '../../../../../../../src/session/things/ground';
import { sight } from './sight';

const R = 1e6;
const wave = (d: Vec3, level: number, turn: number) => { let sum = 0; for (let k = 2; k <= level; k++) { const wide = 2 ** (2 - k) * 4e5; sum += .03 * Math.sin((d[0] * (7 + turn) + d[1] * 3) * R / wide + k) * Math.cos((d[2] * 5 - d[1] * (4 - turn)) * R / wide + 2 * k); } return sum; };
const heightM = (d: Vec3, level: number) => { let sum = 0; for (let k = 2; k <= level; k++) { const wide = 2 ** (2 - k) * 4e5; sum += .03 * wide * Math.sin((d[0] * 7 + d[1] * 3) * R / wide + k) * Math.cos((d[2] * 5 - d[1] * 4) * R / wide + 2 * k); } return sum; };
const share = (d: Vec3, level: number, turn: number) => Math.min(1, Math.max(0, .5 + 4 * wave(d, level, turn)));
/** A page whose every quantity is told by the place alone; one of eleven never gets texels, and every third level tells no tone, as wide ground does that is read from its form. */
function pageOf({ face, level, i, j, relief: texels }: PageJob) {
  const way = (x: number, y: number) => direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)), at = (x: number, y: number) => heightM(way(x, y), level);
  const nodes = Float64Array.from({ length: (SIDE + 1) ** 2 }, (_, n) => at(n % (SIDE + 1) * CELLS / SIDE, Math.floor(n / (SIDE + 1)) * CELLS / SIDE));
  const lowM = Math.min(...nodes), highM = Math.max(...nodes), middleM = (lowM + highM) / 2, height = new Float32Array(2 * STORE * STORE);
  const page = { heightM: nodes, lowM, highM, names: ['dust', 'granite'], shares: Float64Array.from({ length: 2 * nodes.length }, (_, n) => { const k = n >> 1, s = share(way(k % (SIDE + 1) * CELLS / SIDE, Math.floor(k / (SIDE + 1)) * CELLS / SIDE), level, 1); return n % 2 ? 1 - s : s; }), waters: new Float32Array(nodes.length) };
  if (!texels || (i + 3 * j) % 11 === 0) return page;
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) height[2 * (y * STORE + x)] = at(x - 1, y - 1) - middleM;
  const relief = pageRelief({ height }, SIDE, texelM(R, level)), cover = coverOf(relief), tone = toneOf(relief), told = level % 3 > 0;
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    const d = way(x - 1, y - 1), s = share(d, level, 1);
    cover[y * STORE + x] = packCoverShares([s, 1 - s]);
    if (told) tone[y * STORE + x] = toneOver(1 + .1 * (share(d, level, 2) - .5));
  }
  for (let y = 0; y < FIELD_SIDE; y++) for (let x = 0; x < FIELD_SIDE; x++) { const d = way(2 * x, 2 * y); packFields(relief, x, y, { slopeVariance: .1 * share(d, level, 1) ** 2, wet: share(d, level, 2), pebbles: .3 * share(d, level, 3), water: 0 }); }
  return { ...page, relief };
}

interface Told { readonly name: string; readonly gone: number; readonly level: number; readonly heightM: (x: number, y: number) => number; readonly of: Record<string, (x: number, y: number) => number> }
const between = (get: (x: number, y: number) => number, x: number, y: number, last: number) => {
  const a = Math.min(last, Math.floor(x)), b = Math.min(last, Math.floor(y)), p = x - a, q = y - b, part = (w: number, u: number, v: number) => w ? w * get(u, v) : 0;
  return part((1 - p) * (1 - q), a, b) + part(p * (1 - q), a + 1, b) + part((1 - p) * q, a, b + 1) + part(p * q, a + 1, b + 1);
};
/** What the chip reads of a page at a place on it, each quantity from the texels and between them as cover.wgsl and page.wgsl do. */
function toldBy(name: string, level: number, gone: number, relief: Float32Array, middleM: number): Told {
  const h = heightsOf(relief), cover = coverOf(relief), tone = toneOf(relief), fields = fieldsOf(relief), texel = texelM(R, level), at = (x: number, y: number) => (y + 1) * STORE + x + 1;
  const height = (x: number, y: number) => between((a, b) => middleM + h[at(a, b)]!, x, y, CELLS) / texel, tones = tone.some(code => code > 0);
  const field = (shift: number) => (x: number, y: number) => between((a, b) => (fields[b * FIELD_SIDE + a]! >>> shift & 255) / 255, x / 2, y / 2, FIELD_SIDE - 2);
  return { name, gone, level, heightM: (x, y) => middleM + h[at(x, y)]!, of: {
    'slope across': (x, y) => height(x + .5, y) - height(x - .5, y), 'slope down': (x, y) => height(x, y + .5) - height(x, y - .5),
    'share of a soil': (x, y) => between((a, b) => (cover[at(a, b)]! & 15) / 15, x, y, CELLS),
    tone: (x, y) => tones ? between((a, b) => tone[at(a, b)]!, x, y, CELLS) / 255 : toneOver(1) / 255,
    'fine slope': field(0), wetness: field(8), pebbles: field(16),
  } };
}
const LIMITS: Record<string, { same: number; wider: number }> = {
  'slope across': { same: .002, wider: .06 }, 'slope down': { same: .002, wider: .06 }, tone: { same: .002, wider: .003 },
  // the shares of a texel are told in fifteen parts, so what lies between two is off by half a part at the most
  'share of a soil': { same: .002, wider: .034 }, 'fine slope': { same: .002, wider: .004 }, wetness: { same: .002, wider: .004 }, pebbles: { same: .002, wider: .004 },
};

it('tells one value of every quantity on the line where two pages meet, as wide or one wider than the other', () => {
  const base = unit([.3, .2, 1] as Vec3), east = unit(cross([0, 1, 0], base)), back = unit(sub(scale(base, .3), east)), right = unit(cross(base, back)), down = scale(cross(back, right), -1);
  const view = { eye: scale(base, (R + heightM(base, 12) + 3000) / 1000), axes: [right, down, back] as [Vec3, Vec3, Vec3], focalPx: 260, widthPx: 300, heightPx: 180 };
  const waiting: (() => void)[] = [], ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => { waiting.push(() => { done(pageOf(job) as never, 0); }); } });
  ground.terms.solving = 'solved';
  let still = 0;
  for (let k = 0; k < 160 && still < 4; k++) { still = waiting.length || ground.passing ? 0 : still + 1; for (const answer of waiting.splice(0)) answer(); ground.askRoots(1); ground.select(view, false, 10 * k); ground.end(); }
  const standing: (readonly Vec3[])[] = [];
  const pages = new Map(ground.select(view, false, 2000).filter(({ slot }) => slot >= 0).map(patch => {
    const page = ground.page(patch)!, { face, level, i, j } = patch.name, name = [face, level, i, j].join('/'), relief = page.relief!;
    standing.push(page.pointsM);
    return [name, toldBy(name, level, patch.edges >> COVERED_AT & 15, relief, Math.hypot(...page.pointsM[0]!) - R - heightsOf(relief)[STORE + 1]!)] as const;
  }));
  const most: Record<string, { same: number; wider: number; inside: number; at: { same: string; wider: string } }> = {};
  const hidden = (gone: number, s: number, t: number) => gone >> Number(s >= CELLS / 2) + 2 * Number(t >= CELLS / 2) & 1;
  const see = sight(view, R, standing), shows = (way: Vec3, level: number) => see(way, heightM(way, level));
  let lines = 0, untold = 0, strayed = 0, whole = 0;
  for (const one of pages.values()) {
    const [face, level, i, j] = one.name.split('/').map(Number) as [number, number, number, number];
    if (one.of.tone!(0, 0) === toneOver(1) / 255) untold++;
    // the land itself, within the part of a page that shares nothing; one without texels tells its corners alone
    if ((i + 3 * j) % 11) for (let y = CELLS / 4; y <= 3 * CELLS / 4; y += 4) for (let x = CELLS / 4; x <= 3 * CELLS / 4; x += 4) {
      const way = direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y));
      if (hidden(one.gone, x, y) || !shows(way, level)) continue;
      whole++;
      strayed = Math.max(strayed, Math.abs(one.heightM(x, y) - heightM(way, level)) / texelM(R, level));
    }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      let wide = 1, two = pages.get([face, level, i + di, j + dj].join('/'));
      if (two && di + dj < 0) continue;
      for (let l = level - 1; !two && l >= 0; l--) { wide *= 2; two = pages.get([face, l, Math.floor((i + di) / wide), Math.floor((j + dj) / wide)].join('/')); }
      if (!two) continue;
      for (let k = 0; k < 9; k++) {
        const along = 7 * k + 3.5, x = di > 0 ? CELLS : di < 0 ? 0 : along, y = dj > 0 ? CELLS : dj < 0 ? 0 : along, [, l, a, b] = two.name.split('/').map(Number) as [number, number, number, number], u = (i * CELLS + x) / wide - a * CELLS, v = (j * CELLS + y) / wide - b * CELLS;
        const d = onFace(face, 2 * (i + x / CELLS) / 2 ** level - 1, 2 * (j + y / CELLS) / 2 ** level - 1), way = unit(d.map(c => c / Math.abs(d[axisOf(face)]!)) as Vec3);
        if (level < 5 || hidden(one.gone, x, y) || hidden(two.gone, u, v) || !shows(way, level)) continue;
        lines++;
        for (const [quantity, of] of Object.entries(one.of)) {
          const seen = most[quantity] ??= { same: 0, wider: 0, inside: 0, at: { same: '', wider: '' } }, kind = l === level ? 'same' : 'wider', jump = Math.abs(of(x, y) - two.of[quantity]!(u, v)), s = Math.min(60, Math.max(3, x)), t = Math.min(60, Math.max(3, y));
          seen.inside = Math.max(seen.inside, Math.abs(of(s, t) - of(s + 1, t)), Math.abs(of(s, t) - of(s, t + 1)));
          if (jump > seen[kind]) { seen[kind] = jump; seen.at[kind] = one.name + ' beside ' + two.name + ' at ' + x + ', ' + y; }
        }
      }
    }
  }
  expect(ground.passing).toBe(false);
  console.log({ pages: pages.size, lines, untold, whole, strayed }, Object.fromEntries(Object.entries(most).map(([name, { same, wider, inside }]) => [name, [same, wider, inside].map(n => +n.toFixed(4)).join(' ')])));
  expect(lines).toBeGreaterThan(200);
  expect(whole).toBeGreaterThan(1000);
  expect(strayed, 'a page beside the land itself, in texels').toBeLessThan(.01);
  expect(untold, 'pages that tell no tone at a corner').toBeGreaterThan(5);
  for (const [quantity, limit] of Object.entries(LIMITS)) for (const kind of ['same', 'wider'] as const) expect(most[quantity]![kind], quantity + ', ' + most[quantity]!.at[kind]).toBeLessThan(limit[kind]);
}, 240_000);
