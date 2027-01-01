import { expect, it } from 'vitest';
import { parse } from '../../../src/ui/verbs.mjs';
import { settings } from '../session/driver.mjs';
import { bareTwin } from './page.mjs';

// source: offered.gen.json holds neither this galaxy nor its stars; seed 1, a sea world of 287 K with a globe and a frozen one of 253 K without
const GALAXY = '10/337/320/248/0', WORLDS = [['with a globe', '10/0/-1/0/3>B7'], ['without a globe', '11/1/-2/0/30>A3']];
// source: ESTIMATE, the first sounds, airs and near pages come within these seconds of the first ground
const AFTER_MS = 2000, MOST_MS = 20_000;

it.each(WORLDS)('makes no part of an unlisted world %s twice while it is reached', async (_, world) => {
  const twin = await bareTwin({ size: '64x48', seed: '1', hands: 4, clocked: true }, settings.define), ask = words => twin.run(parse(words));
  try {
    while (!(await ask(['where'])).address) for (const rest = twin.nowMs() + 500; twin.nowMs() < rest;) await twin.turn();
    await ask(['arrival', 'start']);
    const began = twin.nowMs();
    let fault, seen, told;
    ask(['go', `${GALAXY}>${world}`, '--arrive', '--spot=-20,40', '--height=2']).catch(error => { fault = error; });
    while (twin.nowMs() - began < MOST_MS && !fault && !(seen && twin.nowMs() - seen > AFTER_MS)) {
      for (const rest = twin.nowMs() + 250; twin.nowMs() < rest;) await twin.turn();
      told = await ask(['arrival']);
      if (told.standing?.ground?.coarse || told.standing?.ground?.ready) seen ??= twin.nowMs();
    }
    expect(fault).toBeUndefined();
    expect(seen).toBeDefined();
    expect(told.again.map(({ what, times, ms }) => `${what} ${times} times, ${Math.round(ms)} ms`)).toEqual([]);
  } finally { await twin.close(); }
}, 300_000);
