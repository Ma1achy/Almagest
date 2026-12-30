import { expect, it } from 'vitest';
import { valueOf } from '../../../names/value';
import { parsecM } from '../../../../../src/core/physics/constants';
import { len, scale, type Vector3 } from '../../../../../src/core/math/vec';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { makeDefaultDebugConfig } from '../../../../../src/engine/render/camera/defaults';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { FlatStars } from '../../../../../src/engine/render/debug-picture/stars';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import type { BareRequest } from '../../../../../src/engine/render/frame/choice';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { galaxy } from '../../../../../src/engine/render/picture/galaxy';
import { sight } from '../../../../../src/engine/render/picture/projection';
import { Picture } from '../../../../../src/engine/render/picture/target';
import { gasDiscsOf } from '../../../../../src/engine/render/volume/light/galaxy-midplanes';
import volume from '../../../../../src/engine/render/volume/plug';
import type { LuminousSpace } from '../../../../../src/engine/render/volume/scene/radiance';
import { FlatTree } from '../../../../../src/engine/render/volume/tree/content';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';

it('measures the same dated galaxy outside, inside and at a resolved nebula on the selected tree', async () => {
  const address = '10/273/448/247/0', moment = 0n;
  const universe = { seed: 1, how: NONE }, faces = facesFor(plugs, universe);
  const gas = plugs.find(p => p.id === 'nebulae')!;
  const laws = valueOf(await atPlace(faces(gas), 'galaxy', { address, moment }));
  const data = { structureCtx: laws.structure };
  const frame = sceneFrame(data.structureCtx.units.kpcPerUnit);
  const tree = new FlatTree(frame, data, gasDiscsOf(data));
  const frames = { scene: frame, known: [frame] };
  let wake!: () => void;
  const ready = new Promise<void>(resolve => { wake = resolve; });
  const world = await volume.world.open({ ...universe, take: faces(volume), wake, cause: () => 0 });
  const channels = valueOf(channelsOf(visibleBands));
  const make = (flyPos: Vector3, budget: number) => {
    const camera = { ...defaultCamera(12, 12), mode: 'fly' as const, flyPos, flyQuat: [0, 0, 0, 1] as [number, number, number, number], fovYDeg: 60 };
    const request: BareRequest = { address, time: moment, camera, frames, pictureBands: visibleBands, viewChanged: true,
      debug: { ...makeDefaultDebugConfig(), system: 'interstellar/light' } };
    world.begin!(request);
    const levels = world.levels({ request, camera, bodies: null });
    const radiusM = 6 * frame.unitPc * parsecM;
    const home = { address, camera, radiusM, distanceM: len(flyPos) * frame.unitPc * parsecM,
      galaxy: { address, frame, radiusM, stars: { tree } as FlatStars } };
    const scene = new FlatScene();
    const reading = makeFrame({ roots: ['homes'], levels: { ...levels, homes: {
      here: () => [home], size: () => ({ radiusM, distanceM: home.distanceM, errorM: 0 }),
      attached: () => world.roots, children: () => [], flat() {},
    } } }, request, { errorPx: 1, budget }, scene, true);
    expect([...reading.faults, ...world.faults!]).toEqual([]);
    expect(reading.choices.length).toBeLessThanOrEqual(budget);
    const view = new FlatView();
    view.update(camera, frames, scene.spaces);
    const picture = new Picture({ width: camera.width, height: camera.height, focalPx: reading.eye.focalPx }, visibleBands);
    const spaces: LuminousSpace[] = scene.spaces;
    const index = spaces.findIndex(space => space.light);
    if (index < 0) return;
    const light = spaces[index]!.light!;
    const inventory = valueOf(galaxy(picture, channels, light, sight(view, index), frame.unitPc, i => sight(view, i), [0, 0, 0]));
    const result = picture.advance(Infinity)!;
    return { inventory, light, result };
  };
  expect(make([0, 0, 6], 256)).toBeUndefined();
  await ready;
  const outside = make([0, 0, 6], 256)!;
  const ask = { ...universe, address, moment, take: faces(volume), args: ['why', address], flags: {} };
  expect(valueOf(await volume.verbs[0]!.answer(ask))).toMatchObject({ watts: outside.inventory.watts });
  expect(await volume.doctor(ask, ask.take)).toMatchObject({ state: 'healthy' });
  expect(Math.min(...outside.result.transmission)).toBeLessThan(Math.max(...outside.result.transmission));
  expect(outside.inventory.dustMsun).toBeGreaterThan(0);
  expect(outside.inventory.regionsW[0]).toBeGreaterThan(0);
  expect(outside.light.cells.length).toBeGreaterThan(1);
  const inside = make([.1, 0, 0], 256)!;
  expect(inside.inventory.watts).toEqual(outside.inventory.watts);
  const nebula = outside.light.regions.find(child => child.address.endsWith('>hii-region'))!;
  const near = scale(nebula.atPc, 1 / frame.unitPc);
  near[2] += 2 * nebula.radiusPc / frame.unitPc;
  const close = make(near, 256)!;
  for (const { result, inventory } of [outside, inside, close]) {
    expect(result.radianceWm2Sr.every(x => x >= 0 && Number.isFinite(x))).toBe(true);
    expect(Math.max(...result.radianceWm2Sr)).toBeGreaterThan(0);
    expect(Math.min(...result.transmission)).toBeLessThan(1);
    expect(Math.max(...result.samples)).toBeGreaterThan(1);
    for (let i = 0; i < 3; i++) expect((inventory.diffuseW[i]! + inventory.regionsW[i]!) / inventory.watts[i]!).toBeCloseTo(1, 12);
  }
  expect(inside.result.radianceWm2Sr).not.toEqual(outside.result.radianceWm2Sr);
  expect(close.result.radianceWm2Sr).not.toEqual(inside.result.radianceWm2Sr);
}, 120000);
