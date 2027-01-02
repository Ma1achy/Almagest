import { expect, it } from 'vitest';
import { parse } from '../../../src/ui/verbs.mjs';
import { handCount } from '../../../src/engine/run/jobs/crew';
import { twinCores } from './page.mjs';

it('opens a twin with exactly the requested maker count', () => {
  for (let n = 1; n <= 6; n++) {
    const { flags } = parse(['open', '--on', 'twin', '--hands', String(n)]);
    expect(handCount(twinCores(flags), false)).toBe(n);
  }
  expect(() => parse(['open', '--hands', '0'])).toThrow(/hands/);
  expect(() => parse(['open', '--on', 'chip', '--hands', '4'])).toThrow(/twin/);
});
