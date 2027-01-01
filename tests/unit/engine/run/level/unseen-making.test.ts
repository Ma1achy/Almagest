import { describe, expect, it, vi } from 'vitest';
import { universeFrame, type FramePosition } from '../../../../../src/core/physics/frames/coordinates';
import { NONE } from '../../../../../src/universe/common';
import { succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { makeForecast } from '../../../../../src/engine/render/frame/foresight';
import { WebMarks } from '../../../../../src/engine/render/web/marks.gpu';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { inMotionPixels, inPixels } from '../../../../../src/engine/run/level/choose';
import { coarseAheadHorizonS, motionErrorPx } from '../../../../../src/engine/run/level/forecast';
import { verbNamed } from '../../../../../src/session/plug/register';
import { EndlessWeb } from '../../../../../src/session/web/stream';
import { checkPlantedPops, measureStandardWays } from '../../../../../src/session/web/ways';
import { spacing } from '../../../../../src/universe/address/field';
import { COARSE_BLOCK_CELLS, coarseWebField } from '../../../../../src/universe/web/coarse-field';
import { standsPerOctant } from '../../../../../src/universe/web/stands';
import { recording } from '../../render/gpu/recording';
import { testRows } from '../../simulate/web/tiles';

describe('make-ahead, fast-flight coarsening, and coarse web continuity', () => {
  it('orders speculative jobs by chance (chosen > perhaps > nearby > search) and coarse level before fine', async () => {
    const started: string[] = [];
    const release: (() => void)[] = [];
    const jobs = new Jobs({
      size: 2,
      stop() {},
      run: (_source, _job, data) => new Promise(done => {
        started.push(String((data as { tag: string }).tag));
        release.push(() => done({}));
      }),
    });
    const source = {
      id: 'fields',
      jobs: {
        make: {
          estimateMs: 2,
          key: (d: { tag: string }) => d.tag,
          piece: (d: { level: number; tag: string }) => ({ level: d.level, span: '0', inputs: [d.tag] }),
          run: () => ({}),
        },
      },
    };
    const blocker = jobs.request(source, 'make', { tag: 'screen', level: 1 }, 'screen');
    const search = jobs.request(source, 'make', { tag: 'search', level: 0 }, 'search');
    const nearby = jobs.request(source, 'make', { tag: 'nearby', level: 0 }, 'nearby');
    const fineChosen = jobs.request(source, 'make', { tag: 'chosen-fine', level: 2 }, 'chosen');
    const coarseChosen = jobs.request(source, 'make', { tag: 'chosen-coarse', level: 0 }, 'chosen');
    const perhaps = jobs.request(source, 'make', { tag: 'perhaps', level: 0 }, 'perhaps');
    for (let i = 0; i < 6; i++) {
      release.shift()?.();
      await Promise.resolve();
      await Promise.resolve();
    }
    await Promise.all([blocker, search, nearby, fineChosen, coarseChosen, perhaps]);
    expect(started[0]).toBe('screen');
    expect(started.indexOf('chosen-coarse')).toBeLessThan(started.indexOf('chosen-fine'));
    expect(started.indexOf('chosen-fine')).toBeLessThan(started.indexOf('perhaps'));
    expect(started.indexOf('perhaps')).toBeLessThan(started.indexOf('nearby'));
    expect(started.indexOf('nearby')).toBeLessThan(started.indexOf('search'));
    jobs.stop();
  });

  it('produces a longer coarse arrival horizon and widens error cleanly during fast flight', () => {
    const forecast = makeForecast();
    const camera = defaultCamera(640, 360);
    camera.mode = 'fly';
    camera.flyPos = [0, 0, 0];
    camera.flyVel = [10, 0, 0];
    const frames = { scene: universeFrame(), known: [] };
    const views = forecast.next(camera, frames, 1, true, 100);
    expect(views.length).toBeGreaterThanOrEqual(2);
    expect(views[0]!.inS).toBeCloseTo(0.2, 5);
    expect(views[1]!.inS).toBeCloseTo(coarseAheadHorizonS(100), 5);
    expect(views[1]!.camera.flyPos![0]).toBeCloseTo(10 * views[1]!.inS, 5);

    expect(motionErrorPx(1, 0, 1000, 1000, 0.2)).toBe(1);
    expect(motionErrorPx(1, 100, 1000, 1000, 0.05)).toBeCloseTo(5, 5);
    expect(motionErrorPx(1, 10000, 1000, 1000, 0.1)).toBe(8);
    expect(inMotionPixels(1000, 1000, 1, 100, 0.05).lengthM).toBeGreaterThan(inPixels(1000, 1000, 1).lengthM);
  });

  it('coarsens requested web tiles during very fast flight so coarse levels arrive on time', () => {
    const askedLevels: number[] = [];
    const web = new EndlessWeb(tile => {
      askedLevels.push(tile.level);
      return Promise.resolve(succeeded({ rows: testRows(tile, 1), places: new Float32Array(24 * standsPerOctant(tile.level)) }));
    }, () => {}, { reach: [1, 1, 1, 1, 1, 1, 1], hands: 4 });
    const at = (x: number): FramePosition => ({ frame: universeFrame(), cell: [x, 0, 0], offset: [0, 0, 0] });
    web.look(at(0), { nowS: 0 });
    askedLevels.length = 0;
    web.look(at(400), { nowS: 1 });
    expect(web.currentSpeedMpcS).toBeCloseTo(400, 3);
    expect(Math.max(0, ...askedLevels)).toBeLessThan(10);
    web.destroy();
  });

  it('keeps the coarse web field continuous across cached block boundaries', () => {
    const field = coarseWebField(1);
    const band = 3;
    const boundaryMpc = COARSE_BLOCK_CELLS * spacing(band);
    const left = field.sampleAt([boundaryMpc - 0.01, 40, 20], band);
    const right = field.sampleAt([boundaryMpc + 0.01, 40, 20], band);
    expect(Math.abs(left.delta - right.delta)).toBeLessThan(0.01);
    expect(Math.hypot(
      left.pullMpc[0] - right.pullMpc[0],
      left.pullMpc[1] - right.pullMpc[1],
      left.pullMpc[2] - right.pullMpc[2],
    )).toBeLessThan(0.05);
  });

  it('tracks incremental GPU upload bytes and resolves marks via buffer index', () => {
    vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2 });
    const buffers: GPUBuffer[] = [];
    const device = {
      limits: { maxStorageBufferBindingSize: 1 << 27 },
      queue: { writeBuffer() {} },
      createBuffer: ({ size }: { size: number }) => {
        const buf = { size, destroy() {} } as GPUBuffer;
        buffers.push(buf);
        return buf;
      },
    };
    try {
      const marks = new WebMarks(recording<GPUDevice>(device));
      marks.update({ spans: Uint32Array.of(10, 3, 20, 2), words: new Uint32Array(5 * 12), drawn: Uint32Array.of(10, 20) }, 12);
      expect(marks.lastUploadBytes).toBe(5 * 12 * 4);
      expect(marks.sourceOf(buffers[0]!, 0)).toEqual({ slot: 10, row: 0 });
      expect(marks.sourceOf(buffers[0]!, 4)).toEqual({ slot: 20, row: 1 });
      marks.update({ drawn: Uint32Array.of(10, 20) }, 12);
      expect(marks.lastUploadBytes).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('pop detector, planted pops, five standard ways, and verb', () => {
  it('catches every planted pop, mark travel, still drift, hole and shimmer', () => {
    const result = checkPlantedPops();
    expect(result.passed).toBe(true);
    for (const check of result.checks) expect(check.caught, check.name).toBe(true);
  });

  it('runs the five standard ways with zero mark travel and zero still-eye change after arrival', async () => {
    const report = await measureStandardWays(1, ['web', 'into-galaxy', 'to-star', 'orbit-to-ground', 'turn'], true);
    expect(report.ways).toHaveLength(5);
    expect(report.maxTravelPx).toBeLessThan(0.05);
    for (const way of report.ways) expect(way.stillChanges, way.way).toBe(0);
    expect(report.totalStillChanges).toBe(0);
    expect(report.planted?.passed).toBe(true);
  });

  it('registers the pops verb and answers planted, fields and usage errors', async () => {
    const found = verbNamed('pops');
    expect(found).toBeDefined();
    const planted = await found!.card.answer({ args: ['planted'], flags: {}, seed: 1, how: NONE, moment: 0n, address: null, take: (() => { throw Error('unused'); }) as never });
    expect(planted.ok).toBe(true);
    expect((planted as { ok: true; value: { passed: boolean } }).value.passed).toBe(true);

    const fields = await found!.card.answer({ args: ['fields'], flags: {}, seed: 1, how: NONE, moment: 0n, address: null, take: (() => { throw Error('unused'); }) as never });
    expect(fields.ok).toBe(true);
    expect((fields as { ok: true; value: { fields: unknown[] } }).value.fields.length).toBeGreaterThanOrEqual(10);

    const bad = await found!.card.answer({ args: ['unknown'], flags: {}, seed: 1, how: NONE, moment: 0n, address: null, take: (() => { throw Error('unused'); }) as never });
    expect(bad).toMatchObject({ ok: false, error: { kind: 'usage' } });
  });
});
