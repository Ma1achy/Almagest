import { expect, it } from 'vitest';
import { cosmicInstantAt, momentAtCosmicGyr, momentAtEtaMpc } from '../../../../src/universe/ages/cosmic-time';
import { NONE, oldestStar } from '../../../../src/universe/common';
import { COSMIC_MIN_GYR, lawsAt, litNowAt, nowAt } from '../../../../src/universe/time/now';
import { valueOf } from '../../names/value';

it('limits stellar ages by the physical clock before the recipe slider minimum', () => {
  const time = momentAtCosmicGyr(.28);
  const laws = lawsAt(NONE, valueOf(nowAt(NONE, time)));
  expect(oldestStar(laws)).toBeCloseTo(.08, 3);
});

it('keeps continuous light travel before the catalogue opens and withholds stars there', () => {
  const time = momentAtCosmicGyr(COSMIC_MIN_GYR / 2);
  const light = valueOf(cosmicInstantAt(time));
  expect(valueOf(cosmicInstantAt(valueOf(momentAtEtaMpc(light.etaMpc)))).cosmicGyr).toBeCloseTo(light.cosmicGyr, 10);
  expect(nowAt(NONE, time)).toMatchObject({ ok: false, error: { kind: 'beyond-law' } });
  expect(litNowAt(NONE, time)).toMatchObject({ ok: false, error: { kind: 'before-first-stars' } });
});
