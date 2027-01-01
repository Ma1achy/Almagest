import { expect, it, vi } from 'vitest';
import { Passing } from '../../../../../src/engine/run/level/passing';
import { BodyPrograms, CloudShares, bodiesHeld } from '../../../../../src/engine/render/picture/bodies';
import type { BodyShaderPart } from '../../../../../src/engine/render/picture/contract';

const part = (id: string, hookId: number): BodyShaderPart & { space: 'body' } => ({ id, space: 'body', hookId, modules: [], spanFn: '', goFn: '', beginFn: '', readingFn: '' });
const sea = { ...part('sea', 3), cloudless: part('sea without clouds', 3) }, air = { ...part('air', 2), cloudless: part('air without clouds', 2) }, giant = part('giant', 4), offered = [sea, giant, air];
const ids = (parts: readonly BodyShaderPart[] | undefined) => parts?.map(({ id }) => id).join();

function programs() {
  const asked: { ids: string; done(made?: string): void }[] = [], changed = vi.fn();
  const all = new BodyPrograms<string>(parts => new Promise(go => { asked.push({ ids: ids(parts)!, done: made => { go(made); } }); }));
  const ask = (...bodies: BodyShaderPart[][]) => { all.ask(bodies, changed); return asked.map(one => one.ids); };
  const drawn = (...parts: BodyShaderPart[]) => ids(all.drawn([{ frame: 1, parts }])[0]?.program.parts);
  return { all, asked, changed, ask, drawn };
}

it('gives each body the parts that it holds, in the order of the page', () => {
  expect(bodiesHeld(offered, [{ hookId: 2, frame: 5 }, { hookId: 4, frame: 7 }, { hookId: 1, frame: 0 }, { hookId: 3, frame: 5 }]).map(({ frame, parts }) => [frame, ids(parts)])).toEqual([[5, 'sea,air'], [7, 'giant']]);
});

it('draws a world without its clouds until the program with them stands', async () => {
  const { all, asked, changed, ask, drawn } = programs();
  expect(ask([sea, air])).toEqual(['sea without clouds,air without clouds', 'sea,air']);
  expect(drawn(sea, air)).toBeUndefined();
  asked[0]!.done('bare');
  await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  expect(drawn(sea, air)).toBe('sea without clouds,air without clouds');
  expect(all.late([{ frame: 1, parts: [sea, air] }])).toEqual(['sea: its program is being made', 'air: its program is being made']);
  asked[1]!.done('whole');
  await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
  expect(drawn(sea, air)).toBe('sea,air');
  expect(all.late([{ frame: 1, parts: [sea, air] }])).toEqual([]);
  expect(ask([sea, air], [air])).toHaveLength(2);
});

it('makes no program of another body anew for one that comes into sight', async () => {
  const { asked, changed, ask, drawn } = programs();
  ask([giant]);
  asked[0]!.done('giant');
  await vi.waitFor(() => expect(changed).toHaveBeenCalled());
  expect(ask([giant], [air])).toEqual(['giant', 'air without clouds', 'air']);
  expect(drawn(giant)).toBe('giant');
});

it('keeps the plainer program of a world whose full one the device refuses, asks for it once only and says so', async () => {
  const { all, asked, changed, ask, drawn } = programs();
  ask([air]);
  asked[0]!.done('bare');
  asked[1]!.done();
  await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
  expect(ask([air])).toHaveLength(2);
  expect(drawn(air)).toBe('air without clouds');
  expect(all.late([{ frame: 1, parts: [air] }])).toEqual(['air: the device refused its program']);
});

it('lets clouds pass in where their program stood later than their world, and has them at once where it stood first', () => {
  const clouds = new CloudShares(), passing = new Passing(10), at = (nowS: number, whole: boolean) => { clouds.step([{ id: 'late', whole }, { id: 'early', whole: true }], passing.frame(nowS)); return clouds.of('late'); };
  expect(at(10, false)).toBe(0);
  const shares = Array.from({ length: 8 }, (_, i) => at(10.1 + 0.05 * i, true));
  expect(shares[0]).toBeGreaterThan(0);
  expect(shares[0]).toBeLessThan(0.3);
  expect(shares).toEqual([...shares].sort((a, b) => a - b));
  expect(passing.untilS).toBeGreaterThan(10.1);
  expect(at(11, true)).toBe(1);
  expect(clouds.of('early')).toBe(1);
  expect(clouds.step([{ id: 'late', whole: true }], undefined)).toBe('1');
});
