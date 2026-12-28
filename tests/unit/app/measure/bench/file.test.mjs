import { expect, it } from 'vitest';
import { routeCosts } from '../../../../../tools/cli/profile/bench.mjs';
import { pageWords } from '../../../../../src/ui/agent/verbs.dev.mjs';
import { compact } from '../../../../../tools/cli/artifacts.mjs';
import { benchFile } from '../../../../../src/app/measure/routes/file.dev';

it('sends a large comparison a row at a time and validates the full set before measuring', async () => {
  const rows = Array.from({ length: 16 }, () => ({ place: 'galaxy', runs: Array(500).fill({ pageMs: 12 }) }));
  const run = async ask => {
    expect(pageWords(ask).every(word => word.length < 65536)).toBe(true);
    expect(ask.args.slice(1).map(row => JSON.parse(row))).toEqual(rows);
    const file = await benchFile({ request: { ...ask, seed: 4 } });
    expect(file.error.say).toContain('benchmark universe');
    return { rows };
  };
  const result = await routeCosts({ run }, { name: 'bench', args: ['all'], flags: { against: 'old.json' }, baseline: JSON.stringify({ rows }) });
  expect(result.rows).toHaveLength(16);
  expect((await compact({ name: 'bench', flags: {} }, { routes: ['all'] })).data.routes).toEqual(['all']);
});
