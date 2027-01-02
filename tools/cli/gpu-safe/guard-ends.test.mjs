import { appendFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { causeOf } from './cause.mjs';
import { guardPage } from './guard.mjs';

vi.mock('node:child_process', () => ({ spawnSync: () => ({ stdout: 'fixture' }) }));
vi.mock('node:fs', async load => ({ ...await load(), existsSync: () => false, appendFileSync: vi.fn() }));
vi.mock('./cause.mjs', () => ({ causeOf: vi.fn(() => ({ says: 'told' })), machineAtStart: () => ({}), machineNow: () => ({}) }));

async function guarded(act) {
  const given = new Map(), listeners = new Map(), exit = vi.spyOn(process, 'exit').mockImplementation(() => {}), log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const page = { on: (event, handle) => listeners.set(event, handle), exposeFunction: async (name, call) => { given.set(name, call); }, addInitScript: async () => {} };
  vi.stubEnv('GPU_STOP_FILE', 'fixture');
  vi.stubEnv('GPU_JOB_STOP', undefined);
  try {
    const state = await guardPage(page, { lane: 'test', job: 'blank', build: 'none', probing: true });
    act(given.get('gpuStop'), listeners);
    await expect(state.stopped).rejects.toThrow(/GPU STOP/);
    return { exits: exit.mock.calls.map(([code]) => code), said: log.mock.calls.map(([line]) => String(line)) };
  } finally { vi.unstubAllEnvs(); exit.mockRestore(); log.mockRestore(); }
}
const tooLong = stop => stop(JSON.stringify({ kind: 'limit', why: 'a piece of work took 150 ms', pass: 'march' }));

it('ends the job with its code when the cause of the stop cannot be told', async () => {
  vi.mocked(causeOf).mockImplementationOnce(() => { throw Error('no cause'); });
  const { exits, said } = await guarded(tooLong);
  expect(exits).toEqual([86]);
  expect(said.some(line => line.startsWith('GPU STOP ') && line.includes('took 150 ms'))).toBe(true);
  expect(said.some(line => line.includes('no cause'))).toBe(true);
});
it('ends the job with its code when a loss cannot be written into the stop file', async () => {
  vi.mocked(appendFileSync).mockImplementationOnce(() => { throw Error('no space left'); });
  const { exits, said } = await guarded((_, listeners) => listeners.get('crash')());
  expect(exits).toEqual([86]);
  expect(said.some(line => line.includes('no space left'))).toBe(true);
});
it('ends it once, after the stop and its cause are told, when all goes well', async () => {
  const { exits, said } = await guarded(stop => { tooLong(stop); tooLong(stop); });
  expect(exits).toEqual([86]);
  expect(said.filter(line => /^GPU (STOP|WHY) /.test(line)).map(line => line.slice(0, 8))).toEqual(['GPU STOP', 'GPU WHY ']);
});
