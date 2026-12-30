import { expect, it } from 'vitest';
import { parse, wordsOf } from '../../../../src/ui/verbs.mjs';
import { settings } from '../../../../tools/cli/session/driver.mjs';
import { bareTwin } from '../../../../tools/cli/twin/page.mjs';

const galaxy = '10/273/448/247/0';

it('reads five catalogue finders through the twin and flies to a returned nebula', async () => {
  const twin = await bareTwin({ size: '64x48', seed: '1' }, settings.define);
  try {
    let nebula;
    for (const kind of ['planetary nebula', 'remnant', 'glowing region', 'cloud', 'cluster']) {
      const result = await twin.run(parse(['find', kind, 'near', galaxy, '--within', '100000', '--budget', '10', '--n', '1']));
      expect(result.covered).toMatchObject({ galaxy, radiusPc: 100000, budget: 10 });
      expect(result.matches).toHaveLength(1);
      const [match] = result.matches;
      expect(match).toMatchObject({ address: expect.stringContaining(galaxy + '>'), dateS: 0, distancePc: expect.any(Number), why: expect.any(String) });
      expect(match.distancePc).toBeLessThanOrEqual(result.covered.radiusPc);
      if (kind === 'planetary nebula') nebula = match;
    }
    const reached = await twin.run(parse([...wordsOf(nebula.go), '--arrive', '--within', '120']));
    expect(reached).toMatchObject({ address: nebula.address, moment: '0' });
    await expect(twin.run(parse(['find', 'star-life', 'near', galaxy, '--within', '10', '--budget', '1'])))
      .rejects.toThrow(/off in this universe/);
  } finally {
    await twin.close();
  }
}, 240_000);
