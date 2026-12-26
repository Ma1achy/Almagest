import { afterEach, describe, expect, it, vi } from 'vitest';
import { choose, inPixels, MOST_ITEMS, pick, POINT_PX } from '../../../src/engine/choose';
import { ItemIndex, type Entry, type Seen } from '../../../src/engine/items';
import { Jobs, type Crew, type JobSource } from '../../../src/engine/jobs';
import { workerCrew } from '../../../src/engine/crew';
import { Shelf } from '../../../src/engine/shelf';
import type { AnyKind, Item } from '../../../src/engine/kind';
import { cellsRound, Placer, placing, type NearGround } from '../../../src/engine/place';
import { Residents } from '../../../src/engine/surface/residents';
import { GpuMemoryTracker } from '../../../src/photometric/gpu/memory-tracker';
import { StellarTree } from '../../../src/photometric/scene/stellar-tree';
import { VT_BUDGET_PHONE, VtPool } from '../../../src/photometric/volume/pool';
import { discContent, VtResidency } from '../../../src/photometric/volume/residency';
import { MAX_NODES, VtTree } from '../../../src/photometric/volume/tree';
import { vtRootLevel } from '../../../src/photometric/volume/lattice';

import { mulberry32 } from '../../../src/photometric/from-votes-photometric';

import { Pool, type Call } from '../../../src/universe/pool';
import { tree, treeAt } from '../../../src/kinds/tree';
import { greyBall, template } from '../../../src/kinds/template/index';

function stone(frame: string, n: number, radiusM: number): Item<ReturnType<typeof greyBall>> {
  return { n, place: { frame, offset: [n, 0, 0], turn: [0, 0, 0, 1] }, data: greyBall(radiusM) };
}

const stones: AnyKind = {
  ...template, point: undefined,
  place: {
    layers: [{ cellM: 64, reachM: 220 }],
    items: (_, cell) => [stone(cell.frame, 0, 0.5), stone(cell.frame, 1, 0.3)],
  },
};

function makeSeen(key: string, reachM: number, originM: number, point = false): Seen {
  const entry: Entry = {
    key, reachM, kind: point ? template : stones,
    cell: { frame: 'g', level: 4, at: [0, 0, 0] },
    item: stone('g', 0, reachM), came: -Infinity,
  };
  return {
    entry, originM, at: [0, 0, -originM], offset: [0, 0, 0],
    axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    own: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    distM: Math.max(0, originM - reachM),
  };
}

afterEach(() => vi.unstubAllGlobals());

function trackedDevice() {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, COPY_DST: 8, INDEX: 16 });
  vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 });
  const device = {
    createBuffer: ({ label, size }: GPUBufferDescriptor) => ({ label, size, destroy() {} }),
    createTexture: ({ label }: GPUTextureDescriptor) => ({ label, destroy() {} }),
    queue: { writeBuffer() {} },
  } as unknown as GPUDevice;
  const tracker = new GpuMemoryTracker(device);
  expect(tracker.active).toBe(true);
  return { device, tracker };
}

describe('R5 and R6 · detail, work queues and residency', () => {
  it('keeps the same stellar addresses and positions when half the population tree is culled', () => {
    const tree = new StellarTree();
    function visit(cut: number) {
      const stars = new Map<number, number[]>();
      tree.visit(4096, 42, (x, _y, _z, radius) => x + radius > cut,
        (x, y, z, index) => stars.set(index, [x, y, z]));
      return stars;
    }
    const all = visit(-Infinity), half = visit(0);
    expect(all.size).toBe(4096);
    expect(half.size).toBeGreaterThan(0);
    expect(half.size).toBeLessThan(all.size);
    expect(half).toEqual(new Map([...all].filter(([, point]) => point[0]! >= 0)));
  });

  it('selects ready levels by projected error and keeps the largest angular items over budget', () => {
    const focalPx = 1200;

    expect(choose(template, greyBall(1), inPixels(1500, focalPx, 1), () => true)).toEqual({ want: 0, draw: 0 });
    expect(choose(template, greyBall(1), inPixels(120, focalPx, 1), () => true)).toEqual({ want: 1, draw: 1 });
    expect(choose(template, greyBall(1), inPixels(10, focalPx, 1), (l) => l < 2)).toEqual({ want: 2, draw: 1 });

    const smallPointable = makeSeen('distant-tree', 1.0, 1000, true);
    expect(pick([smallPointable], { width: 1920, height: 1080 }, focalPx).items).toHaveLength(0);
    const nearPointable = makeSeen('near-tree', 1.0, 500, true);
    expect(POINT_PX).toEqual({ point: 3, mesh: 1.5 });
    expect(pick([nearPointable], { width: 1920, height: 1080 }, focalPx).items).toHaveLength(1);

    const all: Seen[] = [makeSeen('far-wood', 400, 4000)];
    for (let i = 0; i < 4500; i++) all.push(makeSeen(`pebble-${String(i).padStart(4, '0')}`, 0.002, 2 + (i % 50) * 0.01));

    const forward = pick(all, { width: 1920, height: 1080 }, focalPx);
    const rng = mulberry32(0x55aa55aa);
    const randomOrder = all.map(item => ({ item, order: rng() })).sort((a, b) => a.order - b.order);
    const shuffled = pick(randomOrder.map(x => x.item), { width: 1920, height: 1080 }, focalPx);

    expect(forward.items).toHaveLength(MOST_ITEMS);
    expect(forward.over).toBe(4501 - MOST_ITEMS);
    expect(forward.items.some(s => s.entry.key === 'far-wood')).toBe(true);
    expect(shuffled.items.map(s => s.entry.key)).toEqual(forward.items.map(s => s.entry.key));
  });

  it('asks for finer parts of an oak at smaller projected errors and scales with the focal length', () => {
    const oak = treeAt(0, stone('site', 0, 1).place, { species: 'oak', stand: 0, g: 10 }, 1, 0.5).data;
    const wanted = (m: number, px: number) => choose(tree, oak, inPixels(m, px, 1), () => true).want;
    const levels = new Set<number>();
    for (let m = 0.125; m <= 2048; m *= 2) {
      expect(wanted(m, 1000)).toBe(wanted(2 * m, 2000));
      expect(wanted(m, 1000)).toBeGreaterThanOrEqual(wanted(2 * m, 1000));
      levels.add(wanted(m, 1000));
    }
    expect(levels.has(0)).toBe(true);
    expect(levels.has(tree.levels.length - 1)).toBe(true);
    expect(levels.size).toBeGreaterThan(3);
  });

  it('drops unstarted wishes on camera turn, runs highest pixel error first with 75% starvation guard, and delivers deterministically', async () => {
    const pending: { source: string; job: string; data: unknown; resolve: (v: object) => void; reject: (e: Error) => void }[] = [];
    const crew: Crew = {
      size: 4,
      run(source, job, data) {
        return new Promise<object>((resolve, reject) => {
          pending.push({ source, job, data, resolve, reject });
        });
      },
      stop() { pending.length = 0; },
    };

    const srcA: JobSource = { id: 'trees', jobs: { mesh: { estimateMs: 10, run: () => ({}) } } };
    const srcB: JobSource = { id: 'ground', jobs: { page: { estimateMs: 10, run: () => ({}) } } };
    const errors: string[] = [];
    const jobs = new Jobs(crew, (msg) => errors.push(msg));

    for (let i = 1; i <= 8; i++) jobs.ask(srcA, 'mesh', { id: i }, i);
    jobs.begin(srcA);
    expect(pending.map(p => (p.data as { id: number }).id)).toEqual([8, 7, 6, 5]);

    jobs.ask(srcA, 'mesh', { id: 99 }, 2);
    jobs.ask(srcB, 'page', { page: 1 }, 1.5);
    jobs.begin(srcA, srcB);

    const doneFirst = pending.shift()!;
    doneFirst.resolve({ bytes: new Uint8Array(2048) });
    await Promise.resolve();
    expect(pending.at(-1)!.source).toBe('ground');

    const failOne = pending.shift()!;
    failOne.reject(new Error('bad seed'));
    while (pending.length) {
      const p = pending.pop()!;
      p.resolve({ bytes: new Uint8Array(2048) });
      await Promise.resolve();
    }
    await Promise.resolve();

    expect(jobs.count.failed).toBe(1);
    expect(errors).toHaveLength(1);
    expect(jobs.hopeless(`trees|mesh|${JSON.stringify(failOne.data)}`)).toBe(true);

    const batch1 = jobs.take(srcA, 3000);
    expect(batch1).toHaveLength(1);
    const batch2 = jobs.take(srcA, 1_000_000);
    const allKeys = [...batch1, ...batch2].map(d => d.key);
    expect(allKeys).toEqual([5, 6, 8, 99].map(id => `trees|mesh|${JSON.stringify({ id })}`));
    expect(jobs.take(srcB, Infinity)).toHaveLength(1);
    expect(allKeys.some(k => /"id":[1234]\b/.test(k))).toBe(false);
  });

  it('releases queued and completed work on stop and discards late replies', async () => {
    const replies: ((made: object) => void)[] = [];
    const stop = vi.fn();
    const jobs = new Jobs({ size: 2, stop, run: () => new Promise(resolve => replies.push(resolve)) });
    for (let i = 0; i < 4; i++) jobs.ask(template, 'fine', greyBall(1 + i), i);
    jobs.begin(template);
    expect(replies).toHaveLength(2);
    replies[0]!({ data: new Uint8Array(4096) });
    await Promise.resolve();
    expect(replies).toHaveLength(3);
    jobs.stop();
    expect(stop).toHaveBeenCalledOnce();
    replies[1]!({ data: new Uint8Array(4096) });
    await Promise.resolve();
    expect(replies).toHaveLength(3);
    expect(jobs.take(template, Infinity)).toHaveLength(0);
    expect(jobs.idle(template)).toBe(true);
  });

  it('settles both calls on a stopped worker', async () => {
    const terminate = vi.fn();
    const make = vi.fn(() => ({ postMessage: vi.fn(), terminate } as unknown as Worker));
    const crew = workerCrew(make, 1);
    const ended: number[] = [];
    const replies = [1, 2].map(i => crew.run('tree', 'mesh', i, 1).catch(() => ended.push(i)));
    crew.stop();
    await Promise.resolve();
    expect(terminate).toHaveBeenCalledOnce();
    expect(ended).toEqual([1, 2]);
    await Promise.all(replies);
  });

  it('does not restart a worker for a cache miss that arrives after shutdown', async () => {
    const shelf = new Shelf({ get: async () => undefined, put: async () => {}, drop: async () => {},
      notes: async () => [], touch: async () => {} });
    const run = vi.fn(async () => ({}));
    const jobs = new Jobs({ size: 1, stop() {}, run }, undefined, shelf);
    const source = { id: 'trees', jobs: { mesh: { keep: 'v1', run: () => ({}), estimateMs: 1 } } };
    const through = vi.spyOn(shelf, 'through');
    jobs.ask(source, 'mesh', 1, 1);
    jobs.begin(source);
    jobs.stop();
    expect(through).toHaveBeenCalledOnce();
    await Promise.allSettled([through.mock.results[0]!.value]);
    expect(run).not.toHaveBeenCalled();
    expect(jobs.idle(source)).toBe(true);
  });

  it('settles a catalogue request on close and refuses to post to terminated workers', async () => {
    const calls: Call[] = [];
    const terminate = vi.fn();
    const pool = new Pool(1, () => ({ onmessage: null, postMessage: m => calls.push(m as Call), terminate }));
    const ended: string[] = [];
    const save = () => pool.to(0).save().catch((error: Error) => ended.push(error.message));
    const first = save();
    pool.close();
    const late = save();
    await Promise.resolve();
    expect(ended).toEqual(['Catalogue closed', 'Catalogue closed']);
    expect(calls.map(c => c.method)).toEqual(['open', 'save']);
    expect(terminate).toHaveBeenCalledOnce();
    await Promise.all([first, late]);
  });

  it('recycles surface rows over 216,000 picture ticks and releases the buffer on disposal', () => {
    const { device, tracker } = trackedDevice();
    const residents = new Residents(device, 64, () => 0);
    const bands = { channels: [[[0.63, 1]], [[0.53, 1]], [[0.45, 1]]] as [number, number][][], z: 0 };
    const kept = residents.pool.usedWords;
    const mesh = { words: new Uint32Array(64), index: new Uint32Array(36) };
    for (let sec = 0; sec < 3600; sec++) {
      for (let k = 0; k < 6; k++) {
        const { entry } = makeSeen(`stone-${sec}-${k}`, 0.4 + 0.1 * k, 10);
        expect(residents.item(entry, BigInt(sec), bands, 'vis', 0.05)).not.toBeNull();
      }
      expect(residents.take(`mesh-${sec % 120}`, mesh, 0.05)).toBe(true);
      residents.pool.send(old => old.destroy());
      for (let f = 0; f < 60; f++) residents.next();
      expect(residents.counts.items).toBeLessThanOrEqual(64);
      expect(residents.counts.words).toBeLessThanOrEqual(residents.pool.mostWords);
      expect(tracker.liveBytes).toBe(residents.pool.words.byteLength);
    }
    for (let f = 0; f < 300; f++) residents.next();
    expect(residents.counts).toEqual({ items: 0, made: 120, words: kept + 120 * (mesh.words.length + mesh.index.length) });
    residents.pool.destroy();
    expect(tracker.snapshot()).toEqual({ liveBytes: 0, peakBytes: tracker.peakBytes, buffers: 0, textures: 0 });
    expect(tracker.peakBytes).toBeGreaterThan(0);
  });

  it('caps the volume tree and phone atlas across 600 eyes and returns all slots', () => {
    const { device, tracker } = trackedDevice();
    const slotPool = new VtPool(device, VT_BUDGET_PHONE);
    const tree = new VtTree();
    tree.addSystem({
      rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0],
      aabbLo: [-5, -5, -1.2], aabbHi: [5, 5, 1.2],
      rootLevel: vtRootLevel(5), maxLevel: 8, kpcPerUnit: 4.6, tableRow: 0, eyeRow: 0,
    });
    const content = discContent({
      rMin: 0.02, lnSpan: Math.log(250), nR: 384, nPhi: 512, components: 2, rMax: 4.5,
      heights: () => ({ warm: 0.03, lifted: 0.12 }),
      haloZ: 1.1, haloR: 4.5, coarse: 0, midplane: () => [-0.05, 0.05],
    });
    const residency = new VtResidency(tree, slotPool, 8);
    for (let step = 0; step < 600; step++) {
      const a = step * 0.07;
      const r = 0.3 + 3.5 * ((step % 50) / 50);
      residency.select(0, content, [{ eye: [r * Math.cos(a), r * Math.sin(a), 0.02 * Math.sin(3 * a)], pix: 0.012 }], { frame: step });
      expect(slotPool.bytes().dustUsed).toBeLessThanOrEqual(VT_BUDGET_PHONE.dustSlots);
      expect(tree.count).toBeLessThanOrEqual(MAX_NODES);
    }

    expect(slotPool.bytes().dustUsed).toBeGreaterThan(0);
    expect(residency.evicted).toBeGreaterThan(0);
    expect(tree.count).toBeGreaterThan(100);
    residency.drop(0);
    expect(slotPool.bytes().dustUsed).toBe(0);
    expect(tracker.textures).toBe(1);
    slotPool.destroy();
    expect(tracker.liveBytes).toBe(0);
  }, 30000);

  it('keeps only the cells requested on a 500 km traverse and releases them on departure', async () => {
    const index = new ItemIndex();
    const placer = new Placer(index);
    const source = placing([stones]);
    const syncCrew: Crew = {
      size: 16,
      run(_s, job, data) { return Promise.resolve(source.jobs![job]!.run(data)); },
      stop() {},
    };
    const pJobs = new Jobs(syncCrew);
    const radiusM = 6_371_000;
    let peakItems = 0;
    for (let km = 0; km <= 500; km += 5) {
      const theta = (km * 1000) / radiusM;
      const ground: NearGround = {
        body: 'earth', frame: 'sys/earth/ground', radiusM, gravity: 9.81, seed: 12345,
        eyeM: [(radiusM + 2) * Math.cos(theta), (radiusM + 2) * Math.sin(theta), 0],
      };
      const update = () => placer.update([stones], [ground], () => ({ amount: 1 }), () => pJobs, source, km);
      update();
      const expected = cellsRound(ground, 64, 220);
      expect(expected.length).toBeGreaterThan(0);
      for (let i = 0; !placer.idle && i <= expected.length; i++) {
        await Promise.resolve();
        update();
      }
      expect(placer.idle).toBe(true);
      expect(index.size).toBe(2 * expected.length);
      expect(expected.every(cell => index.has({ ...cell, layer: 0 }, stones))).toBe(true);
      peakItems = Math.max(peakItems, index.size);
    }
    expect(peakItems).toBeLessThan(6000);
    placer.update([], [], () => ({}), () => pJobs, source);
    expect(index.size).toBe(0);
    expect(pJobs.count.failed).toBe(0);
    pJobs.stop();
  });
});
