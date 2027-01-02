import { afterEach, expect, it, vi } from 'vitest';
import type { WebOpening } from '../../../../src/engine/render/frame/choice';
import { stopWork } from '../../../../src/engine/run/jobs';
import { shareDraws } from '../../../../src/search/distance/galaxy';
import { questionKey, starNote, type StarNote } from '../../../../src/search/distance/notes';
import { readStar } from '../../../../src/search/distance/service';
import { installJobPort } from '../../../../src/session/workers/job-port';
import { NONE } from '../../../../src/universe/common';
import { frameWorker } from './worker';

afterEach(async () => {
  stopWork();
  (await import('../../../../src/engine/run/jobs')).stopWork();
  vi.unstubAllGlobals();
});

it('opens a star from its own cell before its galaxy is made, and sends it before work on each hand', { timeout: 120000 }, async () => {
  const ask = { seed: 1, how: NONE, address: '10/35/-9/-16/0>9/0/1/1/69', moment: 0n };
  const seen = new Map<object, string[]>(), calls: string[] = [];
  const worker = await frameWorker({ at: null, seed: ask.seed, start: 'barred' }, async call => {
    calls.push(call.job);
    if (call.job === 'age') return { id: call.id, made: {} };
  }, undefined, 6, (hand, message) => {
    if (!seen.has(hand)) seen.set(hand, []);
    if ('topic' in message && message.topic === 'catalogue star') seen.get(hand)!.push((message.value as StarNote).key);
    if ('job' in message) seen.get(hand)!.push(message.job);
  });
  await worker.next((m): m is { webOpened: WebOpening } => 'webOpened' in m);
  installJobPort('frame worker');
  const close = shareDraws(worker as unknown as Worker, ask.seed, ask.how);
  try {
    const other = { ...ask, address: '10/35/-9/-16/0>9/0/1/1/2' };
    const results = await Promise.all([readStar(ask), readStar(other)]);
    expect(results[0]).toMatchObject({ ok: true, value: { star: { in: [9, 0, 1, 1, 69] } } });
    expect(results[1]).toMatchObject({ ok: true, value: { star: { in: [9, 0, 1, 1, 2] } } });
    // source: generated/offered.gen.json holds rank 69, so only rank 2 is made
    expect(calls.filter(name => name === 'cellStar')).toHaveLength(1);
    expect(calls.filter(name => name === 'made').length).toBeLessThan(2);
    expect(calls.filter(name => name === 'stellarRoot' || name === 'star')).toEqual([]);
    const frame = await import('../../../../src/search/distance/notes');
    expect(frame.starNote(ask)).toStrictEqual(starNote(ask));
    const { work } = await import('../../../../src/engine/run/jobs');
    const { catalogueJobs } = await import('../../../../src/session/workers/catalogue-plan');
    for (const rank of [3, 4]) {
      const found = await readStar({ ...ask, address: '10/35/-9/-16/0>9/0/1/1/' + rank });
      expect(found.ok).toBe(true);
    }
    const earlier = seen.size;
    work().open();
    await work().each(catalogueJobs, 'age');
    expect(seen.size).toBeGreaterThan(earlier);
    expect(seen.size).toBeGreaterThan(1);
    for (const messages of seen.values()) {
      expect(messages).toContain(questionKey(ask));
      expect(messages).toContain('age');
      expect(messages.indexOf(questionKey(ask))).toBeLessThan(messages.indexOf('age'));
    }
  } finally { close(); }
});
