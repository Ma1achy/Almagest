import { describe, expect, it } from 'vitest';
import { onSite } from '../../../src/engine/scene';
import { redDeer, someDeer } from '../../../src/kinds/red-deer/index';
import { posed } from './pose';

const place = onSite(0, [0, 0, 0], 0).place;
describe('a red deer', () => {
  it('stands on the ground and inside its reach all through its round', () => {
    const id = 'hind'; for (let k = 0; k < 7; k++) {
      const item = someDeer(1, place, id, k / 7), c = posed(redDeer, { ...item, pieces: [{ number: 0 }], groups: undefined }, 2, 1, 1200)[0]!;
      const z = c.map(x => x.p[2]), g = item.groups![0]!, far = Math.max(...c.map(x => Math.hypot(...x.p.map((v, i) => v - g.at[i]!)))); expect(Math.min(...z), `${id} ${k}`).toBeGreaterThan(-0.03); expect(Math.min(...z), `${id} ${k}`).toBeLessThan(0.03); expect(far).toBeLessThan(g.reachM);
    }
  }, 300_000);
});
