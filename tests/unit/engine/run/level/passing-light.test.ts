import { expect, it } from 'vitest';
import { CloudShares } from '../../../../../src/engine/render/picture/bodies';
import type { VolumeBoundRecord } from '../../../../../src/engine/render/volume/march/layout';
import { Arrival } from '../../../../../src/engine/run/level/gives-way';
import { Passing } from '../../../../../src/engine/run/level/passing';
import { skyTurns } from '../../../../../src/kinds/land/weather/sky/turns';

const sky = (words: number) => ({ extras: [124, words, 64, 0, 0].map(length => new Float32Array(length)) }) as unknown as VolumeBoundRecord;
const first = sky(1e6), next = sky(1e6);

// source: what the keys of the light are made of: the share of an air, which skies lie there and how far one has turned, and the share of the clouds of a program
function states(everyS: number, from: (picture: number) => string | undefined, pictures: number) {
  const passing = new Passing(), air = new Arrival(), turns = skyTurns(), clouds = new CloudShares(), seen: string[] = [];
  for (let i = 0; i < pictures; i++) {
    const comes = i >= 4, { ofLight } = passing.frame(1 + i * everyS, from(i)), { volumes, share } = turns.of('a', comes ? next : first, ofLight, false);
    seen.push([air.step(comes, ofLight), volumes.length, volumes[0]!.extras![1] === next.extras![1], share, clouds.step([{ id: 'a', whole: comes }], passing)].join());
  }
  return { seen, changes: seen.filter((one, i) => i && one !== seen[i - 1]).length };
}

it('renews the light once for an air, a sky and a program that come while the eye stands, in quick and in slow pictures', () => {
  for (const everyS of [1 / 60, 0.1, 0.8]) {
    const { seen, changes } = states(everyS, () => 'here', 60);
    expect([seen[3], seen.at(-1)]).toEqual(['0,1,false,1,0', '1,1,true,1,1']);
    expect(changes).toBe(1);
  }
});

it('renews it once as well where the eye moves and two pictures in a row stood longer than the passing', () => {
  expect(states(0.5, String, 20).changes).toBe(1);
});

it('lets them come in step by step where the eye moves in quick pictures, and ends at once when it stands', () => {
  const quick = states(1 / 60, String, 60);
  expect(quick.changes).toBeGreaterThan(20);
  expect(quick.seen.at(-1)).toMatch(/^1,1,true,1,1$/);
  const stops = states(1 / 60, i => i < 10 ? String(i) : 'here', 60);
  expect(stops.seen[10]).not.toMatch(/^1,/);
  expect(stops.seen[11]).toMatch(/^1,.*,1,1$/);
});

it('shows each step after a single picture that stood long', () => {
  const passing = new Passing();
  for (const nowS of [1, 1.02, 1.04]) passing.frame(nowS, String(nowS));
  expect(passing.frame(2, 'b').ofLight).toBe(passing);
  expect(passing.frame(2.02, 'c').ofLight).toBe(passing);
});
