import { afterEach, expect, it, vi } from 'vitest';
import { twoSuns } from '../../../../../src/engine/simulate/worlds/scene';
import { placed, systemFrame } from '../../../../../src/session/star-systems/scene';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { Jobs, jobKey } from '../../../../../src/engine/run/jobs/queue';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';
import { Placer, placing, type NearGround } from '../../../../../src/engine/run/things/place';
import { mapSizes } from '../../../../../src/engine/run/level/visible';
import { bookOf, showBook, type RingBook } from '../../../../../src/kinds/cosmos/ring/book';
import { halves, LOOK, ringLevels } from '../../../../../src/kinds/cosmos/ring/table';
import { template } from '../../../../../src/kinds/shared/template';
import { NearGroups } from '../../../../../src/engine/render/points/stellar/groups.gpu';
import { NearRows } from '../../../../../src/makers/cosmos/galaxy/subsystems/near/limit';
import { NearWord } from '../../../../../src/makers/cosmos/galaxy/subsystems/near/view';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, Word } from '../../../../../src/makers/cosmos/galaxy/types';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { makeSystem } from '../../../../../src/universe/systems/make';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const later = () => new Promise(r => setTimeout(r, 5));

function ground(frame: string, distanceM: number): NearGround {
  return { frame, body: frame, seed: 1, radiusM: 1000, gravity: 1, eyeM: [distanceM, 0, 0] };
}

function placedKind(layers: number) {
  return { ...template, reachM: () => 1, place: {
    layers: Array.from({ length: layers }, () => ({ cellM: 5000, reachM: 5000 })), items: () => [],
  } } as AnyKind;
}

it('holds first placements until the cells answer, including a refusal, with no arrival fade', async () => {
  const index = new ItemIndex(), p = new Placer(index), kinds = [placedKind(2)], failed = vi.fn();
  let calls = 0;
  const jobs = new Jobs({ size: 2, stop() {}, async run() {
    if (calls++) throw new Error('bad cell');
    return { items: [{ n: 1 }] };
  } }, failed);
  const update = () => p.update(kinds, [ground('world', 1001)], () => ({}), () => jobs, placing(kinds), 12, 400);
  update();
  expect(p.holding).toBe(true);
  await later();
  update();
  expect(p.holding).toBe(false);
  expect(failed).toHaveBeenCalledOnce();
  expect([...index.all()].map(e => e.came)).toEqual([-Infinity]);
  expect([...index.all()].map(e => e.groundSeed)).toEqual([ground('world', 1001).seed]);
});

it('keeps the larger ground cells under pressure and lets a near tie change places only after zooming in', () => {
  const index = new ItemIndex(), p = new Placer(index), kind = placedKind(1501);
  const jobs = new Jobs({ size: 1, stop() {}, async run() { throw new Error('unexpected job'); } });
  const asked = new Set<string>();
  vi.spyOn(jobs, 'ask').mockImplementation((source, job, data) => { const key = jobKey(source, job, data); asked.add(key); return key; });
  vi.spyOn(jobs, 'take').mockImplementation(() => asked.size ? [...asked].map(key => { asked.delete(key); return { key, made: { items: [] } as never }; }) : []);
  const update = (aM: number, bM: number, focalPx: number) => {
    for (let look = 0; look < 2; look++) p.update([kind], [ground('a', aM), ground('b', bM)], () => ({}), () => jobs, placing([kind]), 12, focalPx);
  };
  const full = (frame: string) => kind.place!.layers.every((_, layer) => p.filled(kind, layer, frame).length === 1);
  update(5000, 1001, 400);
  expect(p.omitted).toBe(2);
  expect(full('b')).toBe(true);
  update(3900, 4000, 20);
  expect(full('b')).toBe(true);
  update(3900, 4000, 100);
  expect(full('a')).toBe(true);
  expect(full('b')).toBe(false);
});

it('keeps a coarse sheet on demotion and never gives a new sphere its namesake’s shadow', () => {
  const values = new Float32Array(8 * LOOK).map((_, i) => Math.floor(i / LOOK));
  const row = ringLevels(halves(values, 8, LOOK), 2);
  expect([row[0], row[LOOK], row[2 * LOOK]]).toEqual([1.5, 5.5, 3.5]);
  const a = twoSuns().spheres[2]!, b = twoSuns().spheres[2]!, book = {} as RingBook;
  showBook(a, book); expect(bookOf(a)).toBe(book); expect(bookOf(b)).toBeUndefined();
  showBook(a, null); expect(bookOf(a)).toBeUndefined();
});

it('gives every world its ground and its air, however many are as near', () => {
  const system = makeSystem({ seed: 5, mass: 1, age: 4.6, metals: 0 });
  const rock = system.bodies.find(b => b.kind !== 'star' && b.orbit)!;
  const suns = system.bodies.filter(b => b.kind === 'star');
  const frame = systemFrame(system, sceneFrame(1), [0, 0, 0]);
  const centre = placed(system, frame, 0n, null, 32).spheres.find(b => b.id === rock.id)!.position;
  const eye: [number, number, number] = [centre[0] + 1e8, centre[1], centre[2]];
  const rocks = [10, 9.9, 9].map((size, i) => ({ ...rock, make: 'rock' as const, id: 'rock' + i, air: 1000, radius: size * 1e5, ring: undefined }));
  const scene = placed({ ...system, bodies: [...suns, ...rocks] }, frame, 0n, eye, 16, undefined, { focalPx: 1000, before: [] });
  expect(scene).toMatchObject({ omittedGrounds: 0, omittedAir: 0 });
  for (const field of ['air', 'land'] as const) {
    expect(scene.spheres.filter(s => s[field]).map(s => s.id).sort()).toEqual(['rock0', 'rock1', 'rock2']);
  }
});

it('holds each region map size across a tie and keeps the last coarse map below its entry threshold', () => {
  const sizes = [{ n: 128, px: 20, count: 1 }, { n: 64, px: 3, count: 1 }];
  const pick = (radii: number[]) => mapSizes(sizes, [0, 1, 2], i => ({
    key: String(i), radiusPx: radii[i]!, held: [128, 64, 0][i]!,
  }));
  const tie = pick([21, 21.2, 21.3]);
  expect([...tie.want]).toEqual([[0, 128], [1, 64]]);
  expect(tie.omitted).toBe(1);
  expect([...pick([21, 21.2, 22]).want]).toEqual([[2, 128], [1, 64]]);
  expect([...pick([21, 2.9, 3.1]).want]).toEqual([[0, 128], [1, 64]]);
});

it('keeps the brightest apparent stars across field and group rows, with a margin at the limit', () => {
  const previous = new Set<number>();
  function list(challenger: number) {
    const rows = new NearRows(2, previous, [0, 0, 0], d => d ** 2);
    const star = (id: number, distance: number, light: number, fraction = 1) => {
      const record = new Float32Array(STRIDE), words = new Uint32Array(record.buffer);
      record[0] = distance;
      words[Word.seed_id] = id;
      rows.put(words, 0, light, fraction);
    };
    star(1, 4, 8);
    star(2, 1, 1);
    rows.startField();
    star(3, 1, challenger);
    star(4, 1, 10, .01);
    star(5, 1, 4, .5);
    const { records, count, omitted } = rows.finish();
    const words = new Uint32Array(records.buffer);
    expect({ count, omitted }).toEqual({ count: 2, omitted: 3 });
    expect(records[STRIDE + NearWord.lum1e6LsunR]).toBe(4);
    expect(records[STRIDE + NearWord.fraction]).toBe(.5);
    expect(rows.lost).toBeCloseTo(8.1 + (rows.older === 2 ? 1 : challenger));
    return [words[Word.seed_id], words[STRIDE + Word.seed_id], rows.older];
  }
  expect(list(.9)).toEqual([2, 5, 1]);
  expect(list(1.01)).toEqual([2, 5, 1]);
  expect(list(1.1)).toEqual([3, 5, 2]);
});

it('marks another near-star cone as new even at the same distance and count', () => {
  const groups = new NearGroups();
  const eye = [0, 0, 0], view = { eye, ahead: [1, 0, 0], limit: 11, half: .03 };
  const deliver = (ahead: number[]) => {
    Object.assign(groups, { input: { reach: 1 }, fresh: { view: { ...view, ahead, half: .09 }, count: 1, records: new Float32Array(16), limit: 11 } });
    groups.update({ ...view, ahead }, false);
    return groups.key;
  };
  const first = deliver(view.ahead);
  expect(first).not.toBe('');
  expect(deliver([0, 0, 1])).not.toBe(first);
});

it('waits on the first list of stars, then wakes the renderer for the worker answer', () => {
  const ready = vi.fn(), groups = new NearGroups(undefined, undefined, 0, ready);
  Object.assign(groups, { input: { reach: 1 } });
  let deliver!: (data: unknown) => void;
  class Stand {
    onmessage!: (e: { data: unknown }) => void;
    constructor() { deliver = data => this.onmessage({ data }); }
    postMessage() {}
    terminate() {}
  }
  vi.stubGlobal('Worker', Stand);
  const view = { eye: [0, 0, 0], ahead: [1, 0, 0], limit: 11, half: .03 };
  groups.update(view, false);
  expect(groups.holding).toBe(true);
  deliver({ count: 1, records: new Float32Array(16), limit: 11, deep: 11, omitted: 2 });
  expect(ready).toHaveBeenCalledTimes(1);
  groups.update(view, false); expect(groups.holding).toBe(false); expect(groups.omitted).toBe(2);
  groups.destroy();
});
