import { afterAll, beforeAll, expect, it } from 'vitest';
import { keepingDevice } from '../../../../tools/cli/twin/device.mjs';
import { bareTwin } from '../../../../tools/cli/twin/page.mjs';
import { settings } from '../../../../tools/cli/session/driver.mjs';
import { answerFor } from '../../../../tools/cli/answer.mjs';
import { parse } from '../../../../src/ui/verbs.mjs';

let page;
beforeAll(async () => { page = await bareTwin({ size: '64x48' }, settings.define, keepingDevice('drawn nowhere')); }, 90_000);
afterAll(() => page?.close());
const ask = (...words) => answerFor(parse(words), words, page);

it('a held frame is pictured at once, and says what was late', async () => {
  const stopped = await ask('stop');
  expect(stopped.data.late?.what.length, 'the web is still on its way').toBeGreaterThan(0);
  const agent = window.almagest, askPage = agent.ask;
  let turns = 0;
  agent.ask = function (words, signal, waits) {
    return askPage.call(this, words, signal, { ...waits, turn() { turns++; return waits.turn(); } });
  };
  let looked;
  try { looked = await ask('look'); } finally { agent.ask = askPage; }
  expect(turns).toBe(0);
  expect(looked.data).toMatchObject({ width: 64, height: 48, held: true, late: stopped.data.late.what });
  expect(looked.data.png.length).toBeGreaterThan(50);
  expect(looked.summary.late).toBe(stopped.data.late.what.join(', '));
  expect(looked.findings[0].text).toContain('Late then: ' + stopped.data.late.what[0]);
}, 60_000);

it('a held frame takes no journey, and says how to go on', async () => {
  await expect(ask('look', 'star')).rejects.toThrow(/run first/);
  await ask('run');
  await expect(ask('look', '--within', '1')).rejects.toThrow(/Still late/);
}, 60_000);

it('a worker that does not answer keeps nobody from the picture', async () => {
  for (const scope of globalThis.__bareWorkers) scope.onmessage = null;
  const stopped = await ask('stop');
  expect(stopped.data.notIn).toMatch(/busy/);
  expect((await ask('look')).data).toMatchObject({ width: 64, height: 48, held: true });
}, 90_000);
