import { expect, it, vi } from 'vitest';
import { workerCrew, type CrewPort } from '../../../../../src/engine/run/jobs/crew';
import { slices } from '../../../../../src/engine/run/memory/slices';
import type { JobSource } from '../../../../../src/engine/run/jobs/queue';

const spin = (ms: number) => { for (const until = performance.now() + ms; performance.now() < until;); };

function hand(heard: string[]) {
  const world: JobSource = { id: 'world', jobs: {
    globe: { estimateMs: 100, sliceMs: () => 5, run: () => ({}), *steps() { for (let n = 0; n < 12; n++) { spin(3); heard.push('globe'); yield; } return { whole: true }; } },
    short: { estimateMs: 1, run: () => { heard.push('short'); return {}; } },
  } };
  return slices([world]);
}

it('goes on by itself with a piece that opens the way, and lets short work in between its steps', async () => {
  const heard: string[] = [], run = hand(heard);
  const globe = run({ id: 1, source: 'world', job: 'globe', data: {}, through: true });
  const short = await run({ id: 2, source: 'world', job: 'short', data: {} });
  expect(short?.reply).toMatchObject({ id: 2, made: {} });
  expect(heard.length).toBeLessThan(12);
  expect((await globe)?.reply).toMatchObject({ id: 1, made: { whole: true } });
  expect(heard.filter(one => one === 'globe')).toHaveLength(12);
});

it('ends such a piece at its next step when nobody needs it any more', async () => {
  const heard: string[] = [], run = hand(heard), globe = run({ id: 1, source: 'world', job: 'globe', data: {}, through: true });
  await new Promise(done => { setTimeout(done, 8); });
  await run({ id: 1, step: 'drop' });
  expect((await globe)?.reply).toEqual({ id: 1, error: 'Work cancelled' });
  expect(heard.length).toBeLessThan(12);
});

it('gives each of the pieces that open the way a hand of its own while there are hands', () => {
  const given: number[] = [], made: CrewPort[] = [];
  vi.stubGlobal('Worker', class {});
  const crew = workerCrew(() => {
    const at = made.length, port: CrewPort = { terminate() {}, postMessage(call: object) { if ('job' in call) given.push(at); } };
    made.push(port);
    return port;
  }, 3);
  for (let i = 0; i < 6; i++) void crew.run('world', 'share', { i }, 1500, undefined, undefined, undefined, undefined, undefined, undefined, undefined, () => {}).catch(() => {});
  expect(given.slice(0, 3).sort()).toEqual([0, 1, 2]);
  expect(given.slice(3).sort()).toEqual([0, 1, 2]);
  crew.stop();
  vi.unstubAllGlobals();
});

function givenBy(hands: number, ask: (crew: ReturnType<typeof workerCrew>) => void) {
  const given: string[] = [], made: CrewPort[] = [];
  vi.stubGlobal('Worker', class {});
  const crew = workerCrew(() => {
    const at = made.length, port: CrewPort = { terminate() {}, postMessage(call: object) { if ('job' in call) given.push(`${String(call.job)} ${at}`); } };
    made.push(port);
    return port;
  }, hands);
  ask(crew);
  crew.stop();
  vi.unstubAllGlobals();
  return given;
}
const through = () => {}, pause = () => {};

it('lays nothing short behind a piece that opens the way in one go, for that lets nobody in', () => {
  const run = (crew: ReturnType<typeof workerCrew>, job: string, ms: number, unbroken: boolean) => void crew.run('world', job, {}, ms, undefined, undefined, undefined, pause, undefined, undefined, undefined, unbroken ? through : undefined, unbroken).catch(() => {});
  expect(givenBy(2, crew => { run(crew, 'record', 500, true); run(crew, 'page', 9, false); run(crew, 'page', 9, false); })).toEqual(['record 0', 'page 1', 'page 1']);
});

it('lays nothing in one piece behind a slice of what the picture still lacks', () => {
  const sky = (crew: ReturnType<typeof workerCrew>, lacked: boolean) => void crew.run('world', 'sky', {}, 100, undefined, undefined, undefined, pause, undefined, undefined, undefined, undefined, false, true, () => lacked).catch(() => {});
  const galaxy = (crew: ReturnType<typeof workerCrew>) => void crew.run('world', 'galaxy', {}, 6000, undefined, undefined, undefined, pause, undefined, undefined, undefined, through, true).catch(() => {});
  const web = (crew: ReturnType<typeof workerCrew>) => void crew.run('world', 'web', {}, 200, undefined, undefined, undefined, pause).catch(() => {});
  const last = (lacked: boolean) => givenBy(2, crew => { sky(crew, lacked); web(crew); expect(crew.available!(undefined, undefined, true, true)).toBe(false); galaxy(crew); }).at(-1);
  expect(last(false)).toBe('galaxy 0');
  expect(last(true)).toBe('galaxy 1');
});
