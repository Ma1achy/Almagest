import { expect, it } from 'vitest';
import { onSite } from '../../../src/engine/scene';
import { KINDS } from '../../../src/kinds/index';
import { redDeer, someDeer } from '../../../src/kinds/red-deer/index';
import { isSlow, oldFreeTests } from './free';
import { posed } from './pose';

oldFreeTests(KINDS.filter(isSlow), true);
const place = onSite(0, [0, 0, 0], 0).place;
it('stag and calf stand on the ground all through their round', () => {
  for (const id of ['stag', 'calf'] as const) for (let k = 0; k < 13; k++) { const item = someDeer(1, place, id, k / 13), z = posed(redDeer, { ...item, pieces: [{ number: 0 }], groups: undefined }, 2, 1, 1200)[0]!.map(x => x.p[2]); expect(Math.min(...z), `${id} ${k}`).toBeGreaterThan(-0.03); expect(Math.min(...z), `${id} ${k}`).toBeLessThan(0.03); }
}, 300_000);
