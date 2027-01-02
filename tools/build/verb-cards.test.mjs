import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { plugs } from '../../src/generated/verb-cards.gen.mjs';
import { readPlugs } from '../../src/session/plug/read.mjs';
import { buildVerbSystem, wordsOf } from '../../src/ui/verb-parse.dev.mjs';
import { written } from './verb-cards.mjs';

it('ships the current CLI verb catalogue', async () => {
  const file = new URL('../../src/generated/verb-cards.gen.mjs', import.meta.url);
  expect(readFileSync(file, 'utf8') === await written(), 'Run node tools/build/verb-cards.mjs').toBe(true);
});

it('keeps the help, examples and argument checks from the source cards', async () => {
  const live = buildVerbSystem(await readPlugs());
  const cli = buildVerbSystem(plugs);
  expect(cli.verbs).toEqual(live.verbs);
  expect(cli.notOnBare).toEqual(live.notOnBare);
  for (const [example] of Object.values(live.onBare)) {
    const args = wordsOf(example);
    expect(cli.parse(args)).toEqual(live.parse(args));
  }
  expect(() => cli.parse(['read', '--offset', '2'])).toThrow('Use read --file FILE');
});
