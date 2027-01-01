import { expect, it } from 'vitest';
import { ARRIVES_S, Passing } from '../../../../../src/engine/run/level/passing';
import { Comings } from '../../../../../src/engine/run/level/comings';

const FRAME_S = 1 / 60, MOST = FRAME_S / ARRIVES_S + 1e-9;
const all = (...keys: string[]) => new Map(keys.map(key => [key, key]));

function world() {
  const comings = new Comings<string>();
  let nowS = 100;
  return { comings, look(items: ReadonlyMap<string, string>, { late = [] as string[], passes = true, stepS = FRAME_S } = {}) {
    const drawn = comings.drawn(items);
    const opens = ![...comings.standing()].length;
    comings.step([...drawn].filter(([key]) => !late.includes(key)), () => opens, passes, new Passing(nowS += stepS));
    return new Map([...drawn.keys()].map(key => { const [begins, ends] = comings.shows(key); return [key, ends - begins] as const; }));
  } };
}
const change = (a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>) => Math.max(...[...a.keys(), ...b.keys()].map(key => Math.abs((a.get(key) ?? 0) - (b.get(key) ?? 0))));

it('shows at once what is there when a world opens, and nothing of it changes', () => {
  const { look, comings } = world();
  expect([...look(all('oak', 'deer')).values()]).toEqual([1, 1]);
  expect(comings.moving).toBe(false);
});

it('lets things come, go and turn back with no more than a frame of the arrival at once', () => {
  const { look, comings } = world();
  let was = look(all('oak'));
  for (let i = 0; i < 200; i++) {
    const items = i < 40 ? all('oak', 'crag', 'deer') : i < 50 ? all('oak', 'deer') : i < 90 ? all('oak', 'crag', 'deer') : i < 130 ? all('deer') : new Map<string, string>();
    const now = look(items);
    expect(change(was, now), `frame ${i}`).toBeLessThanOrEqual(MOST);
    was = now;
  }
  expect(was.size).toBe(0);
  expect(comings.moving).toBe(false);
});

it('counts the time of a thing from the frame in which it can be drawn', () => {
  const { look } = world();
  look(all('oak'));
  for (let i = 0; i < 100; i++) expect(look(all('oak', 'crag'), { late: ['crag'] }).get('crag')).toBe(0);
  expect(look(all('oak', 'crag')).get('crag')).toBeLessThanOrEqual(MOST);
});

it('takes a slow frame for a quarter of an arrival at the most', () => {
  const { look } = world();
  look(all('oak'));
  look(all('oak', 'crag'));
  expect(look(all('oak', 'crag'), { stepS: 5 }).get('crag')).toBeLessThan(.3);
});

it('hides and shows at once while the shaders that pass are on their way', () => {
  const { look } = world();
  look(all('oak'), { passes: false });
  expect(look(all('crag'), { passes: false }).get('crag')).toBe(1);
  expect([...look(all('crag'), { passes: false }).keys()]).toEqual(['crag']);
});
