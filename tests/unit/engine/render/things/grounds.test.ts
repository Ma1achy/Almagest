import { expect, it } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { groundPlaces, litPlace } from '../../../../../src/engine/render/things/grounds';
import { systemFrames } from '../../../../../src/engine/simulate/worlds/scene';
import { designNamed, designNames } from '../../../../../src/session/worlds/design';
import { sceneOfDesign } from '../../../../../src/session/worlds/design/scene';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { SECOND } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

it('finds daylight for each body when ground cells and solid origins occupy different camera rows', () => {
  const scene = new FlatScene(), a = universeFrame('first'), b = universeFrame('second');
  scene.space(a);
  scene.space(b);
  const first = scene.space(a, [1, 0, 0]), second = scene.space(b, [0, 3, 0]);
  const address = '10/273/448/247/0>11/0/0/0/39>A1', other = address + 'a';
  scene.triangle(second, [0, 0, 0], [1, 0, 0], [0, 1, 0], 0);
  const faults: string[] = [];
  const places = groundPlaces(scene, {
    soil: { other: true, batches: [{ address, frame: first, names: [], ranges: [], firstPage: 0, pages: 1, vertices: 3 }] },
    made: [{ level: 'ground', address: other + '>ground 0/1/0/0', ends: [3] }],
  }, why => faults.push(why));
  expect(faults).toEqual([]);
  expect([...places]).toEqual([[a.id, address], [b.id, other]]);
});

it('gives every laid thing of every design a body that lights it, or says which frame has none', () => {
  let rides = 0;
  for (const name of designNames) {
    const design = designNamed(name);
    if (!design?.scene.laid) continue;
    const scene = sceneOfDesign(design, 130n * SECOND), known = new Map(systemFrames(scene).known.map(frame => [frame.id, frame]));
    for (const laid of scene.laid!) if (!laid.alone) {
      const lit = litPlace([scene.frame.id, laid.body, ...laid.rides ? [laid.rides, 'turned'] : ['ground']].join('/'), known, new Map());
      expect(lit.ok ? lit.value.address : lit.error.message, name).toBe(placeKey({ ...valueOf(placeParts(scene.frame.id)), body: laid.body }));
      if (laid.rides) rides++;
    }
  }
  expect(rides).toBeGreaterThan(20);
  const open = universeFrame('open'), missing = litPlace('elsewhere', new Map(), new Map()), dark = litPlace('open', new Map([['open', open]]), new Map());
  expect([missing, dark].map(one => !one.ok && one.error.message)).toEqual([expect.stringContaining('elsewhere'), expect.stringContaining('open')]);
});
