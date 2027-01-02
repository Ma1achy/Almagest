import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import type { Answer } from '../../../../src/universe/address/faces';
import { placeKey } from '../../../../src/universe/address/place-key';
import { DatedReading, Readings } from '../../../../src/universe/address/readings';
import { SECOND, type Moment } from '../../../../src/universe/time/clock';

const turn = () => new Promise(done => setTimeout(done, 0));

function slow() {
  const asked: Moment[] = [], waiting: (() => void)[] = [];
  return { asked, answer: async () => { waiting.shift()?.(); await turn(); },
    ask: (moment: Moment) => () => new Promise<Answer<Moment>>(done => { asked.push(moment); waiting.push(() => { done(succeeded(moment)); }); }) };
}

it('asks one date at a time and ends with the date that is wanted', async () => {
  const reading = new DatedReading<Moment>(), { asked, answer, ask } = slow(), tell = vi.fn();
  for (let moment = 0n; moment < 5n; moment++) expect(reading.at(moment, ask(moment), tell)).toBeUndefined();
  expect(asked).toEqual([0n]);
  const { ready } = reading;
  await answer();
  expect(asked).toEqual([0n, 4n]);
  expect(reading.late).toBe(true);
  await answer();
  expect(await ready).toEqual(succeeded(4n));
  expect(reading.late).toBe(false);
  expect(tell.mock.calls).toEqual([[succeeded(0n)], [succeeded(4n)]]);
});

it('keeps the answer that stands until the next is there, and asks nothing while it lasts', async () => {
  const reading = new DatedReading<Moment>(SECOND), { asked, answer, ask } = slow();
  const at = (moment: Moment) => reading.at(moment, ask(moment), () => {});
  at(0n);
  await answer();
  for (let frame = 0n; frame <= 60n; frame++) expect(at(frame * SECOND / 60n)).toEqual(succeeded(0n));
  expect(asked).toEqual([0n]);
  expect(at(2n * SECOND)).toEqual(succeeded(0n));
  await answer();
  expect(at(2n * SECOND)).toEqual(succeeded(2n * SECOND));
  expect(asked).toEqual([0n, 2n * SECOND]);
});

it('tells nobody an answer that comes after the reading was cleared', async () => {
  const reading = new DatedReading<Moment>(), { answer, ask } = slow(), tell = vi.fn();
  reading.at(0n, ask(0n), tell);
  reading.clear();
  reading.at(1n, ask(1n), tell);
  await answer();
  expect(tell).not.toHaveBeenCalled();
  await answer();
  expect(tell.mock.calls).toEqual([[succeeded(1n)]]);
});

it('stands through a running clock, keeps what is not looked at, and reads again what was moved', async () => {
  const address = placeKey({ galaxy: '10/1/2/3/0', star: [1, 0, 0, 0, 1] }), wake = vi.fn(), asked: Moment[] = [];
  let move: (keys: readonly string[]) => void = () => {};
  const face = { moved(hear: typeof move) { move = hear; return () => {}; } };
  const readings = new Readings<Moment>({ face: 'ages', wake, async read({ moment }, watch) {
    watch(face);
    asked.push(moment);
    await turn(); await turn();
    return moment < 0n ? failed({ kind: 'nothing-there', address, what: 'past' }) : succeeded(moment);
  } });
  let stood = 0;
  for (let frame = 0n; frame < 60n; frame++) {
    readings.begin();
    if (readings.at({ address, moment: frame })) stood++;
    await turn();
  }
  expect(stood).toBeGreaterThan(50);
  expect(asked.length).toBeLessThan(40);
  await vi.waitFor(() => { expect(readings.late).toEqual([]); });
  const before = asked.length;
  move([address]);
  expect(readings.at({ address, moment: 59n })).toEqual(succeeded(59n));
  await vi.waitFor(() => { expect(readings.late).toEqual([]); });
  expect(asked.length).toBe(before + 1);
  readings.begin();
  readings.begin();
  expect(readings.at({ address, moment: 59n }), 'two frames away and back').toEqual(succeeded(59n));
  expect(asked.length).toBe(before + 1);
  for (let other = 0; other < 65; other++) readings.at({ address: 'other ' + other, moment: 0n });
  readings.begin();
  readings.begin();
  expect(readings.peek(address), 'the longest rested goes first').toBeUndefined();
  readings.begin(false);
  expect(readings.at({ address, moment: 59n })).toBeUndefined();
});

it('leaves the good answer standing when its renewal is lost, and tells the fault beside it', async () => {
  const address = placeKey({ galaxy: '10/1/2/3/0', star: [1, 0, 0, 0, 1] });
  let turnOf = 0;
  const readings = new Readings<Moment>({ face: 'ages', wake() {}, read: async ({ moment }) => { if (turnOf++) throw Error('lost hand'); return succeeded(moment); } });
  readings.at({ address, moment: 0n });
  await vi.waitFor(() => { expect(readings.at({ address, moment: 0n })).toBeDefined(); });
  readings.begin();
  readings.at({ address, moment: 1n });
  await vi.waitFor(() => { expect(readings.faults).toMatchObject([[address, { kind: 'not-loaded', why: 'Error: lost hand' }]]); });
  expect(readings.at({ address, moment: 1n })).toEqual(succeeded(0n));
});
