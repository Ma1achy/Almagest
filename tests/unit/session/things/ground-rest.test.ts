import { expect, it } from 'vitest';
import { cross, unit } from '../../../../src/core/math/vec';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { texelM } from '../../../../src/core/math/geometry/cube';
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
