import { expect, it } from 'vitest';
import { params, sources } from '../../../../../../src/makers/cosmos/galaxy/physics/data/params';

it('keeps G2 priors traceable and flags assumptions as soft', () => {
  const keys = new Set<string>();
  for (const doc of sources) {
    expect(doc.schema).toBe('almagest-physics-v1');
    for (const [key, p] of Object.entries(doc.params)) {
      expect(keys.has(key)).toBe(false);
      keys.add(key);
      expect(p.source).toMatch(/arXiv:|astro-ph|\d{4}ARA/);
      expect(p.unit.length).toBeGreaterThan(0);
      expect(p.value).toBeDefined();
      expect(['FT', 'Abs', 'derived', 'UNV', 'c']).toContain(p.prov);
      expect(['UNV', 'c'].includes(p.prov) ? ['soft'] : ['hard', 'soft']).toContain(p.gate);
    }
  }
  expect(Object.isFrozen(params.xgassHI[0])).toBe(true);
});
