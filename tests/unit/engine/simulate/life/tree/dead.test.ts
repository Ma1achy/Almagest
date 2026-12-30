import { expect, it } from 'vitest';
import { cross, dot, scale, sub, unit, type Vector3 } from '../../../../../../src/core/math/vec';
import { faceOf } from '../../../../../../src/core/math/geometry/cube';
import { cellLevel } from '../../../../../../src/engine/run/things/strewn';
import { deadIn, deadTreesOf } from '../../../../../../src/engine/simulate/life/tree/dead';
import { partsOf } from '../../../../../../src/engine/simulate/life/tree/parts';
import { nameOf } from '../../../../../../src/engine/simulate/life/tree/form';
import { matterIn } from '../../../../../../src/engine/simulate/life/tree/record';
import { substance } from '../../../../../../src/core/physics/matter/substances/index';
import type { Standing } from '../../../../../../src/engine/simulate/life/tree/sown';
import { LAND_VIEWS, landScene } from '../../../../../../src/kinds/land/planet/land/views';
import { there } from '../../../../../../src/makers/land/planet-sites/site-place';

const view = LAND_VIEWS.find(v => v.id === 'kind-spring-air')!, scene = landScene(view), body = scene.spheres.find(s => s.land)!;
const R = body.radiusM, level = cellLevel(R, 32), across = 2 ** level;

function trees(halfM: number) {
  const cells = new Map<string, [number, number, number]>();
  for (let x = -halfM; x <= halfM; x += 8) for (let y = -halfM; y <= halfM; y += 8) {
    const { face, u, v } = faceOf(there({ R, from: [0, 0] }, x, y + 52, 0));
    const at: [number, number, number] = [face, Math.floor((u + 1) / 2 * across), Math.floor((v + 1) / 2 * across)];
    cells.set(at.join(), at);
  }
  return [...cells.values()].flatMap(at => [...deadIn(body as never, { frame: 'ground', level, layer: 0, at } as never)]);
}

it('stands every dead tree of the spring once, on its ground, as high as its land gives it', () => {
  const all = trees(100), listed = [...deadTreesOf(body.land)!.standing(-90, -38, 90, 142)];
  expect(listed.length).toBeGreaterThan(20);
  const feet = new Set(all.map(t => t.at.map(v => v.toFixed(2)).join()));
  expect(feet.size).toBe(all.length);
  for (const { x, y, tallM } of listed) {
    const flat = there({ R, from: [0, 0] }, x, y, 0), up = unit(flat);
    const own = all.filter(t => Math.hypot(...sub(t.at, scale(up, dot(t.at, up)))) < 0.05);
    expect(own, `${x} ${y}`).toHaveLength(1);
    const top = partsOf(own[0]!.form).crown[2] * own[0]!.size;
    expect(Math.abs(top / tallM - 1)).toBeLessThan(0.12);
    expect(dot(unit(own[0]!.up), up)).toBeGreaterThan(0.99);
  }
});

it('bleaches barkless trunks of many shapes and whitens their feet as high as their wood draws the water', () => {
  const all = trees(100), shapes = new Set(all.map(t => nameOf(t.form)));
  expect(shapes.size).toBeGreaterThan(8);
  const { silicaM } = all[0]!.form.weathered!;
  // source: lands/springs.ts snagMatter, the old white feet ended 1.5 m up
  expect(silicaM).toBeGreaterThan(1);
  expect(silicaM).toBeLessThan(1.6);
  const { ridge, crust } = matterIn(all[0]!.form);
  expect([ridge.sub[0], crust.sub[0]]).toEqual([substance('bleached wood'), substance('white sinter')]);
});

it('puts the trunks where the old picture has them', () => {
  const { eye, fwd, up } = scene.look as unknown as { eye: Vector3; fwd: Vector3; up: Vector3 };
  const from = sub(eye, body.position), ahead = unit(fwd), right = unit(cross(ahead, up)), above = cross(right, ahead), focalPx = 450 / Math.tan(view.fov * Math.PI / 360);
  const seen = (t: Standing) => { const d = sub(t.at, from), z = dot(d, ahead); return [800 + focalPx * dot(d, right) / z, 450 - focalPx * dot(d, above) / z] as const; };
  const feet = trees(140).map(seen);
  // source: .job/older/pictures/spring-air.png, 1600 x 900, feet read by eye
  const read = [[115, 835], [157, 445], [370, 345], [74, 302], [16, 327], [42, 790], [22, 480]];
  const off = read.map(([x, y]) => Math.min(...feet.map(f => Math.hypot(f[0] - x!, f[1] - y!))));
  console.log({ trees: feet.length, off: off.map(v => +v.toFixed(1)) });
  expect(Math.max(...off)).toBeLessThan(12);
});
