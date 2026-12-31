import { expect, it } from 'vitest';
import { SolidGather } from '../../../../../src/engine/render/things/gather';
import { SolidScene, SolidSender } from '../../../../../src/engine/render/things/scene';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { broken } from '../../../../../src/core/result';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';
import { item, laidKind } from '../../../../../src/engine/simulate/things/laid-kind';
import { inFrame } from '../../../../../src/core/physics/frames/stand';
import { INSTANCE_BIT, INSTANCE_WORDS } from '../../../../../src/engine/render/crowds/types';
import { scenes } from '../../../../../src/kinds/life/tree/scenes';
import { scenes as animals } from '../../../../../src/kinds/life/animal/scenes';
import { bed } from '../../../../../src/kinds/life/herb/world';
import { cornersOf, levelsOf } from '../../../../../src/engine/render/things/levels';
import { sourceOfKind, WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';

it('gives each leaf bunch of an oak its own sphere on the crown', () => {
  const tree = WORLD_KINDS.find(kind => kind.id === 'tree')!, index = new ItemIndex(), item = scenes[0]!.items[0]!;
  index.put({ frame: 'site', level: 0, at: [0, 0, 0] }, tree, [item]);
  const jobs = new Jobs({ size: 1, run: () => new Promise(() => undefined), stop() {} });
  const gather = new SolidGather(jobs, sourceOfKind), sender = new SolidSender(), scene = new SolidScene();
  const now = { time: 0n, in: () => ({ eye: [0, -20, 9] as [number, number, number], axes: [[1, 0, 0], [0, 0, -1], [0, -1, 0]] as [number, number, number][], metres: 1 }) };
  gather.show(sender, { entries: index.all(), now, ahead: [], camera: { width: 480, height: 320 }, focalPx: 440, bands: visibleBands, errorPx: 0.2 });
  scene.apply(sender.take()!);
  const [solid] = scene.items.values(), { placed } = solid!, groups = item.groups!;
  expect(placed.length / INSTANCE_WORDS).toBe(groups.length);
  groups.forEach((group, i) => {
    const at = i * INSTANCE_WORDS;
    const want = inFrame(item.place.turn, [...group.at]);
    for (let k = 0; k < 3; k++) expect(placed[at + 24 + k]).toBeCloseTo(want[k]!, 3);
    expect(new Uint32Array(placed.buffer)[at + 19]! & INSTANCE_BIT.mirrored).toBe(0);
    expect(placed[at + 3]).toBeCloseTo(group.reachM, 3);
  });
});

it('asks the crew only for the parts that an item has', () => {
  const kind = WORLD_KINDS.find(k => k.id === 'animal')!, item = animals.find(s => s.name === 'scale')!.items[5]!, asked: string[] = [];
  const { levels } = levelsOf(kind, item);
  expect(item.groups!.map(g => g.mesh)).toEqual([0]);
  for (const { slots, needs } of levels.slice(1)) {
    expect(needs).toHaveLength(1);
    expect(slots.slice(1).every(use => !use.job && !use.corners)).toBe(true);
    asked.push(slots[0]!.job!);
  }
  expect(levels.every(level => Number.isFinite(level.nominalM))).toBe(true);
  expect(asked).toEqual(['skin1', 'skin2', 'skin3', 'skin3']);
  expect(levelsOf(kind, { ...item, groups: [{ ...item.groups![0]!, mesh: 1 }] }).key).not.toBe(levelsOf(kind, item).key);
});

it('asks for every level that a copy of a thing needs, from the eye among them to the farthest', () => {
  const asked: string[] = [], kind = { ...laidKind('spread', { version: '1', scene: () => broken('Nothing is made here') }, { under: [], layers: [], items: () => [] }) } as unknown as AnyKind;
  const copies = Array.from({ length: 400 }, (_, i) => ({ m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -2 * 1.03 ** i], tint: [1, 1, 1] as const }));
  const one = item(0, { frame: 'site', offset: [0, 0, 0], turn: [0, 0, 0, 1] }, { shape: { mid: [0, 0, 0], half: [0.5, 0.5, 0.5], mats: [], of: { ask: 'tuft', parts: [] } }, copies } as never);
  expect(Math.max(...one.groups!.map(g => g.reachM)), 'a run is no wider than a few of its copies').toBeLessThan(8);
  const jobs = new Jobs({ size: 9, ahead: () => true, run: (_, job) => { asked.push(job); return new Promise(() => undefined); }, stop() {} }), index = new ItemIndex();
  index.put({ frame: 'site', level: 0, at: [0, 0, 0] }, kind, [one]);
  const now = { time: 0n, in: () => ({ eye: [0, 0, 0] as [number, number, number], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [number, number, number][], metres: 1 }) };
  new SolidGather(jobs, () => 'spread').show(new SolidSender(), { entries: index.all(), now, ahead: [], camera: { width: 480, height: 270 }, focalPx: 400, bands: visibleBands });
  expect(asked.sort()).toEqual(['cut0', 'cut1', 'cut2', 'cut3', 'cut4']);
});

it('keeps what the picture shows when there are more things than it can hold', () => {
  const kind = { ...laidKind('spread', { version: '1', scene: () => broken('Nothing is made here') }, { under: [], layers: [], items: () => [] }) } as unknown as AnyKind;
  const at = (n: number, offset: [number, number, number]) => item(n, { frame: 'site', offset, turn: [0, 0, 0, 1] }, { shape: { mid: [0, 0, 0], half: [0.5, 0.5, 0.5], mats: [], of: { ask: 'tuft', parts: [] } }, copies: [{ m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], tint: [1, 1, 1] }] } as never);
  const jobs = new Jobs({ size: 1, run: () => new Promise(() => undefined), stop() {} }), index = new ItemIndex(), sender = new SolidSender(), scene = new SolidScene();
  index.put({ frame: 'site', level: 0, at: [0, 0, 0] }, kind, [...Array.from({ length: 4200 }, (_, n) => at(n, [n % 70 / 10, Math.floor(n / 70) / 10, 5])), at(5000, [0, 0, -40])]);
  const now = { time: 0n, in: () => ({ eye: [0, 0, 0] as [number, number, number], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [number, number, number][], metres: 1 }) };
  new SolidGather(jobs, () => 'spread').show(sender, { entries: index.all(), now, ahead: [], camera: { width: 480, height: 270 }, focalPx: 400, bands: visibleBands });
  scene.apply(sender.take()!);
  expect(scene.items.size).toBe(4096);
  expect([...scene.items.keys()].some(key => key.endsWith('|5000'))).toBe(true);
});

it('gives the room for copies to the picture first, and lays nothing again for a second copy of the same bands', () => {
  const kind = { ...laidKind('spread', { version: '1', scene: () => broken('Nothing is made here') }, { under: [], layers: [], items: () => [] }) } as unknown as AnyKind;
  const copies = Array.from({ length: 5000 }, () => ({ m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], tint: [1, 1, 1] as const }));
  const at = (n: number, offset: [number, number, number]) => item(n, { frame: 'site', offset, turn: [0, 0, 0, 1] }, { shape: { mid: [0, 0, 0], half: [0.5, 0.5, 0.5], mats: [], of: { ask: 'tuft', parts: [] } }, copies } as never);
  const jobs = new Jobs({ size: 1, run: () => new Promise(() => undefined), stop() {} }), index = new ItemIndex(), sender = new SolidSender(), scene = new SolidScene();
  index.put({ frame: 'site', level: 0, at: [0, 0, 0] }, kind, [...Array.from({ length: 40 }, (_, n) => at(n, [n / 10, 0, 5])), ...Array.from({ length: 20 }, (_, n) => at(100 + n, [n / 10, 0, -40]))]);
  const now = { time: 0n, in: () => ({ eye: [0, 0, 0] as [number, number, number], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [number, number, number][], metres: 1 }) };
  const gather = new SolidGather(jobs, () => 'spread'), show = () => gather.show(sender, { entries: index.all(), now, ahead: [], camera: { width: 480, height: 270 }, focalPx: 400, bands: structuredClone(visibleBands) });
  show();
  scene.apply(sender.take()!);
  const laid = [...scene.items.keys()].map(key => Number(key.split('|').at(-1)));
  expect(laid.filter(n => n >= 100)).toHaveLength(20);
  expect(laid.length).toBeLessThan(60);
  expect(gather.numbers).toMatchObject({ asked: 300_000, dropped: 0 });
  show();
  expect(sender.take()?.items ?? []).toHaveLength(0);
});

it('thins small plants by their size on the picture when all have no room, and leaves out no bed of them', () => {
  const kind = WORLD_KINDS.find(k => k.id === 'herb')!, index = new ItemIndex(), across = 20, blocks = 25;
  const beds = Array.from({ length: 80 }, (_, n) => bed(n, 'daisy', { frame: 'site', offset: [n % 8 * 10 - 35, 6 + Math.floor(n / 8) * 10, 0], turn: [0, 0, 0, 1] }, Array.from({ length: blocks }, (_, b) =>
    Array.from({ length: 100 }, (_, i) => ({ at: [b % 5 * 2 + i % 10 / 5 - 5, Math.floor(b / 5) * 2 + Math.floor(i / 10) / 5 - 5, 0] as [number, number, number], turn: [0, 0, 0, 1] as [number, number, number, number], size: 1, form: 0, own: 0.5 }))), 200)!);
  index.put({ frame: 'site', level: 0, at: [0, 0, 0] }, kind, beds);
  const jobs = new Jobs({ size: 1, run: () => new Promise(() => undefined), stop() {} }), sender = new SolidSender(), scene = new SolidScene(), gather = new SolidGather(jobs, sourceOfKind);
  const eye: [number, number, number] = [0, 0, 1.7], now = { time: 0n, in: () => ({ eye, axes: [[1, 0, 0], [0, 0, 1], [0, -1, 0]] as [number, number, number][], metres: 1 }) };
  const show = () => gather.show(sender, { entries: index.all(), now, ahead: [], camera: { width: 800, height: 500 }, focalPx: 750, bands: visibleBands });
  show();
  scene.apply(sender.take()!);
  const { asked, placed, dropped, leastPx } = gather.numbers;
  expect(asked).toBe(80 * blocks * 100);
  expect(dropped).toBe(0);
  expect(placed).toBeLessThanOrEqual(120_000);
  expect(leastPx).toBeGreaterThan(across / 4);
  const count = (n: number) => { const item = [...scene.items].find(([key]) => key.endsWith('|' + n)); return item ? item[1].placed.length / INSTANCE_WORDS : 0; };
  const fullest = (n: number) => {
    const { placed } = [...scene.items].find(([key]) => key.endsWith('|' + n))![1], blocks = new Map<string, number>();
    for (let i = 0; i < placed.length; i += INSTANCE_WORDS) { const at = [0, 1].map(k => Math.floor((placed[i + 28 + k]! - k + 1e-3) / 2)).join(); blocks.set(at, (blocks.get(at) ?? 0) + 1); }
    return Math.max(...blocks.values());
  };
  expect(fullest(3), 'a part of the bed at the feet that is in the picture').toBeGreaterThan(fullest(75));
  expect(count(75), 'a far bed in the picture').toBeGreaterThan(20);
  show();
  expect(sender.take()?.items ?? [], 'a standing eye').toHaveLength(0);
});

it('chooses the leaves of a near tree bunch by bunch and its trunk beside the eye, not from the ball about the whole tree', () => {
  const kind = WORLD_KINDS.find(k => k.id === 'tree')!, index = new ItemIndex(), tree = scenes[0]!.items[0]!, tallM = kind.heightM!(tree.data);
  index.put({ frame: 'site', level: 0, at: [0, 0, 0] }, kind, [tree]);
  const jobs = new Jobs({ size: 1, run: () => new Promise(() => undefined), stop() {} }), sender = new SolidSender(), scene = new SolidScene();
  const eye: [number, number, number] = [0, -0.9 * tallM, 2], now = { time: 0n, in: () => ({ eye, axes: [[1, 0, 0], [0, 0, 1], [0, 1, 0]].map(a => a.map(x => x)) as [number, number, number][], metres: 1 }) };
  new SolidGather(jobs, sourceOfKind).show(sender, { entries: index.all(), now, ahead: [], camera: { width: 1920, height: 1080 }, focalPx: 1500, bands: visibleBands });
  scene.apply(sender.take()!);
  const [solid] = scene.items.values(), rows = Array.from({ length: solid!.placed.length / INSTANCE_WORDS }, (_, i) => solid!.placed.subarray(i * INSTANCE_WORDS + 28, i * INSTANCE_WORDS + 32));
  const away = rows.map(([x, y, z, r]) => Math.hypot(x! - eye[0], y! - eye[1], z! - eye[2]) - r!);
  expect(away[0]).toBeGreaterThan(0.6 * tallM);
  expect(Math.max(...away.slice(1, -1)) - Math.min(...away.slice(1, -1))).toBeGreaterThan(0.1 * tallM);
});

it('draws of a mesh no more corners than the level asks for', () => {
  const wood = WORLD_KINDS.find(k => k.id === 'far-wood')!, [, , coarse, , fine] = wood.levels, facts = new Map([['made', { index: 3612, corners: 0, bytes: 0 }]]);
  expect([coarse, fine].map(level => cornersOf({ key: 'made', corners: level!.corners! }, facts))).toEqual([252, 3612]);
  expect(cornersOf({ key: 'made', corners: 0 }, facts)).toBe(3612);
});

it('asks first for what is off by most pixels: the fine form of a flower at the feet before the first form of one far off', () => {
  const kind = WORLD_KINDS.find(k => k.id === 'herb')!, index = new ItemIndex(), asked: { job: string; data: string; px: number }[] = [];
  const at = (n: number, plant: 'heliconia' | 'ginger', awayM: number) => bed(n, plant, { frame: 'site', offset: [0, 0, -awayM], turn: [0, 0, 0, 1] }, [[{ at: [0, 0, 0], turn: [0, 0, 0, 1], size: 1, form: 0, own: 0.5 }], [{ at: [0.4, 0, 0], turn: [0, 0, 0, 1], size: 1, form: 1, own: 0.5 }]], 60)!;
  index.put({ frame: 'site', level: 0, at: [0, 0, 0] }, kind, [at(0, 'heliconia', 2.5), at(1, 'ginger', 50)]);
  const jobs = new Jobs({ size: 1, run: () => new Promise(() => undefined), stop() {} }), ask = jobs.ask.bind(jobs);
  jobs.ask = (source, job, data, px, ...rest) => { asked.push({ job, data: JSON.stringify(data), px }); return ask(source, job, data, px, ...rest); };
  const now = { time: 0n, in: () => ({ eye: [0, 0, 0] as [number, number, number], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [number, number, number][], metres: 1 }) };
  new SolidGather(jobs, sourceOfKind).show(new SolidSender(), { entries: index.all(), now, ahead: [], camera: { width: 480, height: 300 }, focalPx: 370, bands: visibleBands });
  const most = (plant: string, job: RegExp) => Math.max(...asked.filter(a => a.data.includes(plant) && job.test(a.job)).map(a => a.px));
  expect(most('heliconia', /mesh[34]/)).toBeGreaterThan(most('ginger', /./));
  expect(most('ginger', /./)).toBeGreaterThan(0);
});
