import { it, expect } from 'vitest';
import { watch } from '../../../../src/app/measure/frame/watch.dev';
import { frameReports, watchFrames } from '../../../../src/app/measure/frame/late.dev';
import { spanLog } from '../../../../src/engine/run/profile/span-log.dev';
import { chipTimes } from '../../../../src/engine/render/debug-picture/time.gpu';
import { keepingDevice } from '../../../../tools/cli/twin/device.mjs';
import { verbs, parse } from '../../../../src/ui/verbs.mjs';

it('reports the 40 ms maker, repeated buffer, arriving tiles, pipelines and delayed chip time on their own frames', async () => {
  const { device } = keepingDevice(), create = device.createBuffer;
  const receive = () => {}, worker = { onmessage: receive };
  const stats = { frame: 0, written: 0, submitMs: 0, viewMs: 0 };
  const numbers = { replies: 0, pageMs: 2, late: 0, answerMs: 43, workerMs: 3 };
  const flat = { host: { stats }, start: () => worker, numbers };
  const session = { ready: true, flat, gpu: { lease: { device, active: true } } };
  const tick = watchFrames(session);
  const live = { failure: () => '', turn: async () => {
    if (stats.frame < 3) stats.frame++;
    else chipTimes.onChipTime(3, 35);
    const made = device.createBuffer({ label: 'repeated staging', size: 16 });
    device.queue.writeBuffer(made, 0, new Float32Array(4), 1, 2);
    if (stats.frame === 2) {
      numbers.replies++;
      spanLog.note({ name: 'tree tile 7', lane: 'maker worker 2', ms: 40, startMs: 0 });
      spanLog.note({ name: 'sky', lane: 'compiling', ms: 7, startMs: 1 });
      worker.onmessage({ data: { wake: true, news: { pages: [{ name: { face: 1, level: 3, i: 2, j: 4 } }] } } });
      worker.onmessage({ data: { web: { spans: [7, 12] } } });
      const texture = device.createTexture({ label: 'cloud', format: 'rgba8unorm', size: [2, 2] });
      device.queue.writeTexture({ texture }, new Uint8Array(16), {}, [2, 2]);
      device.createRenderPipeline({ label: 'lit' });
    }
    tick(true);
  } };
  const result = await watch({ session, request: { live, flags: { n: '4', over: '30' } } });
  expect(result.ok).toBe(true);
  const { rows, summary, lines, overhead, causes } = result.value;
  expect(summary).toMatchObject({ frames: 4, pictures: 3 });
  expect(rows[3].values).toMatchObject({ drew: 0, chipMs: null });
  expect(causes).toContainEqual({ cause: 'maker tree tile 7', count: 1, totalMs: 43, worstMs: 43 });
  expect(rows[1].detail).toMatchObject({ jobs: [{ ms: 40, name: 'tree tile 7' }], pipelines: [{ name: 'sky' }],
    arrivals: ['ground 1/3/2/4', 'web slot 7, 12 marks'], waits: { outsideWorkerMs: 40 } });
  expect(rows[1].detail.transfers).toMatchObject([{ operation: 'made buffer' }, { operation: 'sent buffer', bytes: 8 },
    { operation: 'made texture', bytes: 16 }, { operation: 'sent texture', name: 'cloud' }, { operation: 'built pipeline', name: 'lit' }]);
  expect(rows[2].detail).toMatchObject({ frame: 3, cause: 'chip', costMs: 35 });
  expect(lines).toContain('made buffer repeated staging every frame');
  expect(overhead.activeMs).toBeGreaterThan(0);
  expect(device.createBuffer).toBe(create);
  expect(worker.onmessage).toBe(receive);
  expect(frameReports.observed).toBeUndefined();
});

it('keeps only one watch card and rejects invalid thresholds before installing hooks', async () => {
  expect(verbs.filter(v => v.name === 'watch')).toHaveLength(1);
  expect(parse(['watch', '--seconds', '.25', '--over', '12']).flags).toMatchObject({ seconds: '.25', over: '12' });
  const session = { ready: true, gpu: { lease: {} }, flat: {} };
  for (const flags of [{ over: '-1' }, { over: 'NaN' }, { n: '1', seconds: '5' }, { fields: 'invented' }]) {
    expect(await watch({ session, request: { live: {}, flags } })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  }
});

it('prints the short lines on the page while keeping the data for scripts', async () => {
  const { consoleAnswer } = await import('../../../../src/ui/agent/console-answer.dev');
  const answer = { value: { lines: ['one', 'two'], rows: [{ costMs: 5.1234 }] } };
  expect(consoleAnswer(answer)).toBe('one\ntwo');
  expect(answer.value.rows[0].costMs).toBe(5.1234);
  expect(consoleAnswer({ value: { lines: 20 } })).toBe('{"value":{"lines":20}}');
});
it('says when the limit lies under the pace of the screen', async () => {
  const { observations } = await import('../../../../src/app/measure/frame/observations.dev');
  const sample = frame => ({ row: { frame, pageMs: 1, answerMs: 0, workerMs: 0, chipMs: 0, waitedChip: 0 }, drew: true, transfers: [], arrivals: [], spans: [], intervalMs: 16.7,
    allocatedHeapBytes: null, heapChangeBytes: null, reclaimedHeapBytes: null, missingSpans: 0 });
  const samples = [1, 2, 3].map(sample), stamps = new Map([[1, 1], [2, 1], [3, 1]]);
  expect(observations(samples, 16, stamps).lines.at(-1)).toContain('under the usual 16.7 ms');
  expect(observations(samples, 50, stamps).lines.join()).not.toContain('under the usual');
});
