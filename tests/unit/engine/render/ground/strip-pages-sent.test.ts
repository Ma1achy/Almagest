import { expect, it } from 'vitest';
import { cross, dot, len, scale, sub, unit } from '../../../../../src/core/math/vec';
import { CELLS, STORE, direction, nodeAt, texelM } from '../../../../../src/core/math/geometry/cube';
import { universeFrame, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { gatherSoil } from '../../../../../src/engine/render/frame/soil';
import { pageBoxes, pagesIn, runsIn, unboundedIn, walksIn } from '../../../../../src/engine/render/ground/strip-pages';
import { pageRelief } from '../../../../../src/engine/render/ground/relief';
import { SHELL_AT, TILE_AT } from '../../../../../src/engine/render/matter/surface/soil';
import { cutToPass, groundStrips, PAGES_PER_PASS, WALKS_PER_PASS } from '../../../../../src/engine/render/things/hits/strips';
import { SIDE } from '../../../../../src/kinds/land/planet/land/ground/under';
import { FlatGround } from '../../../../../src/session/things/ground';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';

const R = 1e6, [WIDTH, HEIGHT] = [480, 270] as const, FOCAL_PX = 400;
const base = unit([0.3, 0.2, 1] as Vec3), east = unit(cross([0, 1, 0], base)), north = cross(base, east);
const heightM = (d: Vec3) => 40 * Math.sin(R * dot(d, east) / 170) * Math.cos(R * dot(d, north) / 230);

function pageOf({ face, level, i, j }: { face: number; level: number; i: number; j: number }) {
  const at = (x: number, y: number) => heightM(direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)));
  const nodes = Float64Array.from({ length: (SIDE + 1) ** 2 }, (_, n) => at(n % (SIDE + 1) * CELLS / SIDE, Math.floor(n / (SIDE + 1)) * CELLS / SIDE));
  const lowM = Math.min(...nodes), highM = Math.max(...nodes), middleM = (lowM + highM) / 2, height = new Float32Array(2 * STORE * STORE);
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) height[2 * (y * STORE + x)] = at(x - 1, y - 1) - middleM;
  return { heightM: nodes, lowM, highM, names: ['dust'], shares: new Float32Array(nodes.length).fill(1), waters: new Float32Array(nodes.length), relief: pageRelief({ height }, SIDE, texelM(R, level)) };
}

const parts = placeParts('10/35/-9/-16/0>9/0/1/1/69>A1');
function visit() {
  const ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => done(pageOf(job) as never, 0) }), worker = new FlatScene(), browser = new FlatScene();
  if (!parts.ok) throw new Error('Give a body');
  const body = parts.value;
  return (highM: number, pitch: number) => {
    const eye = scale(base, R + highM), back = unit(sub(scale(base, Math.sin(pitch)), scale(north, Math.cos(pitch)))), right = unit(cross(base, back)), down = cross(back, right).map(x => -x) as Vec3;
    const wanted = { eye: scale(eye, 1e-3), axes: [right, down, back] as [Vec3, Vec3, Vec3], focalPx: FOCAL_PX, widthPx: WIDTH, heightPx: HEIGHT };
    for (let k = 0; k < 60; k++) { ground.askRoots(1); ground.select(wanted, false, 100 * k); }
    const patches = ground.select(wanted, false, 1e4).filter(patch => patch.slot >= 0);
    worker.clear();
    worker.spaces.length = 0;
    worker.space(universeFrame());
    const pages = patches.map(patch => { ground.flat(worker, 0, patch, wanted); return { level: 'ground', address: placeKey({ ...body, ground: patch.name }), ends: [worker.patches.count], page: ground.page(patch)! }; });
    const reading = { made: pages, faults: [] as string[], bytes: 0 };
    gatherSoil(reading as never, worker);
    expect(reading.faults).toEqual([]);
    browser.apply({ spaces: [], edits: worker.take([]) });
    browser.soil.flush(false, () => {});
    const floats = new Float32Array(24);
    floats.set(right, 8); floats[11] = FOCAL_PX; floats.set(down, 12); floats[15] = 1; floats.set(back, 16);
    return { eye, right, down, back, soil: browser.soil, tiles: patches.map(patch => ({ name: patch.name, nodes: ground.page(patch)!.pointsM })), view: { rows: { stride: 24, floats }, eye: () => eye } as unknown as FlatView };
  };
}

it('bounds every page that the worker sends to the browser, draws each where it can be seen, and in few strips elsewhere', () => {
  const at = visit();
  for (const [highM, pitch] of [[4e5, 1.2], [900, .3], [60, .15], [900, .3]] as const) {
    const { soil, view, eye, right, down, back, tiles } = at(highM, pitch), boxes = pageBoxes(soil, view, [WIDTH, HEIGHT]), all = [{ firstPage: 0, pages: soil.count, vertices: 96 }];
    expect(soil.count).toBeGreaterThan(5);
    expect(unboundedIn(all, boxes), `${highM} m`).toBe(0);
    const strips = groundStrips(WIDTH, HEIGHT).flatMap(strip => cutToPass(strip, one => Math.max(walksIn(all, boxes, one) / WALKS_PER_PASS, pagesIn(all, boxes, one) / PAGES_PER_PASS))), drawn = strips.map(strip => runsIn(all, boxes, strip));
    let inView = 0;
    tiles.forEach(({ name: { face, level, i: across, j: along }, nodes }, k) => {
      const slot = Array.from({ length: soil.count }, (_, i) => i).find(i => { const j = i * soil.stride; return [face, level, across, along].every((word, n) => soil.words[j + TILE_AT + n] === word); });
      if (slot === undefined) throw new Error(`Page ${k} has not come`);
      const low = soil.floats[slot * soil.stride + SHELL_AT]!, high = soil.floats[slot * soil.stride + SHELL_AT + 1]!;
      for (const node of nodes) for (const shellM of [low, high]) {
        const p = scale(node, 1 + shellM / len(node)), way = sub(p, eye), z = -dot(back, way);
        if (z <= 0) continue;
        const x = WIDTH / 2 + FOCAL_PX * dot(right, way) / z, y = HEIGHT / 2 + FOCAL_PX * dot(down, way) / z;
        if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) continue;
        inView++;
        const at = strips.findIndex(({ rowStart, rowCount, left, wide }) => y >= rowStart && y < rowStart + rowCount && x >= left && x < left + wide);
        expect(at >= 0 && drawn[at]!.some(({ firstPage, pages }) => slot >= firstPage && slot < firstPage + pages), `${highM} m, page ${k}`).toBe(true);
      }
    });
    expect(inView).toBeGreaterThan(20);
    expect(strips.reduce((sum, strip) => sum + pagesIn(all, boxes, strip), 0) / strips.length, 'the share of the pages that a piece draws').toBeLessThan(.25 * soil.count);
  }
}, 120_000);
