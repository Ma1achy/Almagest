import { expect, it } from 'vitest';
import designs from './design.reference.json';
import { differs, starts, VIEWS } from './check';

it('sees a view that is another', () => { const v = { eye: [0, 0.4045084971874736], of: 'a' }; expect(differs(v, { eye: [0, 0.40450849718747367], of: 'a' })).toEqual([]); expect(differs(v, { eye: [0, 0.4045085], of: 'a' })).toHaveLength(1); expect(differs(v, { eye: [0], of: 'b' })).toHaveLength(2); });

it('begins the view ranges at the first maker and gives each range one file', () => {
  for (const id of Object.keys(designs)) expect(VIEWS.filter(v => v.id === id && !v.cam), id).toHaveLength(1);
  expect(starts).toContain(0);
  expect(new Set(starts).size).toBe(starts.length);
  for (const start of starts) expect(start).toBeGreaterThanOrEqual(0);
});
