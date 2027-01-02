import { expect, it } from 'vitest';
import { cross, unit } from '../../../../src/core/math/vec';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { faceOf, texelM } from '../../../../src/core/math/geometry/cube';
import type { PageName } from '../../../../src/kinds/land/planet/land/page/table';
import { SOIL_WORDS } from '../../../../src/engine/render/matter/surface/soil';
import { RELIEF_WORDS } from '../../../../src/engine/render/ground/relief';
import type { GroundView } from '../../../../src/kinds/land/planet/land/ground/ask';
import { SIDE } from '../../../../src/kinds/land/planet/land/ground/under';
import { FlatGround } from '../../../../src/session/things/ground';

const R = 3.595e6, nodes = (SIDE + 1) ** 2;
const page = () => ({ heightM: new Float64Array(nodes), lowM: 0, highM: 0, names: ['dust'], shares: new Float32Array(nodes).fill(1), waters: new Float32Array(nodes) });
const ground = (wake = () => {}) => new FlatGround({ seed: 1, gravity: 5, oldestGyr: 1 }, R, wake, { stop() {}, ask: (_, done) => { done(page() as never, 0); } });

function seen(heightM: number, belowDeg: number, fovDeg: number, widthPx: number, heightPx: number, turn = 0): GroundView {
  const up = unit([.31 + turn, -.52, .79] as Vec3), east = unit(cross([0, 0, 1], up)), c = Math.cos(belowDeg * Math.PI / 180), s = Math.sin(belowDeg * Math.PI / 180);
  const back = up.map((x, k) => x * s - east[k]! * c) as Vec3, right = unit(cross(up, back)), down = unit(cross(back, right)).map(x => -x) as Vec3;
  return { eye: up.map(x => x * (R + heightM) / 1000) as Vec3, axes: [right, down, back], focalPx: heightPx / 2 / Math.tan(fovDeg * Math.PI / 360), widthPx, heightPx };
}
function stand(g: FlatGround, view: GroundView) {
  g.askRoots(1);
  let pages = g.select(view), nowS = 0;
  for (let k = 0, before = -1; k < 400 && !(pages.length === before && !g.late && k > 8); k++) { before = pages.length; pages = g.select(view, false, nowS += 1); }
  return pages;
}
const finest = (pages: ReturnType<typeof stand>) => Math.max(...pages.map(({ name }) => name.level));

it('gives an eye at rest ground whose texels are no wider than a pixel, and a moving one the wider ones', () => {
  let woken = 0;
  const g = ground(() => { woken++; }), view = seen(10.405e6, 90, 40, 480, 300), pages = stand(g, view);
  const pixelM = 10.405e6 / view.focalPx;
  expect(woken).toBeGreaterThan(0);
  expect(texelM(R, finest(pages))).toBeLessThanOrEqual(pixelM);
  const moved = g.select(seen(10.405e6, 90, 40, 480, 300, .01), false, 1000);
  expect(texelM(R, finest(moved))).toBeGreaterThan(pixelM);
});

it('asks for a finer edge of a world once the ground by the coarser rule stands, and from low down not at all', () => {
  const whole = (heightM: number, belowDeg: number) => {
    const g = ground(), view = seen(heightM, belowDeg, 40, 480, 300), counts: number[] = [];
    g.askRoots(1);
    for (let k = 0; k < 60; k++) { const pages = g.select(view, false, k + 1); if (!g.late) counts.push(pages.length); }
    return counts;
  };
  const far = whole(10.405e6, 90), low = whole(3000, 12);
  expect(far.every((count, k) => !k || count >= far[k - 1]!)).toBe(true);
  expect(new Set(far).size, 'moving, at rest, with the edge').toBe(3);
  expect(new Set(low).size, 'moving and at rest').toBe(2);
});

it('counts what that costs', () => {
  const rows: string[] = [];
  for (const [what, height, below, fov] of [['orbit', 10.405e6, 90, 40], ['air', 3000, 12, 50], ['standing', 1.7, 4, 46.4]] as const) for (const [w, h] of [[480, 300], [960, 600]] as const) {
    const view = seen(height, below, fov, w, h), first = ground(); first.askRoots(1);
    let moving = first.select(seen(height, below, fov, w, h, 1e-9), false, 0);
    for (let k = 0; k < 60; k++) moving = first.select(seen(height, below, fov, w, h, k * 1e-13), false, k);
    const still = stand(ground(), view), mb = (n: number) => Math.round(n * 4 * (SOIL_WORDS + RELIEF_WORDS) / 1e6);
    rows.push(`${what} ${w}x${h}: ${moving.length} pages, ${mb(moving.length)} MB moving; ${still.length} pages, ${mb(still.length)} MB at rest; finest ${finest(moving)} and ${finest(still)}`);
    expect(still.length).toBeLessThanOrEqual(3072);
  }
  console.log(rows.join('\n'));
}, 300000);

it('brings a page guessed to show over the sea though the page over it is guessed to lie deep under it', () => {
  const view = seen(10.405e6, 90, 40, 480, 300), { face } = faceOf(unit(view.eye));
  // source: OURS, a face whose mesh lies 4 km deep but for three nodes: the middle of a first quarter is the node beside them, and the middle of a quarter of that lies between all four
  const nodeM = (i: number, j: number) => i === 1 && j === 1 || i < 1 || j < 1 || i > 2 || j > 2 ? -4000 : 3000;
  const heightM = (x: number, y: number) => {
    const a = Math.min(SIDE - 1, Math.floor(SIDE * x)), b = Math.min(SIDE - 1, Math.floor(SIDE * y)), s = SIDE * x - a, t = SIDE * y - b;
    return (1 - t) * ((1 - s) * nodeM(a, b) + s * nodeM(a + 1, b)) + t * ((1 - s) * nodeM(a, b + 1) + s * nodeM(a + 1, b + 1));
  };
  const g = new FlatGround({ seed: 1, gravity: 5, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (asked, done) => {
    const { face: own, level, i, j } = asked as unknown as PageName, heights = Float64Array.from({ length: nodes }, (_, n) => own === face ? heightM((i + n % (SIDE + 1) / SIDE) / 2 ** level, (j + Math.floor(n / (SIDE + 1)) / SIDE) / 2 ** level) : -4000);
    done({ ...page(), heightM: heights, lowM: Math.min(...heights), highM: Math.max(...heights) } as never, 0);
  } });
  g['heights'].waterKm = 0;
  const pages = stand(g, view);
  expect(pages.filter(({ slot, drowned }) => slot < 0 && !drowned).map(({ name }) => name)).toEqual([]);
  expect(pages.some(({ name, slot }) => name.face === face && name.level === 2 && slot >= 0)).toBe(true);
  expect(g.late).toBe(0);
});

it('names at once an answer that waits for a page nobody asks for, and lets go of one that nobody wants', () => {
  const g = ground(), child = { ball: 0, face: 2, level: 2, i: 1, j: 1 }, over = { ball: 0, face: 2, level: 1, i: 0, j: 0 };
  const waits = () => { g['answers'].length = 0; g['answers'].push({ name: child, page: page() as never, ahead: false, ms: 0 }); return [...g['answers']]; };
  const read = (name: PageName) => ({ name, slot: -1, when: 0 });
  g['holdsUp'](waits(), [read(over), read(child)], () => false);
  expect(g.faults).toEqual([]);
  expect(g['answers']).toHaveLength(1);
  g['holdsUp'](waits(), [read(over), read(child)], ({ name }) => name === over);
  expect(g.faults).toEqual(['ground 2/2/1/1 waits for 2/1/0/0, which is neither asked for nor late']);
  g['holdsUp'](waits(), [], () => false);
  expect(g.faults).toEqual([]);
  expect(g['answers']).toHaveLength(0);
});
