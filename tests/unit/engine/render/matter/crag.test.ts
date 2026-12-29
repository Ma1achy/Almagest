import { askCrag, cragScene, told } from '../../../../../src/makers/land/terrain/crags';
import { layers, strata } from '../../../../../src/makers/land/terrain/crags/strata';
import { there } from '../../../../../src/makers/land/planet-sites/site-place';
import { expect, it } from 'vitest';
import { dot, unit } from '../../../../../src/core/math/vec';
import { designPlace } from '../../../../../src/engine/render/level/system';
import { atPlace, surfaceFaces, visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { LAND_VIEWS, landScene } from '../../../../../src/kinds/land/planet/land/views';
import { onOld } from '../../../../../src/makers/land/planet-sites/site-place';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { valueOf } from '../../../names/value';

const view = LAND_VIEWS.find(v => v.id === 'crag-granite')!;
const scene = landScene(view);
const sphere = scene.spheres.find(s => s.land)!;
const address = placeKey(designPlace(scene.frame, sphere)!);
const owner = plugs.find(p => p.id === 'surface')!;
const take = facesFor(plugs, { seed: 1, how: NONE })(owner);

it('lights the granite design from its recorded disc and opens the keyed rock in the shared picture', async () => {
  const faces = valueOf(await surfaceFaces(take));
  const result = await atPlace(faces, { address, moment: 0n });
  if (!result.ok) return expect.fail(JSON.stringify(result.error));
  const { daylight, palette } = result.value;
  const sky = valueOf(daylight!(visibleBands));
  expect(sky.radiusM).toEqual(sphere.radiusM);
  expect(sky.scaleM).toBeGreaterThan(0);
  expect(dot(unit(sky.lamps[0]!.disc.positionM), onOld(view.sun))).toBeCloseTo(1, 6);
  expect(sky.lamps[0]!.fluxNmgy.every(f => f > 0)).toBe(true);
  expect(valueOf(palette!(['granite'])).rows[0]!.share.filter(x => x > 0)).toHaveLength(4);
  expect(scene.look!.fwd).toEqual(onOld(view.fwd));
  expect(scene.look!.fov).toBe(view.fov);
  expect((await atPlace(faces, { address: address + 'x', moment: 0n })).ok).toBe(false);
});

it('takes the rock under the centre ray of the original granite camera at ' + address, async () => {
  const { eye, fwd } = cragScene('granite');
  const hit = askCrag('granite', core => {
    core.ray(...eye, ...fwd, .001);
    return told(core);
  });
  expect(hit[0]).toBeGreaterThan(0);
  const direction = unit(there({ R: sphere.radiusM, from: [0, 0] }, hit[1]!, hit[2]!, hit[3]!));
  const picture = valueOf(await valueOf(await take('picture')).of({ address, moment: 0n }));
  const found = valueOf(picture.surface({ direction, cellM: 1 }));
  expect(found.stuffId).toBe('granite');
  expect(found.page!.names).toEqual(['granite', 'gravel', 'snow', 'soil', 'leaves']);
  expect(found.page!.rows).toBeDefined();
  expect(found.page!.pointsM.some(p => Math.hypot(...p) - sphere.radiusM > hit[3]!)).toBe(true);
  const deposits = askCrag('granite', core => strata(core, 'granite', hit[1]!, hit[2]!, hit[3]!, () => [0,-1,0], hit[4]!));
  if (!deposits.ok) expect(deposits.error).toEqual({ kind: 'part-not-in-yet', what: found.page!.missing });
  else expect(deposits.value.rock).toBe('granite');
}, 120000);

it('reads the maker’s signed cover as shares of loose stone or snow and names an unavailable layer', () => {
  const sample = (part: number) => layers('granite', Float32Array.of(part));
  expect(sample(.25)).toEqual({ rock: 'granite', loose: .25, snow: 0, soil: 0, leaves: 0 });
  expect(sample(-.5)).toEqual({ rock: 'granite', loose: 0, snow: .5, soil: 0, leaves: 0 });
  const absent = askCrag('granite', core => strata({ ...core, cover: undefined }, 'granite', 0, 0, 0, () => [0,0,1], 1));
  expect(absent).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(() => layers('lake', Float32Array.of(0, 1))).toThrow(/signed wall share/);
  const floor = layers('valley', Float32Array.of(.5, .25, .5));
  expect(floor).toEqual({ rock: 'limestone', loose: .375, snow: .25, soil: .1875, leaves: .1875 });
  expect(layers('lake', Float32Array.of(-.1, 0, 1))).toMatchObject({ loose: 0, soil: 0, leaves: 1 });
});

it('keeps each solid when another design is opened', () => {
  const granite = askCrag('granite', c => c);
  const limestone = askCrag('limestone', c => c);
  expect(limestone).not.toBe(granite);
  expect(askCrag('granite', c => c) === granite).toBe(true);
}, 120000);

it('identifies material tables by their rock names even when the seed and light agree', async () => {
  const { closePart } = await import('../../../../../src/kinds/land/planet/land/ground/close.gpu');
  const mat = (body: typeof sphere) => closePart.materials({ sphere: body, row: 0, n: [0,0,1] }, visibleBands);
  const plain = mat({ ...sphere, land: { ...sphere.land!, made: undefined } });
  expect(plain.key).not.toEqual(mat(sphere).key);
  expect(plain.table().byteLength).toBe(closePart.bytes);
  expect(closePart.disabled[3]).not.toEqual(plain.eye[3]);
});
