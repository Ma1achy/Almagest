import { expect, it, vi } from 'vitest';
import { cross, len, sub, unit } from '../../../../src/core/math/vec';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { CELLS, STORE, axisOf, faceOf, onFace, texelM } from '../../../../src/core/math/geometry/cube';
import { RowRoom } from '../../../../src/engine/render/debug-picture/rows/places';
import { BOUNDS_WORDS, pageRelief } from '../../../../src/engine/render/ground/relief';
import { COVERED_AT } from '../../../../src/engine/render/matter/surface/soil';
import { AgreedGround } from '../../../../src/kinds/land/planet/land/ground/agreed';
import type { GroundView } from '../../../../src/kinds/land/planet/land/ground/ask';
import { SIDE } from '../../../../src/kinds/land/planet/land/ground/under';
import type { PageJob } from '../../../../src/kinds/land/planet/land/page/work';
import { sheet, world } from '../../../../src/makers/land/planet-sites/land/ground/relief';
import { FieldSource } from '../../../../src/search/field/site';
import shots from '../../../../src/session/flight/shots.json';
import { designNamed } from '../../../../src/session/worlds/design';
import { FlatGround } from '../../../../src/session/things/ground';

// source: OURS, a step between two pages that is no wider than this on the picture shows no seam
const MOST_PX = .25;
const sky = new FieldSource(1), galaxy = { level: 10, cell: [273, 448, 247] as Vec3, path: [0] };
// source: session/flight/shots.json, the table of generated bodies, and the recorded places of each kind of made ground
const BODIES = Object.entries(shots).filter(([id]) => id.startsWith('body-') && id.endsWith('-globe')).map(([id, { address }]) => [id.slice(5, -6), address!] as const);
const PLACES = ['moon-globe', 'mars-ground', 'ice-ground', 'lava-ground', 'young', 'orbit-rime', 'kind-w-europa-ridges', 'kind-w-mars-chaos'].map(id => [id, id] as const);
const STEPS_AT = [.003, .11, .25, .37, .5, .63, .81, .997];

function surfaceOf(address: string) {
  const [, star, body] = address.split('>');
  if (!star) { const design = designNamed(address)!, { land, radiusM } = design.scene.spheres.find(({ id }) => id === design.body)!; return { land: land!, radiusM }; }
  const host = sky.host({ galaxy, star: star.split('/').map(Number) as never, body: body!, ticks: '25994' });
  return { land: host.land()!, radiusM: host.body()!.radius };
}
function landOf(address: string) {
  const { land, radiusM } = surfaceOf(address), made = world(land as never, radiusM);
  // source: maker.ts drawnMaker, a made world has all its texels at once below its widest pages
  const page = ({ face, level, i, j, relief }: PageJob) => {
    const step = CELLS / SIDE, h = relief || land.made && level ? sheet(made, face, level, i * CELLS - 1, j * CELLS - 1, STORE, STORE).h : undefined;
    const heightM = Float64Array.from({ length: (SIDE + 1) ** 2 }, (_, n) => {
      const x = n % (SIDE + 1) * step, y = Math.floor(n / (SIDE + 1)) * step;
      return h ? h[(y + 1) * STORE + x + 1]! : sheet(made, face, level, i * CELLS + x, j * CELLS + y, 1, 1).h[0]!;
    });
    const lowM = Math.min(...heightM), highM = Math.max(...heightM), middleM = (lowM + highM) / 2, height = new Float32Array(2 * STORE * STORE);
    h?.forEach((m: number, n: number) => { height[2 * n] = m - middleM; });
    return { heightM, lowM, highM, names: ['dust'], shares: new Float32Array(heightM.length).fill(1), waters: new Float32Array(heightM.length), ...h && { relief: pageRelief({ height }, SIDE, texelM(radiusM, level)) } };
  };
  return { land, radiusM, page, heightM: (d: Vec3) => { const { face, u, v } = faceOf(d), wide = CELLS * 2 ** 12; return sheet(made, face, 12, Math.floor((u + 1) / 2 * wide), Math.floor((v + 1) / 2 * wide), 1, 1).h[0]!; } };
}

// source: page.wgsl enterPage, where a page has no relief its bare facets are the ground
function flatOf(pointsM: readonly Vec3[]) {
  const heights = new Float64Array(STORE * STORE), at = (x: number, y: number) => len(pointsM[y * (SIDE + 1) + x]!) - len(pointsM[0]!), step = CELLS / SIDE;
  for (let y = 0; y <= CELLS; y++) for (let x = 0; x <= CELLS; x++) {
    const a = Math.min(SIDE - 1, Math.floor(x / step)), b = Math.min(SIDE - 1, Math.floor(y / step)), s = x / step - a, t = y / step - b;
    heights[(y + 1) * STORE + x + 1] = s + t <= 1 ? (1 - s - t) * at(a, b) + s * at(a + 1, b) + t * at(a, b + 1) : (s + t - 1) * at(a + 1, b + 1) + (1 - t) * at(a + 1, b) + (1 - s) * at(a, b + 1);
  }
  return heights;
}

function goOver(address: string, frames: number) {
  const { land, radiusM, page, heightM } = landOf(address), base = unit([.3, .2, 1] as Vec3), footM = heightM(base);
  const east = unit(cross([0, 1, 0], base)), north = cross(base, east);
  const view = (alongM: number, turn: number, upM: number): GroundView => {
    const up = unit(base.map((x, k) => x + north[k]! * alongM / radiusM) as Vec3), c = Math.cos(turn), s = Math.sin(turn);
    const ahead = north.map((x, k) => x * c + east[k]! * s - .3 * up[k]!) as Vec3, back = unit(ahead).map(x => -x) as Vec3, right = unit(cross(up, back)), down = cross(back, right).map(x => -x) as Vec3;
    return { eye: up.map(x => x * (radiusM + footM + upM) / 1000) as Vec3, axes: [right, down, back], focalPx: 200, widthPx: 320, heightPx: 200 };
  };
  const waiting: (() => void)[] = [], ground = new FlatGround(land as never, radiusM, () => {}, { stop() {}, ask: (job, done) => { waiting.push(() => { done(page(job) as never, 0); }); } });
  let looked = 0, gaps = 0, parts = 0, passing = 0;
  const worst = new Map<string, { px: number; at: string }>();
  for (let frame = 0; frame < frames; frame++) {
    for (let n = 0; n < (frame < 8 ? Infinity : 12) && waiting.length; n++) waiting.shift()!();
    const walks = Math.max(0, Math.min(20, frame - 60)), turns = Math.max(0, Math.min(20, frame - 80));
    const what = frame < 60 ? 'arriving' : frame < 80 ? 'walking' : frame < 100 ? 'turning' : 'at rest', seen = view(walks * 3, turns * .08, frame < 30 ? 3000 : 30);
    ground.askRoots(1);
    const patches = ground.select(seen, false, frame / 30, new RowRoom(24 * 62_656)).filter(({ slot }) => slot >= 0);
    ground.end();
    passing += Number(ground.passing);
    if (frame < 8 || frame % 5) continue;
    const drawn = new Map(patches.map(patch => {
      const { relief, pointsM, detailShare } = ground.page(patch)!, { face, level, i, j } = patch.name;
      // source: page.wgsl enterPage, a page that shows a part of its relief stands between that and its bare facets
      if (detailShare !== undefined && detailShare !== 1) parts++;
      return [[face, level, i, j].join('/'), { middleM: len(pointsM[0]!) - radiusM - (relief?.[BOUNDS_WORDS + STORE + 1] ?? 0), heights: relief ? relief.subarray(BOUNDS_WORDS) : flatOf(pointsM), gone: patch.edges >> COVERED_AT & 15 }] as const;
    }));
    const on = (d: Vec3) => {
      const { face, u, v } = faceOf(d);
      for (let level = 0; level < 24; level++) {
        const wide = 2 ** level, x = (u + 1) / 2 * wide, y = (v + 1) / 2 * wide, i = Math.min(wide - 1, Math.max(0, Math.floor(x))), j = Math.min(wide - 1, Math.max(0, Math.floor(y)));
        const one = drawn.get([face, level, i, j].join('/')), s = Math.min(1, Math.max(0, x - i)), t = Math.min(1, Math.max(0, y - j));
        if (!one || one.gone >> Number(s >= .5) + 2 * Number(t >= .5) & 1) continue;
        const a = Math.min(CELLS - 1, Math.floor(s * CELLS)), b = Math.min(CELLS - 1, Math.floor(t * CELLS)), p = s * CELLS - a, q = t * CELLS - b, o = (b + 1) * STORE + a + 1, h = one.heights;
        return { m: one.middleM + (1 - q) * ((1 - p) * h[o]! + p * h[o + 1]!) + q * ((1 - p) * h[o + STORE]! + p * h[o + STORE + 1]!), level };
      }
      return undefined;
    };
    const eyeM = seen.eye.map(x => 1000 * x) as Vec3, horizonM = Math.sqrt(Math.max(0, len(eyeM) ** 2 - radiusM ** 2)) + 2e4;
    for (const { name: { face, level, i, j }, edges } of patches) {
      if ((edges >> COVERED_AT & 15) === 15) continue;
      const wide = 2 ** level;
      for (const k of STEPS_AT) for (const [x, y, dx, dy] of [[0, k, -1, 0], [1, k, 1, 0], [k, 0, 0, -1], [k, 1, 0, 1]] as const) {
        const near = (sign: number) => { const d = onFace(face, 2 * (i + x) / wide - 1 + sign * 1e-10 * dx, 2 * (j + y) / wide - 1 + sign * 1e-10 * dy); return on(d.map(c => c / Math.abs(d[axisOf(face)]!)) as Vec3); };
        const way = unit(onFace(face, 2 * (i + x) / wide - 1, 2 * (j + y) / wide - 1)), mine = near(-1), other = near(1);
        if (!mine || !other) { gaps++; continue; }
        const awayM = len(sub(way.map(c => c * (radiusM + mine.m)) as Vec3, eyeM));
        if (awayM > horizonM) continue;
        looked++;
        const px = Math.abs(mine.m - other.m) * seen.focalPx / awayM, key = `${what}, ${Math.abs(mine.level - other.level)} apart`;
        if (px >= (worst.get(key)?.px ?? 0)) worst.set(key, { px, at: `frame ${frame}, ${[face, level, i, j].join('/')} beside level ${other.level}, ${awayM.toFixed(0)} m away, ${Math.abs(mine.m - other.m).toPrecision(2)} m` });
      }
    }
  }
  ground.close();
  return { looked, gaps, parts, passing, worst };
}

it.each([...BODIES, ...PLACES])('joins the ground that the chip draws on %s with no gap and no step to see, arriving, walking, turning and at rest with the clock going', (kind, address) => {
  const { looked, gaps, parts, passing, worst } = goOver(address, 120), most = [...worst].sort(([, a], [, b]) => b.px - a.px).slice(0, 3);
  console.log(`${kind}: ${looked} places, ${gaps} gaps, ${passing} frames passing; ` + most.map(([key, { px, at }]) => `${key}: ${px.toFixed(4)} px, ${at}`).join('; '));
  expect(gaps).toBe(0);
  expect(parts).toBe(0);
  expect(looked).toBeGreaterThan(2000);
  for (const [key, { px, at }] of worst) expect(px, `${key}: ${at}`).toBeLessThan(MOST_PX);
}, 240_000);

it('finds the step where a finer page does not ask the wider one beside it', () => {
  const alone = vi.spyOn(AgreedGround.prototype as unknown as { over: () => undefined }, 'over').mockReturnValue(undefined);
  const { worst } = goOver(shots['body-plates-globe'].address!, 40);
  alone.mockRestore();
  expect(Math.max(...[...worst.values()].map(({ px }) => px))).toBeGreaterThan(MOST_PX);
}, 240_000);
