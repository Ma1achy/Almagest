import { expect, it, vi } from 'vitest';
import { readFileSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { parse } from '../../../../../src/ui/verbs.mjs';
import { recordVisit, routeOf, verifyFilm } from '../../../../../tools/cli/inspect/screen-record.mjs';
import { readPart } from '../../../../../tools/cli/part.mjs';

const available = { leave: true, onConsole: true, rate: 60 };
const report = { film_agrees_with_log: true, film_pictures: 2, pictures: [{ film: 0 }, { film: 40 }], seconds: .04, faults: {} };
const writer = { status: 'completed', leftOut: 0, written: 2 };
const times = [{ shown: 30, film: 0, taken: true }, { shown: 30.04, film: .04, taken: true }];
const flags = parse(['record', '--seconds', '1', '--owner-agreed']).flags;

it('refuses a locked display, missing consent and missing access before touching the page or starting capture', async () => {
  const host = { info: { on: 'screen', pid: 7 }, run: vi.fn() }, capture = vi.fn();
  for (const [state, words, reason] of [[{ locked: true }, {}, 'locked'], [{ asleep: true }, flags, 'asleep'],
    [{ leave: false }, flags, 'allowed'], [{}, {}, 'owner-agreed']]) {
    await expect(recordVisit(host, words, { state: () => ({ ...available, ...state }), capture })).rejects.toThrow(reason);
  }
  expect(host.run).not.toHaveBeenCalled();
  expect(capture).not.toHaveBeenCalled();
  expect(() => routeOf('[["record"]]')).toThrow('hand');
  expect(() => parse(['record', '--on', 'twin'])).toThrow('screen');
  expect(routeOf('journey')[0].name).toBe('hand');
});

it('requires both the decoded clock and each actual presentation time, including writer drops', () => {
  expect(verifyFilm(report, writer, times).agrees).toBe(true);
  expect(verifyFilm({ ...report, film_agrees_with_log: false }, writer, times).agrees).toBe(false);
  expect(verifyFilm(report, { ...writer, leftOut: 1 }, times).agrees).toBe(false);
  expect(verifyFilm(report, writer, [times[0], { ...times[1], shown: 31 }]).agrees).toBe(false);
  expect(verifyFilm(report, writer, [times[0], { ...times[1], film: .05 }]).agrees).toBe(false);
});

it('keeps the film, true times, stamped clock and independent check readable through the file tool', async () => {
  const calls = [], files = new Map();
  const host = { info: { pid: 7, on: 'screen' }, register: (name, file) => files.set(name, file),
    run: async ask => { calls.push(ask.name); return { columns: ['tick', 'clock', 'picture'], rows: [[1, 12, 8]] }; } };
  const result = await recordVisit(host, { ...flags, route: '[["hand","wait","1"]]' }, {
    state: () => available,
    capture: async (pid, stem, seconds) => {
      expect([pid, seconds]).toEqual([7, 1]);
      writeFileSync(stem + '.mov', 'test');
      writeFileSync(stem + '.film.jsonl', times.map(row => JSON.stringify(row)).join('\n'));
      return { closed: () => false, ended: Promise.resolve(), stop: async () => [writer] };
    },
    check: paths => { writeFileSync(paths.check, JSON.stringify(report)); return report; },
  });
  try {
    expect(calls).toEqual(['stamp', 'hand', 'stamp']);
    expect(result.agrees).toBe(true);
    expect(JSON.parse(readFileSync(result.files.clock)).rows).toEqual([{ tick: 1, clock: 12, picture: 8 }]);
    expect(readPart({ file: result.files.movie, count: 2 }, files).next).toBe(2);
  } finally {
    for (const path of Object.values(result.files)) unlinkSync(path);
    rmdirSync(result.files.movie.split('/')[0]);
  }
});
