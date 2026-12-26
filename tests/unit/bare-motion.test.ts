import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../src/core/camera';
import type { BareAnswer, BareMessage, BareRequest, Opening } from '../../src/engine/bare-choice';
import { DEBUG } from '../../src/engine/config';
import { FlatHost } from '../../src/engine/flat';
import { FlatScene } from '../../src/engine/flat-scene';
import { GLYPHS } from '../../src/ui/dots';
import { simulated } from './bare-device';

afterEach(() => vi.unstubAllGlobals());

it('sends the galaxy before the neighbours and stars and reuses the fixed marks on a turn', async () => {
  let opened!: Opening;
  const replies: BareAnswer[] = [];
  const page = new FlatScene();
  const sim = simulated();
  const host = await FlatHost.create(sim.device, sim.canvas);
  const submissions: number[] = [];
  const scope = {
    onmessage: null! as (message: { data: unknown }) => void,
    postMessage(message: BareMessage, options?: StructuredSerializeOptions) {
      const data = structuredClone(message, options);
      if ('opened' in data) opened = data.opened;
      if (!('reading' in data)) return;
      for (const [i, edit] of data.edits.entries()) if (edit) page.groups[i]!.apply(edit);
      page.spaces.splice(0, page.spaces.length, ...data.spaces);
      const { camera, frames } = data.reading.eye;
      if (host.draw(page, camera, frames)) submissions.push(host.stats.marks);
      replies.push(data);
    },
  };
  vi.stubGlobal('self', scope);
  const begin = performance.now();
  await import('../../src/session/bare/address.worker');
  const loaded = performance.now();
  scope.onmessage({ data: { seed: 1, at: null } });
  const camera = defaultCamera(1512, 945), debug = { ...DEBUG };
  const input: BareRequest = { ...opened, camera, debug, epoch: 1, time: 0n, viewChanged: true, empty: false };
  scope.onmessage({ data: { ...input, font: GLYPHS } });
  const [coarse, first] = replies;
  expect(coarse!.coarse).toBe(true);
  expect(submissions[0]).toBe(1);
  expect(submissions[1]).toBeGreaterThan(submissions[0]!);
  expect(coarse!.edits[2]!.count).toBeGreaterThan(0);
  expect(coarse!.reading.chosen).toEqual({ galaxy: 1 });
  expect(coarse!.stars).toBeUndefined();
  expect(first!.error).toBe('');
  expect(first!.galaxies).toBeGreaterThan(0);
  expect(first!.stars!.baseStarCount).toBeGreaterThan(0);
  console.log('Worker import, record, root, neighbours, stars ms', loaded - begin, opened.catalogueMs?.record,
    coarse!.workerMs, first!.aroundMs, first!.workerMs, first!.reading.ms, first!.stars?.baseStarCount);
  const next = { ...input, params: undefined };
  const marks = vi.spyOn(FlatScene.prototype, 'mark');
  camera.azDeg += .1;
  scope.onmessage({ data: next });
  expect(marks.mock.calls.length).toBeLessThan(first!.stars!.baseStarCount);
  marks.mockRestore();
  const times: number[] = [];
  const frames = 1000;
  for (let i = 0; i < frames; i++) {
    camera.azDeg += .1;
    const start = performance.now();
    scope.onmessage({ data: next });
    times.push(performance.now() - start);
    const reply = replies.pop()!;
    expect(reply.reading.eye.camera.azDeg).toBe(camera.azDeg);
    expect(reply.reading.allocatedRowBytes).toBe(0);
  }

  expect(sim.submit).toHaveBeenCalledTimes(frames + 3);
  times.sort((a, b) => a - b);
  console.log('Worker, clone and simulated draw ms, median, p99, worst, within 144 Hz', times[500], times[989], times[999], times.filter(t => t <= 1000 / 144).length);
  debug.showOctree = true;
  debug.octreeChannel = 'whole';
  scope.onmessage({ data: next });
  const whole = replies.pop()!;
  expect(whole.error).toBe('');
  const tree = whole.tree!;
  expect(tree.bounds!.length).toBeGreaterThan(0);
  expect(tree.nodes.some(node => node.level === tree.rootLevel)).toBe(true);
  expect(tree.nodes.some(node => node.level > tree.rootLevel)).toBe(true);
  expect(page.letters.count).toBeGreaterThan(0);
  expect(page.lines.count).toBeGreaterThan(0);
  debug.octreeChannel = 'stars';
  scope.onmessage({ data: next });
  expect(replies.pop()!.tree!.bounds).toBeUndefined();
}, 180000);
