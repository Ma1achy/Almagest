import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { unit } from '../../../../src/core/math/vec';
import type { VolumeBoundRecord } from '../../../../src/engine/render/volume/march/layout';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import { childFrame, PC_PER_KM, universeFrame, type Frame } from '../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { VT_BUDGET } from '../../../../src/engine/render/volume/scene/index';
import { VtTree } from '../../../../src/engine/render/volume/tree';
import { VtResidency } from '../../../../src/engine/render/volume/tree/residency';
import { VtSlots } from '../../../../src/engine/render/volume/tree/slots';
import { CloudTrees } from '../../../../src/engine/render/volume/clouds/store';
import { cloudLevels } from '../../../../src/kinds/land/weather/columns/levels';
import { placeParts } from '../../../../src/universe/address/place-key';
import { there } from '../../../../src/makers/land/planet-sites/site-place';
import { landKind } from '../../../../src/makers/land/terrain/patterns/place';
import { cloudWorld } from '../../../../src/kinds/land/weather/clouds';
import cloudPlug from '../../../../src/kinds/land/weather/plug';
import { designNamed } from '../../../../src/session/worlds/design';
import { seatOf } from '../../../../src/session/worlds/design/scene';
import { designClouds } from '../../../../src/session/worlds/design/clouds';
import { steps } from '../../../../src/universe/time/clock';

const incident = { sun: [0, 0, 1], angularRadiusRad: 0.0047, shadow: 0, directNmgy: [1, 1, 1], skyNmgy: [0.2, 0.2, 0.2] };
const light = { of: async () => succeeded({ overDesign: () => ({ incident: () => succeeded(incident) }) }) };
const declared: readonly string[] = cloudPlug.gives.clouds.from;
const take = async (face: string) => {
  if (!declared.includes(face)) throw new Error('the clouds never named ' + face);
  return succeeded(face === 'light' ? light : { of: async () => failed({ kind: 'not-in-yet', face, asker: 'the test' }) });
};

it('lets steam rise over the pool of a hot spring as its land drew it, and nowhere else', async () => {
  const design = designNamed('kind-spring-air')!, { radiusM } = design.scene.spheres.find(s => s.id === design.body)!;
  const clouds = await designClouds({ address: design.address, moment: steps(0) }, design, design.body, take as never);
  if (!clouds.ok) throw new Error(JSON.stringify(clouds.error));
  const { land, lift } = landKind('kind-spring-air');
  const toward = (x: number, y: number) => unit(there({ R: radiusM, from: [0, 0] }, x, y, 0));
  const columnAt = (x: number, y: number) => { const c = clouds.value.column({ direction: toward(x, y), cellM: 1 }); if (!c.ok) throw new Error('column'); return c.value; };
  let drawn = 0, old = 0;
  const pool = columnAt(6, 56);
  for (let x = -20; x <= 30; x += 2) for (let y = 30; y <= 80; y += 2) for (let z = 1; z < 20; z += 2) {
    drawn += pool.sample(lift + z - 0.5, lift + z + 0.5, toward(x, y), 1).extinctionPerKm / 1000;
    old += land.steam!.dens(x, y, z, 1);
  }
  console.log({ drawn, old });
  expect(old).toBeGreaterThan(0);
  expect(drawn / old).toBeGreaterThan(0.7);
  expect(drawn / old).toBeLessThan(1.4);
  expect(columnAt(400, 400).topM).toBe(0);
});

it('lets the smoke of a launch stand round its pad, thick where it rolls and gone a little way off', async () => {
  const design = designNamed('made-launch-dawn')!, { radiusM, smoke } = design.scene.spheres.find(s => s.id === design.body)!;
  const clouds = await designClouds({ address: design.address, moment: steps(0) }, design, design.body, take as never);
  if (!clouds.ok) throw new Error(JSON.stringify(clouds.error));
  if (!smoke || !('line' in smoke)) throw new Error('smoke');
  const pad = smoke;
  const toward = (x: number, y: number) => unit([0, 1, 2].map(k => pad.up[k]! + pad.x[k]! * x / radiusM + pad.y[k]! * y / radiusM) as [number, number, number]);
  const perKm = (x: number, y: number, z: number) => { const c = clouds.value.column({ direction: toward(x, y), cellM: 4 }); if (!c.ok) throw new Error('column'); return c.value.sample(z - 2, z + 2, toward(x, y), 4).extinctionPerKm; };
  const across = Array.from({ length: 101 }, (_, i) => perKm(-400 + 8 * i, 0, 20));
  expect(Math.max(...across), 'one sees some metres into it').toBeGreaterThan(50);
  expect(perKm(3000, 0, 20)).toBe(0);
  expect(perKm(0, 0, 900)).toBe(0);
  const widestM = clouds.value.widestM!, up = toward(0, 0), middle = up.map(v => v * (radiusM + 60)) as [number, number, number];
  const box = { leastM: middle.map(v => v - widestM / 4), mostM: middle.map(v => v + widestM / 4) } as never, volume = clouds.value.volume!(box, middle, visibleBands, 8);
  if (!volume.ok || !volume.value) throw new Error('volume');
  expect(volume.value.extras!.reduce((words, part) => words + part.length, 0) * 4 / 2 ** 20, 'megabytes of smoke').toBeLessThan(16);
});

it('divides the air of a design in the tree of the galaxy it stands in, down to the steam over the pool', async () => {
  const design = designNamed('kind-spring-air')!, { scene, body } = design, { radiusM } = scene.spheres.find(s => s.id === body)!;
  const clouds = await designClouds({ address: design.address, moment: steps(0) }, design, body, take as never);
  if (!clouds.ok) throw new Error(JSON.stringify(clouds.error));
  const place = placeParts(design.address);
  if (!place.ok) throw new Error('address');
  const tree = new VtTree(), galaxy = { tree, res: new VtResidency(tree, new VtSlots(VT_BUDGET), 10), frames: [] };
  const slots = new CloudTrees(), said: string[] = [], drawn = new Map<string, object>(), own = childFrame(scene.frame, { id: 'steam ground', kind: 'body', unitPc: PC_PER_KM / 1000 });
  const levels = cloudLevels(drawn, text => said.push(text), slots, false, undefined, visibleBands), eyeM = there({ R: radiusM, from: [0, 0] }, 0, -62, 122);
  const eye = { at: { frame: own, offset: eyeM }, time: steps(0) } as never, out = new FlatScene();
  let seen = 0;
  const gather = (draw = true) => {
    let count = 0;
    seen = 0;
    const visit = (parent: never) => {
      for (const item of levels.here(parent, eye) ?? []) {
        const { distanceM, radiusM: reachM, errorM } = levels.size(item, eye), errorPx = errorM * 433 / Math.max(distanceM, 1);
        seen++;
        if (errorPx > 1 && levels.children(item, eye).length) visit(item as never);
        else if (count++ % 24 === 0 && draw) levels.flat(item, eye, out, 400 * reachM / Math.max(distanceM, 1), errorPx);
      }
    };
    visit({ address: design.address, own, place: place.value, galaxy: '10/1/2/3/0', radiusM, clouds: clouds.value } as never);
    return count;
  };
  expect(gather()).toBe(0);
  expect(said).toEqual(['Shared volume tree not in yet for 10/1/2/3/0']);
  said.length = 0;
  slots.join('10/1/2/3/0', galaxy);
  const placed = seatOf(design, childFrame(universeFrame(), { id: '10/1/2/3/0', kind: 'galaxy', unitPc: 1000 }));
  expect(slots.over({ ...scene.frame, parent: placed })).toBe('10/1/2/3/0');
  expect(slots.over(scene.frame)).toBeUndefined();
  const count = gather();
  console.log({ count, seen, bricks: drawn.size });
  expect(said).toEqual([]);
  expect(count, 'one box holds the whole of the steam, so that no joint cuts it').toBe(1);
  const [{ leastM, sizeM, extras }] = (out.spaces.find(space => 'volumes' in space) as unknown as { volumes: [VolumeBoundRecord] }).volumes;
  expect(extras!.reduce((words, part) => words + part.length, 0) * 4 / 2 ** 20, 'megabytes of steam').toBeLessThan(8);
  let missed = 0;
  const { land, lift } = landKind('kind-spring-air');
  for (let x = -60; x <= 100; x += 4) for (let y = -20; y <= 130; y += 4) for (let z = 0.5; z < 21; z += 2.5)
    if (land.steam!.dens(x, y, z, 0.5) > 0 && !there({ R: radiusM, from: [0, 0] }, x, y, z + lift).every((v, i) => v > leastM[i]! && v < leastM[i]! + sizeM[i]!)) missed++;
  expect(missed, 'no steam stands outside the box that gives it').toBe(0);
  slots.clear();
  slots.join('10/1/2/3/0', galaxy);
  expect(gather(false), 'the next picture begins with an empty tree').toBe(count);
}, 60000);

it('gives a body the tree of its galaxy when the body is asked first', () => {
  const slots = new CloudTrees(), tree = new VtTree(), store = { tree, res: new VtResidency(tree, new VtSlots(VT_BUDGET), 10), frames: [] };
  const galaxy = childFrame(universeFrame(), { id: '10/1/2/3/0', kind: 'galaxy', unitPc: 1000 }), system = childFrame(galaxy, { id: 'a system', kind: 'system', unitPc: 1 });
  expect(slots.over(system)).toBeUndefined();
  expect(slots.join(galaxy.id, store)).toBe(true);
  slots.clear();
  expect(slots.over(system)).toBe(galaxy.id);
  expect(slots.at(galaxy.id)).toBe(store);
  expect(slots.join(galaxy.id, store)).toBe(false);
  slots.clear();
  slots.clear();
  expect(slots.over(system)).toBeUndefined();
});

// an eye too far from the world for any falling drop to be seen
const farFrom = (frame: Frame) => ({ at: { frame, cell: [0, 0, 0], offset: [1e12, 0, 0] }, focalPx: 1 });

it('says that the air of a world waits for its galaxy, and does not call it a fault', async () => {
  const galaxy = childFrame(universeFrame(), { id: '10/1/2/3/0', kind: 'galaxy', unitPc: 1000 }), system = childFrame(galaxy, { id: 'a system', kind: 'system', unitPc: 1 });
  const tree = new VtTree(), stars = { tree: { tree, res: new VtResidency(tree, new VtSlots(VT_BUDGET), 10), frames: [] } };
  const place = { galaxy: 'kind-spring-air', star: [0, 3, 0, 0, 21], body: 'world' }, body = { own: system, place, system, sphere: { radiusM: 6e6, albedo: 0.1 } };
  const world = cloudWorld({ take: async () => succeeded({ of: async () => succeeded({ brick() {} }) }), wake() {} } as never);
  const request = { picture: true, time: steps(0), debug: { system: 'light-picture/plain' } };
  const seen = (...parents: object[]) => {
    world.begin!(request as never);
    const { 'cloud-volumes': bodies } = world.levels({ request } as never);
    return parents.flatMap(parent => [...bodies!.here(parent as never, { ...farFrom(system), time: steps(0) } as never) ?? []]) as { atmosphere?: { galaxy: string } }[];
  };
  seen(body);
  await new Promise(done => setTimeout(done, 0));
  expect(seen(body)[0]!.atmosphere).toBeUndefined();
  expect(world.late).toEqual(['the galaxy round the air of kind-spring-air>0/3/0/0/21>world']);
  expect(world.faults).toEqual([]);
  seen(body, { galaxy: { address: galaxy.id, stars } });
  expect(seen(body)[0]!.atmosphere!.galaxy).toBe(galaxy.id);
  expect(world.late).toEqual([]);
});

it('keeps the clouds it has while those of a new date are under way', async () => {
  const system = childFrame(universeFrame(), { id: 'a system', kind: 'system', unitPc: 1 }), place = { galaxy: 'g', star: [0, 0, 0, 0, 0], body: 'b' }, body = { own: system, place, system, sphere: { radiusM: 6e6, albedo: 0.1 } };
  const asked: { moment: bigint; answer(): void }[] = [], face = { of: ({ moment }: { moment: bigint }) => new Promise(done => { asked.push({ moment, answer: () => { done(succeeded({ brick() {} })); } }); }) };
  const wake = vi.fn(), world = cloudWorld({ take: async () => succeeded(face), wake } as never);
  const late = (seconds: number) => {
    const request = { picture: true, time: steps(seconds), debug: { system: 'light-picture/plain' } } as never;
    world.begin!(request);
    [...world.levels({ request } as never)['cloud-volumes']!.here(body as never, { ...farFrom(system), time: steps(seconds) } as never) ?? []];
    return world.late;
  };
  const known = ['the galaxy round the air of g>0/0/0/0/0>b'];
  expect(late(0)).toEqual(['g>0/0/0/0/0>b']);
  await vi.waitFor(() => { expect(asked).toHaveLength(1); });
  asked[0]!.answer();
  await vi.waitFor(() => { expect(late(0)).toEqual(known); });
  expect(late(10)).toEqual(['g>0/0/0/0/0>b', ...known]);
  await vi.waitFor(() => { expect(asked).toHaveLength(2); });
  expect(late(20)).toEqual(['g>0/0/0/0/0>b', ...known]);
  asked[1]!.answer();
  await vi.waitFor(() => { expect(asked).toHaveLength(3); });
  expect(asked.map(({ moment }) => moment)).toEqual([0, 10, 20].map(steps));
});
