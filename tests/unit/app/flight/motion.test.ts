import { valueOf } from '../../names/value';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import type { BareAnswer, BareRequest } from '../../../../src/engine/render/frame/choice';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { FlatHost } from '../../../../src/engine/render/debug-picture/pass.gpu';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { GLYPHS } from '../../../../src/engine/render/glyphs/dots';
import { simulated } from '../../session/device';
import { pageWorker } from '../../session/workers/worker';

afterEach(() => vi.unstubAllGlobals());

it('sends the galaxies as marks before any stars, and on a turn no row that the page has', async () => {
  const page = new FlatScene(), sim = simulated(), host = valueOf(await FlatHost.create(sim.device, sim.canvas));
  const { opened, ask, structures } = await pageWorker({ seed: 1, at: null });
  const show = (data: BareAnswer) => {
    page.apply(data);
    if (data.web) host.webMarks.update(data.web, page.marks.stride);
    const { camera, frames } = data.reading.eye;
    expect(host.draw(page, camera, frames, true)).toBe(true);
    return data;
  };
  const camera = defaultCamera(1512, 945), debug = { ...DEBUG, system: 'bare' };
  const next: BareRequest = { address: opened.address, frames: opened.frames, camera, debug, time: 0n, viewChanged: true };
  const first = show(await ask({ ...next, font: GLYPHS }));
  expect(first.error).toBe('');
  expect(first.stars).toBeUndefined();
  expect(host.stats.marks).toBeGreaterThan(5);
  let last = first;
  while (last.reading.late.length) {
    last = show(await ask({ ...next, wake: true }));
  }
  expect(structures).toHaveLength(1);
  expect(structures[0]!.params).toBeDefined();
  console.log('Record, first, last worker ms', opened.catalogueMs.record, first.workerMs, last.workerMs, 'marks', host.stats.marks);
  const times: number[] = [];
  const had = new Map<number, string>();
  let again = 0;
  const frames = 300;
  for (let i = 0; i < frames; i++) {
    camera.azDeg += .1;
    const start = performance.now();
    const reply = await ask(next);
    times.push(performance.now() - start);
    show(reply);
    expect(reply.reading.eye.camera.azDeg).toBe(camera.azDeg);
    expect(reply.reading.allocatedRowBytes).toBe(0);
    const { spans = [], words, anew } = reply.web!;
    if (anew) had.clear();
    for (let i = 0, at = 0; i < spans.length; i += 2) {
      const slot = spans[i]!, count = spans[i + 1]!, rows = words!.subarray(at, at += 12 * count).join();
      if (had.get(slot) === rows) again += count;
      had.set(slot, rows);
    }
  }
  expect(again).toBeLessThan(6 * frames);
  times.sort((a, b) => a - b);
  console.log('Worker and clone ms, median, p99, worst, within 144 Hz', times[frames >> 1], times[Math.floor(.99 * frames)], times.at(-1), times.filter(t => t <= 1000 / 144).length);
  debug.showOctree = true;
  debug.octreeChannel = 'whole';
  const whole = show(await ask(next));
  expect(whole.error).toBe('');
  const tree = whole.tree!;
  expect(tree.bounds!.length).toBeGreaterThan(0);
  expect(tree.nodes.some(node => node.level === tree.rootLevel)).toBe(true);
  expect(tree.nodes.some(node => node.level > tree.rootLevel)).toBe(true);
  expect(page.letters.count).toBeGreaterThan(0);
  expect(page.lines.count).toBeGreaterThan(0);
  debug.octreeChannel = 'stars';
  expect((await ask(next)).tree!.bounds).toBeUndefined();
});
