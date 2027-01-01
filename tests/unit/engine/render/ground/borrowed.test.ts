import { expect, it } from 'vitest';
import { cross, dot, scale, sub, unit } from '../../../../../src/core/math/vec';
import { CELLS, STORE, direction, nodeAt, texelM } from '../../../../../src/core/math/geometry/cube';
import { universeFrame, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { gatherSoil } from '../../../../../src/engine/render/frame/soil';
import { BOUNDS_WORDS, pageRelief } from '../../../../../src/engine/render/ground/relief';
import { RELIEF_AT, SHELL_AT, allCovered } from '../../../../../src/engine/render/matter/surface/soil';
import { SIDE } from '../../../../../src/kinds/land/planet/land/ground/under';
import { patchOf } from '../../../../../src/kinds/land/planet/land/ground/ask';
import { FlatGround } from '../../../../../src/session/things/ground';
import { inPicture } from '../../../../../src/session/things/wishes';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';

const R = 1e6, FINEST = 9;
const base = unit([0.3, 0.2, 1] as Vec3), east = unit(cross([0, 1, 0], base)), north = cross(base, east);
// a pit with walls of 80 m, which a page some levels up can only draw as a slope
const heightM = (d: Vec3) => -80 / (1 + Math.exp((Math.hypot(R * dot(d, east), R * dot(d, north) - 150) - 90) / 2));

function pageOf({ face, level, i, j }: { face: number; level: number; i: number; j: number }, finest = FINEST, land = heightM) {
  const at = (x: number, y: number) => land(direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)));
  const nodes = Float64Array.from({ length: (SIDE + 1) ** 2 }, (_, n) => at(n % (SIDE + 1) * CELLS / SIDE, Math.floor(n / (SIDE + 1)) * CELLS / SIDE));
  const lowM = Math.min(...nodes), highM = Math.max(...nodes), middleM = (lowM + highM) / 2;
  const height = new Float32Array(2 * STORE * STORE);
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) height[2 * (y * STORE + x)] = at(x - 1, y - 1) - middleM;
  return { heightM: nodes, lowM, highM, names: ['dust'], shares: new Float32Array(nodes.length).fill(1), waters: new Float32Array(nodes.length),
    ...level <= finest && { relief: pageRelief({ height }, SIDE, texelM(R, level)) } };
}

it('lays pages that borrow the heights of one above them where that one lies, and their corners on those heights', () => {
  const eye = scale(base, R + 60), back = unit(sub(scale(base, .5), north)), right = unit(cross(base, back)), down = cross(back, right).map(x => -x) as Vec3;
  const view = { eye: scale(eye, 1e-3), axes: [right, down, back] as [Vec3, Vec3, Vec3], focalPx: 400, widthPx: 480, heightPx: 270 };
  const ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => done(pageOf(job) as never, 0) });
  for (let k = 0; k < 60; k++) { ground.askRoots(1); ground.select(view, false, 100 * k); }
  const patches = ground.select(view, false, 1e4).filter(patch => patch.slot >= 0), scene = new FlatScene();
  scene.space(universeFrame());
  const parts = placeParts('10/35/-9/-16/0>9/0/1/1/69>A1');
  if (!parts.ok) throw new Error('Give a body');
  const made = patches.map(patch => {
    ground.flat(scene, 0, patch, view);
    return { level: 'ground', address: placeKey({ ...parts.value, ground: patch.name }), ends: [scene.patches.count], page: ground.page(patch) };
  });
  const reading = { made, faults: [] as string[], bytes: 0 };
  gatherSoil(reading as never, scene);
  expect(reading.faults).toEqual([]);
  const { soil, relief } = scene;
  let borrowed = 0, worstM = 0, apartM = 0;
  patches.forEach((patch, slot) => {
    const { name, edges } = patch, { pointsM } = ground.page(patch)!;
    if (name.level <= FINEST || allCovered(edges)) return;
    const at = slot * soil.stride, row = soil.words[at + RELIEF_AT]! - 1;
    expect(row).toBeGreaterThanOrEqual(0);
    borrowed++;
    const levels = name.level - FINEST, wide = 2 ** levels, x0 = name.i * CELLS / wide, y0 = name.j * CELLS / wide;
    const surface = (x: number, y: number) => soil.floats[at + SHELL_AT + 2]! + relief.floats[row * relief.stride + BOUNDS_WORDS + (y + 1) * STORE + x + 1]!;
    const above = (x: number, y: number) => {
      const u = x0 + x / wide, v = y0 + y / wide, a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b;
      const h = (i: number, j: number) => heightM(direction(name.face, nodeAt(FINEST, i), nodeAt(FINEST, j)));
      return (1 - t) * ((1 - s) * h(a, b) + s * h(a + 1, b)) + t * ((1 - s) * h(a, b + 1) + s * h(a + 1, b + 1));
    };
    const own = (x: number, y: number) => heightM(direction(name.face, nodeAt(name.level, name.i * CELLS + x), nodeAt(name.level, name.j * CELLS + y)));
    for (let y = 0; y <= CELLS; y += CELLS / SIDE) for (let x = 0; x <= CELLS; x += CELLS / SIDE) {
      if (Math.min(x, y, CELLS - x, CELLS - y) >= CELLS / 4) worstM = Math.max(worstM, Math.abs(surface(x, y) - (levels > 4 ? own(x, y) : above(x, y))));
      apartM = Math.max(apartM, Math.abs(Math.hypot(...pointsM[(y / CELLS * (SIDE + 1) + x / CELLS) * SIDE]!) - R - surface(x, y)));
    }
  });
  console.log({ borrowed, worstM, apartM });
  expect(borrowed).toBeGreaterThan(20);
  expect(worstM, 'the heights lie where the page above has them').toBeLessThan(.2);
  expect(apartM, 'the corners stand on the heights').toBeLessThan(1e-3);
});

// ground.ts ARRIVING_PX, while pages are missing by more than four pixels each passes over in four quick steps; the last that the eye asks for take as many as they have half pixels
it.each([['the last pages', 14, 1, 1.3], ['pages of an arrival', FINEST, 11, 2]] as const)('passes %s over to their own heights in steps', (_, STOOD, longM, allowed) => {
  const waves = (d: Vec3) => 2.5 * Math.sin(R * dot(d, east) / (.82 * longM)) * Math.cos(R * dot(d, north) / longM);
  const eye = scale(base, R + 300), back = unit(sub(scale(base, .5), north)), right = unit(cross(base, back)), down = cross(back, right).map(x => -x) as Vec3;
  const view = { eye: scale(eye, 1e-3), axes: [right, down, back] as [Vec3, Vec3, Vec3], focalPx: 400, widthPx: 480, heightPx: 270 };
  let finest: number = STOOD;
  const kept: (() => void)[] = [];
  const ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => {
    if (job.relief && job.level > finest) kept.push(() => { done(pageOf(job, 99, waves) as never, 0); });
    else done(pageOf(job, STOOD, waves) as never, 0);
  } });
  for (let k = 0; k < 60; k++) { ground.askRoots(1); ground.select(view, false, k); }
  // the ground as the finest page that stood there before draws it
  // read at odd texels, which no page above has
  const above = ({ face, level, i, j }: { face: number; level: number; i: number; j: number }) => Array.from({ length: 64 }, (_, n) => {
    const wide = 2 ** (level - STOOD), u = (i * CELLS + Math.floor(n / 8) * 8 + 3) / wide, v = (j * CELLS + n % 8 * 8 + 5) / wide, a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b;
    const h = (x: number, y: number) => waves(direction(face, nodeAt(STOOD, x), nodeAt(STOOD, y)));
    return (1 - t) * ((1 - s) * h(a, b) + s * h(a + 1, b)) + t * ((1 - s) * h(a, b + 1) + s * h(a + 1, b + 1));
  });
  const surfaces = () => new Map(ground.select(view, false, nowS).filter(patch => patch.slot >= 0 && patch.name.level > STOOD && !allCovered(patch.edges)).map(patch => {
    const page = ground.page(patch)!, relief = page.relief!, zeroM = Math.hypot(...page.pointsM[0]!) - R - relief[BOUNDS_WORDS + STORE + 1]!;
    const awayM = Math.min(...page.pointsM.map(p => Math.hypot(...p.map((x, i) => x - eye[i]!))));
    return [[patch.name.face, patch.name.level, patch.name.i, patch.name.j].join('/'), { name: patch.name, px: view.focalPx / awayM, h: Array.from({ length: 64 }, (_, n) => zeroM + relief[BOUNDS_WORDS + (n % 8 * 8 + 6) * STORE + Math.floor(n / 8) * 8 + 4]!) }];
  }));
  let nowS = 100, before = surfaces(), most = 0, all = 0;
  expect(kept.length).toBeGreaterThan(0);
  finest = 99;
  kept.splice(0).forEach(answer => { answer(); });
  for (let frame = 0; frame < 40; frame++) {
    nowS += 1 / 60;
    const now = surfaces();
    for (const [key, { name, px, h }] of now) {
      // source: agreed.ts ripen, ground outside the picture takes its own heights at once
      const { mid, reach } = patchOf(R / 1000, name.face, name.level, name.i, name.j);
      if (!inPicture(view, mid.map(x => x * R / 1000) as Vec3, reach)) continue;
      const start = above(name), was = before.get(key)?.h ?? start;
      most = Math.max(most, ...h.map((x, n) => Math.abs(x - was[n]!) * px));
      all = Math.max(all, ...h.map((x, n) => Math.abs(x - start[n]!) * px));
    }
    before = now;
  }
  console.log({ most, all });
  expect(all, 'the sheets change what is seen').toBeGreaterThan(1.5);
  expect(most, 'the most that a frame moves, in pixels').toBeLessThan(allowed);
});
