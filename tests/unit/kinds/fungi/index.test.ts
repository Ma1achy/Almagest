/** The fungi of cloud/fungi in the engine: the scene as its own program counts it, and what the soil alone says of it. */
import { beforeEach, expect, it } from 'vitest';
import { fungiGround, fungiMesh, fungiTable, fungiThings, fungiView } from '../../../../src/makers/flora/fungi';
import { keptOf } from '../../../../src/makers/ground/kept';
import { lots } from '../../../../src/kinds/fungi/index';

/** The makers hold the worker for up to a minute: what vitest has asked of its parent must be answered before. */
beforeEach(() => new Promise<void>(done => { setTimeout(done, 400); }));

it('builds the fly agarics as the old program did', () => {
  const t0 = performance.now(), v = fungiView('f-agaric'); console.log(`soil and camera ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  // Its camera and sun: a lens of 60 mm at 455 mm, the sun 17 degrees up at -52 from +y.
  [0.014, -0.45250748, 0.11422063].forEach((x, i) => expect(v.eye[i]).toBeCloseTo(x, 5)); expect(v.fov).toBeCloseTo(28.7339, 2); expect(v.sun.heightDeg).toBeCloseTo(17, 3); expect(v.sun.fromXDeg).toBeCloseTo(142, 3);
  const t1 = performance.now(), { parts, copies } = fungiThings('f-agaric'); console.log(`scene ${((performance.now() - t1) / 1000).toFixed(1)} s`, parts.length, 'parts', copies.length, 'copies');
  expect(Math.abs(copies.length / 73549 - 1)).toBeLessThan(0.002); expect(parts.length).toBe(469); expect(parts.reduce((a, p) => a + p.triangles, 0) / 9.46e6).toBeCloseTo(1, 2);
  const all = [...lots('f-agaric', { frame: 'world', offset: [0, 0, 0], turn: [0, 0, 0, 1] } as never, p => p)]; expect(all.length).toBe(parts.length); expect(all.reduce((a, i) => a + i.pieces!.length, 0)).toBeGreaterThan(copies.length);
  // Coarser forms stay about where the maker's own is, and are fewer.
  for (const n of [0, 200, 460]) { const near = fungiMesh('f-agaric', n, 3), far = fungiMesh('f-agaric', n, 0); expect(near.index.length / 3).toBe(parts[n]!.triangles); expect(far.index.length).toBeLessThanOrEqual(near.index.length); expect(far.index.length).toBeGreaterThan(0); }
}, 590000);
it('tells the page the height of the soil without the scene', () => {
  const t = fungiTable('f-agaric'), g = fungiGround('f-agaric', [0, 0, 0.5, -0.3]); expect(t.z).toHaveLength(4); expect(t.z[0]![64 * 129 + 64]).toBeCloseTo(g[0]!, 4); expect(g[1]).toBeGreaterThan(0.01); expect(g[1]).toBeLessThan(0.2);
}, 590000);
it('builds the small green on its boulder', () => {
  const { parts, copies } = fungiThings('m-boulder'), v = fungiView('m-boulder'); expect(v.eye[2]).toBeCloseTo(0.503, 2); expect(v.sun.heightDeg).toBeCloseTo(24, 3);
  expect(Math.abs(copies.length / 1227 - 1)).toBeLessThan(0.02); expect(parts.reduce((a, p) => a + p.triangles, 0) / 3.391e6).toBeCloseTo(1, 1);
  const k = keptOf('m-boulder'); v.eye.forEach((x, i) => expect(k.eye[i]).toBeCloseTo(x, 4)); expect(k.fov).toBeCloseTo(v.fov, 3);
  // Its floor is one of its meshes: the ground of the page lies under it.
  expect(fungiGround('m-boulder', [0, 0])[0]).toBeLessThan(-0.15);
}, 590000);
