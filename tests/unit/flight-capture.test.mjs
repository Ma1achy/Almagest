import { describe, expect, it, vi } from 'vitest';
import { appendFileSync, writeFileSync } from 'node:fs';
import { flightJob, recordFlight } from '../../tools/universe/flight.mjs';

vi.mock('node:fs', async original => ({ ...await original(), appendFileSync: vi.fn(), writeFileSync: vi.fn() }));

describe('guarded universe frames', () => {
  it('keeps odd sizes and validates frame bounds and rate', () => {
    const job = flightJob(['--width=913','--height=517','--fps=48','--magnitude=11.5','--from=7','--to=19']);
    expect(job).toEqual({ id: 'universe', width: 913, height: 517, universe: { fps: 48, magnitude: 11.5, from: 7, to: 19 } });
    for (const options of [['--fps=0'], ['--width=3.1'], ['--from=7','--to=1'], ['--to=Infinity'], ['--wrong=2']])
      expect(() => flightJob(options)).toThrow();
  });
  it('feeds the probes the same path up to the requested end, including the way to the first kept frame', async () => {
    const steps = [];
    let waits = 0;
    const page = {
      async evaluate(fn, arg) {
        if (Number.isInteger(arg)) steps.push(arg);
        if (arg.fps) return 4;
      },
      async waitForFunction() { waits++; },
    };
    const { universe } = flightJob(['--from=2','--to=3']);
    expect(await recordFlight(page, 320, 180, universe, false)).toBe(2);
    expect(steps).toEqual([0,1,2,3]);
    expect(waits).toBe(5);
    await expect(recordFlight(page, 320, 180, { ...universe, to: 5 }, false)).rejects.toThrow(/last frame/);
  });
  it('pairs the kept frame numbers with exactly one line and one image each', async () => {
    let frame;
    const page = {
      async evaluate(fn, arg) {
        if (Number.isInteger(arg)) frame = arg;
        if (arg?.fps) return 4;
        if (arg === undefined) return { png: Buffer.from([frame]).toString('base64'), row: { frame } };
      },
      async waitForFunction() {},
    };
    await recordFlight(page, 913, 517, flightJob(['--from=3']).universe, 'picture');
    expect(writeFileSync.mock.calls).toEqual([['picture/frames.jsonl',''], ['picture/00003.png', Buffer.from([3])],
      ['picture/00004.png', Buffer.from([4])]]);
    expect(appendFileSync.mock.calls).toEqual([3,4].map(frame => ['picture/frames.jsonl', JSON.stringify({ frame }) + '\n']));
  });
});
