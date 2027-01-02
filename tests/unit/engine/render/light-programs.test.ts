import { expect, it } from 'vitest';
import { bodiesHeld } from '../../../../src/engine/render/picture/bodies';
import { bodyParts, lightProgramOf, lightPrograms } from './light-programs';

it('lists a program for whatever the hosts of the page put together, and none for what they never do', async () => {
  const names = Object.keys(await lightPrograms());
  for (const sky of ['clouded', 'steamy', 'cloudless'] as const) {
    const parts = await bodyParts(sky);
    expect(parts.length, 'Open every host that gives light around bodies').toBeGreaterThan(8);
    for (let held = 1; held < 1 << parts.length; held += 7) {
      const some = bodiesHeld(parts, parts.filter((_, i) => held >> i & 1).map(({ hookId }) => ({ hookId, frame: 1 })))[0]!.parts, name = await lightProgramOf(some);
      expect(names, some.map(({ id }) => id).join()).toContain(name);
    }
    expect(await lightProgramOf([...parts].reverse()), 'Refuse an order that the page never has').toBeUndefined();
  }
  const [clouded, clear] = [await bodyParts('clouded'), await bodyParts('cloudless')], air = ({ id }: { id: string }) => id.startsWith('air'), water = ({ id }: { id: string }) => id.startsWith('waters');
  expect(await lightProgramOf([clear.find(water)!, clouded.find(air)!]), 'Refuse two skies in one program').toBeUndefined();
  expect(await lightProgramOf(clouded.filter(p => air(p) || water(p)))).toBe('light-compose-water-air');
});
