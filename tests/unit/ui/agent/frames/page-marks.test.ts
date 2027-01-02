import { valueOf } from '../../../names/value';
import { afterEach, expect, it, vi } from 'vitest';
import { bareCamera } from '../../../../../src/session/flight/galaxy-eye';
import { selectView } from '../../../../../src/engine/render/views/view-choice.dev';
import { askBare } from '../../../../../src/ui/agent/serve.dev';
import { STEP_SECONDS } from '../../../../../src/ui/controls/hands';
import { STILL } from '../../../../../src/ui/controls/pilot';
import { read } from '../../../../../src/universe/time/clock';
import { address, marksAt, visitQuery } from '../../../../page-marks';
import { visit } from '../../../session/visit';

vi.mock('../../../../../src/session/web/reach', async original => ({
  ...await original<typeof import('../../../../../src/session/web/reach')>(), REACH: [0, 0, 0, 0, 0, 1, 1],
}));

afterEach(() => { vi.unstubAllGlobals(); });

it('finds a clickable star and reads the marks of the requested address through the page verbs', async () => {
  const width = 1280, height = 860;
  const page = await visit({ at: visitQuery.get('at'), seed: Number(visitQuery.get('seed')) }, width, height);
  const { session } = page;
  selectView(session, 'bare');
  Object.assign(session.camera, bareCamera(), { width, height });
  session.clock.now = valueOf(read(visitQuery.get('time')!));
  const ask = async (words: string[]) => (await askBare(session, words, undefined, { turn: page.turn })).value;
  await page.settle();
  const frame = await ask(['frame']);
  expect(frame.errors).toEqual([]);
  expect(await ask(['where'])).toMatchObject({ address, seconds: 1 });
  expect(frame.chosen.web).toBeGreaterThan(0);
  expect(frame.chosen.stars).toBeGreaterThan(0);
  const { BareSteer } = await import('../../../../../src/app/flight/steer');
  const steer = new BareSteer(session);
  async function zoom(by: number) {
    steer.approach(by);
    // source: tests/unit/ui/commands/page.test.ts, two seconds of steering steps after the wheel turns
    for (let i = 0; i < 2 / STEP_SECONDS; i++) steer.step(STILL, STEP_SECONDS);
    expect(steer.moving).toBe(false);
    await page.settle();
    return ask(['frame']);
  }
  // source: tests/unit/ui/commands/page.test.ts, the web and back by seven natural log units
  const web = await zoom(-7);
  expect(web.chosen.web).toBeGreaterThan(0);
  expect(web.numbers.standsFor).toBeGreaterThan(web.numbers.galaxies);
  expect((await zoom(7)).chosen.stars).toBeGreaterThan(0);
  const { hit } = await ask(['what', address + '/stars']);
  expect(hit).toMatchObject({ level: 'stars', drawnAs: 'mark' });
  const survey = await session.survey();
  expect(survey.find(hit.pixel[0], hit.pixel[1])).toBeDefined();
  await ask(['stop']);
  const marks = await marksAt(ask, address);
  expect(marks[0]!.point.high).toHaveLength(3);
  expect(await marksAt(ask, address)).toEqual(marks);
  await expect(marksAt(ask, 'absent')).rejects.toThrow('addressed galaxy');
  await ask(['run']);
  await ask(['view', 'volume']);
  const cells = await ask(['frame']);
  expect(cells.host.lines).toBeGreaterThan(frame.host.lines);
  expect(cells.host.letters).toBeGreaterThan(frame.host.letters);
  await ask(['view', 'bare']);
  const back = await ask(['frame']);
  expect(back.host.lines).toBe(frame.host.lines);
  expect(back.host.letters).toBe(0);
});

it('compares the data of every local mark even if other galaxies arrive in a different order', async () => {
  const rows = [{ row: 0, point: { frame: 2, high: [1, 2, 3] } }, { row: 1, point: { frame: 1, high: [4, 5, 6] } }];
  const ask = async ([verb]: string[]) => verb === 'dump' ? [{ space: 1, frame: address }] : { count: rows.length, rows: structuredClone(rows) };
  const before = await marksAt(ask, address);
  rows[0]!.point.high[0] = 0;
  expect(await marksAt(ask, address)).toEqual(before);
  rows[1]!.point.high[0] = 0;
  expect(await marksAt(ask, address)).not.toEqual(before);
  Object.assign(rows[1]!, { marks: ['not finite'] });
  await expect(marksAt(ask, address)).rejects.toThrow('invalid mark');
  rows[1]!.point.frame = 2;
  await expect(marksAt(ask, address)).rejects.toThrow('Include the stars');
});
