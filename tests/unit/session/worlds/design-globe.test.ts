import { expect, it, vi } from 'vitest';
import { cross, dot, scale, sub, unit, type Vector3 } from '../../../../src/core/math/vec';
import { convert } from '../../../../src/core/physics/frames/coordinates';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { channelsOf } from '../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../src/engine/render/picture/contract';
import { turnedFrame } from '../../../../src/engine/simulate/worlds/scene';
import { giantHost, giantPart, type GiantSpace } from '../../../../src/kinds/land/planet/giants/globe/part';
import { giantWorld } from '../../../../src/kinds/land/planet/giants/globe/world';
import { designNamed } from '../../../../src/session/worlds/design';
import { sheetHost, sheetPart } from '../../../../src/kinds/cosmos/ring/sheets/part';
import { ringWorld } from '../../../../src/kinds/cosmos/ring/sheets/world';
import { valueOf } from '../../names/value';

it('sets Jupiter in the sky of Europa through the world of the page, by the sun of the scene, and says what it waits for', async () => {
  const { scene } = designNamed('kind-w-europa-ridges')!, giant = scene.spheres.find(({ id }) => id === 'behind')!, moon = scene.spheres.find(({ id }) => id === 'world')!;
  const wake = vi.fn(), world = giantWorld({ wake } as never), own = turnedFrame(scene, giant), request = { pictureBands: visibleBands } as never;
  const body = (sphere: typeof giant) => ({ address: 'star/' + sphere.id, sphere, own, system: scene.frame, ring: false, distanceM: 6.95e8 });
  const eye = { focalPx: 924, at: { frame: scene.frame, cell: [0, 0, 0], offset: scene.look!.eye } } as never;
  const draw = () => {
    const out = new FlatScene();
    world.begin!(request);
    const level = world.levels({ request, camera: undefined as never, bodies: scene })['giant-planets']!;
    expect([...level.here(body(moon) as never, eye)]).toEqual([]);
    for (const cell of level.here(body(giant) as never, eye)) level.flat(cell, eye, out, 95, 0);
    return out;
  };
  draw();
  expect(world.late).toEqual(['map of star/behind/globe', 'light of star/behind/globe']);
  await vi.waitFor(() => { draw(); expect(world.late).toEqual([]); }, 30_000);
  expect(world.faults).toEqual([]);
  expect(wake).toHaveBeenCalled();
  const out = draw(), [globe] = (out.spaces.find(({ frame }) => frame === own) as GiantSpace).giants;
  const { rows } = globe!, sun = scene.spheres.find(({ temperatureK, albedo }) => albedo === undefined && temperatureK > 0)!;
  const way = [...rows.data.slice(rows.data.length - 8, rows.data.length - 5)] as Vector3;
  expect(dot(way, unit(convert({ frame: scene.frame, cell: [0, 0, 0], offset: sun.position }, own).offset as Vector3))).toBeCloseTo(1, 5);
  expect((draw().spaces.find(({ frame }) => frame === own) as GiantSpace).giants[0]!.rows.revision, 'an unchanged giant is not sent again').toBe(rows.revision);
  expect(unit(sub(sun.position, giant.position))).not.toEqual(way);
  const channels = valueOf(channelsOf(visibleBands)), picture = new LightScene({ width: 960, height: 600, focalPx: 924 }, visibleBands, channels);
  valueOf(giantHost().giveLight!({ scene: out } as never, picture, channels));
  expect(picture.customVolumes).toMatchObject([{ hookId: giantPart.hookId, address: 'star/behind/globe' }]);
}, 60_000);

it('sends Saturn and its rings from the worker to the page as plain data, and both take part in the picture', async () => {
  const { scene } = designNamed('giant-saturn-lit')!, saturn = scene.spheres.find(({ planet }) => planet?.giant)!, own = turnedFrame(scene, saturn);
  const { eye, fwd, up } = scene.look!, right = unit(cross(fwd, up)), axes = [right, cross(right, fwd), scale(fwd, -1)], focalPx = 940;
  const host = { wake: () => {} } as never, worlds = [giantWorld(host), ringWorld(host)], request = { pictureBands: visibleBands } as never;
  const view = { eye: scale(sub(eye, saturn.position), 1e-3), axes, widthPx: 544, heightPx: 340, focalPx }, distanceM = 14 * saturn.radiusM;
  const body = (ring: boolean) => ({ address: 'star/world' + (ring ? '/ring' : ''), sphere: saturn, own, system: scene.frame, ring, distanceM, view }) as never;
  const draw = () => {
    const out = new FlatScene();
    for (const world of worlds) {
      world.begin!(request);
      for (const level of Object.values(world.levels({ request, camera: undefined as never, bodies: scene })))
        for (const ring of [false, true]) for (const cell of level.here(body(ring), { focalPx, time: 0n } as never)) level.flat(cell, { focalPx, time: 0n } as never, out, 95, 0);
    }
    return out;
  };
  await vi.waitFor(() => { draw(); expect(worlds.flatMap(world => world.late!)).toEqual([]); }, { timeout: 40_000, interval: 50 });
  expect(worlds.flatMap(world => world.faults!)).toEqual([]);
  const out = draw(), page = new FlatScene();
  page.apply({ spaces: structuredClone(out.spaces), edits: [], volumes: structuredClone(out.volumes.take([])) });
  const channels = valueOf(channelsOf(visibleBands)), picture = new LightScene({ width: 544, height: 340, focalPx }, visibleBands, channels);
  for (const host of [giantHost(), sheetHost()]) valueOf(host.giveLight!({ scene: page } as never, picture, channels));
  expect(picture.customVolumes.map(({ hookId }) => hookId)).toEqual([giantPart.hookId, sheetPart.hookId, sheetPart.hookId]);
  expect(picture.customVolumes[0]!.kept!.length, 'the ball knows the rings that shade it').toBeGreaterThan(0);
}, 60_000);
