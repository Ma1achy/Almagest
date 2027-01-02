import { afterAll, beforeAll, expect, it } from 'vitest';
import { keepingDevice } from '../../../../tools/cli/twin/device.mjs';
import { bareTwin } from '../../../../tools/cli/twin/page.mjs';
import { settings } from '../../../../tools/cli/session/driver.mjs';
import { answerFor } from '../../../../tools/cli/answer.mjs';
import { parse } from '../../../../src/ui/verbs.mjs';

let page;
beforeAll(async () => { page = await bareTwin({ size: '64x48' }, settings.define, keepingDevice('drawn nowhere')); });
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
  expect(looked.data).toMatchObject({ width: 64, height: 48, held: true });
  // source: suite kept-sky-solar-1 (2 January 2027), a program that was finished between the two was no longer late
  expect(looked.data.late.length).toBeGreaterThan(0);
  for (const what of looked.data.late) expect(stopped.data.late.what).toContain(what);
  const left = stopped.data.late.what.filter(what => !looked.data.late.includes(what)), still = (await ask('stop')).data.late?.what ?? [];
  for (const what of left) expect(still, 'what the look left out is finished').not.toContain(what);
  expect(looked.data.png.length).toBeGreaterThan(50);
  expect(looked.summary.late).toBe(looked.data.late.join(', '));
  expect(looked.findings[0].text).toContain('Late then: ' + looked.data.late[0]);
});

it('a held frame takes no journey, and says how to go on', async () => {
  await expect(ask('look', 'star')).rejects.toThrow(/run first/);
  await ask('run');
  await expect(ask('look', '--within', '1')).rejects.toThrow(/Still late/);
});

it('a worker that does not answer keeps nobody from the picture', async () => {
  for (const scope of globalThis.__bareWorkers) scope.onmessage = null;
  const stopped = await ask('stop');
  expect(stopped.data.notIn).toMatch(/busy/);
  expect((await ask('look')).data).toMatchObject({ width: 64, height: 48, held: true });
});
