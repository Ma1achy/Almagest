import { describe, expect, it, vi } from 'vitest';
import { bareReading } from '../../../../src/app/views/picture.dev';
import { noteFault, resolveFault, workerFaults } from '../../../../src/core/workers/spawn';
import type { BareRenderer } from '../../../../src/engine/render/frame/render.gpu';
import { attachMemoryReader } from '../../../../src/engine/render/memory/inspect';
import type { BareSession } from '../../../../src/session/index';
import { verbNamed } from '../../../../src/session/plug/register';
import { CORE_CHECKS } from '../../../../src/ui/agent/doctor.dev';
import { bareStatus, formatStatusLines, statusOf } from '../../../../src/ui/agent/subjects/status.dev';
import { agentVisit } from '../../../../src/ui/agent/tools.dev';

function fakeRenderer(): BareRenderer {
  return {
    startup: { deviceMs: 1, openMs: 2, recordMs: 3, firstWorkerMs: 4, firstReceiveMs: 5, firstDrawMs: 6, detailMs: 7 },
    numbers: {
      framesPerSecond: 60, worstMs: 12, p99Ms: 10, late: 2, coming: 1, error: 'worker timed out',
      workerMs: 3, advanceMs: 1, prepareMs: 1, chooseMs: 1, receiveMs: 1, pageMs: 5, firstMs: 20,
      visited: 40, galaxies: 3, standsFor: 12, patches: 9, things: 14, requests: 10, replies: 9, movingFrames: 2, skipped: 0,
      lightPixels: 1024, lightEntries: 200, lightEntriesLost: 0, lightPointsLost: 1, raySamples: 8, maxRaySamples: 16,
      referenceWm2Sr: 0.5, lightStride: 2, lightExact: 0, lightSettled: 0, lightRounds: 3, lightRestarts: 1,
      lightSweepsSent: 4, lightRaysSent: 4096, lightRayMs: 6.5, lightLongestMs: 9.2, lightSettledMs: 0,
    },
    host: {
      offscreen: false,
      bytes: 8_388_608,
      lightMode: 'plain',
      lightWaiting: true,
      stats: { frame: 42, bytes: 4_000_000, written: 12_000, marks: 10, lines: 20, triangles: 30, letters: 40, viewMs: 0.5, uploadMs: 0.4, submitMs: 0.3 },
      time: { ms: 4.5 },
    },
    memory: { workerRows: 100_000, ground: 200_000, pageRows: 50_000, fontTable: 25_000, flat: 8_388_608, surface: 1_500_000, volume: 500_000 },
    memoryByKind: {
      worker: { workerRows: 100_000, ground: 200_000 },
      page: { pageRows: 50_000, fontTable: 25_000 },
      chip: { flat: 8_388_608, surface: 1_500_000, volume: 500_000 },
    },
    answer: {
      reading: {
        chosen: { ground: 9, waters: 4, stars: 15 },
        faults: ['worker timed out', 'sea face delayed'],
        allocatedRowBytes: 64_000,
        leftOut: 1,
        late: ['ground 1', 'waters 2'],
      },
      jobs: { waiting: 5, running: 2, requested: 12, made: 30, failed: 1, memoryBytes: 50_000 },
    },
  } as unknown as BareRenderer;
}

describe('unified status verb and HUD', () => {
  it('returns active systems, light progress, job queue, chip and worker bytes, and standing faults', () => {
    attachMemoryReader({ snapshot: () => ({ totalBytes: 512_000 } as never) });
    try {
      const flat = fakeRenderer();
      const refusal = { frames: 3, why: 'storage buffer too large' };
      const status = bareStatus(flat, refusal);
      expect(status.systems).toEqual({ ground: 9, stars: 15, waters: 4 });
      expect(status.systemCount).toBe(3);
      expect(status.totalChosen).toBe(28);
      expect(status.light).toMatchObject({ mode: 'plain', active: true, settled: false, waiting: true, rounds: 3, stride: 2, raysSent: 4096, rayMs: 6.5 });
      expect(status.jobs).toEqual({ waiting: 5, running: 2, requested: 12, made: 30, failed: 1 });
      expect(status.bytes).toMatchObject({
        chipBytes: 10_388_608,
        writtenBytes: 12_000,
        allocatedRowBytes: 64_000,
        workerBytes: 300_000,
        pageBytes: 75_000,
        chipLedgerBytes: 512_000,
      });
      expect(status.faults).toEqual([
        expect.stringContaining('storage buffer too large'),
        'worker timed out',
        'sea face delayed',
      ]);

      const hud = bareReading(flat, refusal);
      expect(hud.split('\n')[0]).toContain('Late 2   1 still coming');
      expect(hud.split('\n')[0]).toContain('storage buffer too large');
      expect(hud).toContain('Systems (3) ground 9   stars 15   waters 4');
      expect(hud).toContain('Light plain waiting   rounds 3   stride 2   rays 4096   6.5 ms');
      expect(hud).toContain('Jobs waiting 5   running 2   failed 1   made 30');
      expect(hud).toContain('Bytes chip 10388608   ledger 512000   workers 300000   rows 64000');
      expect(hud).toContain('Faults (3)');
    } finally {
      attachMemoryReader(undefined);
    }
  });

  it('keeps an unresolved worker fault standing in status, HUD and doctor without hiding Late N', () => {
    const flat = fakeRenderer();
    flat.numbers.error = '';
    flat.answer!.reading.faults.length = 0;
    const saved = workerFaults.splice(0);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      noteFault("Worker 'Bare': the script did not start", 'address.worker.ts:1');
      const status = bareStatus(flat);
      expect(status.faults).toEqual(["Worker 'Bare': the script did not start"]);
      expect(status.pastFaults).toEqual([]);
      const hud = bareReading(flat);
      expect(hud.split('\n')[0]).toContain('Late 2   1 still coming');
      expect(hud.split('\n')[0]).toContain("Worker 'Bare': the script did not start");
      expect(formatStatusLines(status)).toContain("Faults (1) Worker 'Bare': the script did not start");
      const doctorErrors = () => CORE_CHECKS.find(check => check.name === 'faults')!({ flat } as never);
      const errorsCheck = doctorErrors();
      expect(errorsCheck.state).toBe('fails');
      expect(errorsCheck.says).toContain("Worker 'Bare': the script did not start");

      noteFault('The ground makers did not load', 'network');
      resolveFault('The ground makers did not load');
      const both = bareStatus(flat);
      expect(both.faults).toEqual(["Worker 'Bare': the script did not start"]);
      expect(both.pastFaults).toEqual(['The ground makers did not load']);
      const bothLines = formatStatusLines(both);
      expect(bothLines).toContain("Faults (1) Worker 'Bare': the script did not start");
      expect(bothLines).toContain('Past faults (1) The ground makers did not load');
      expect(bareReading(flat)).toContain('Past faults (1) The ground makers did not load');
      const bothDoctor = doctorErrors();
      expect(bothDoctor.state).toBe('fails');
      expect(bothDoctor.says).toContain('1 past: The ground makers did not load');

      resolveFault("Worker 'Bare': the script did not start");
      const pastOnly = bareStatus(flat);
      expect(pastOnly.faults).toEqual([]);
      expect(pastOnly.pastFaults).toEqual(["Worker 'Bare': the script did not start", 'The ground makers did not load']);
      const pastHud = bareReading(flat);
      expect(pastHud.split('\n')[0]).toContain('Late 2   1 still coming');
      expect(pastHud.split('\n')[0]).not.toContain('not in yet');
      expect(pastHud).toContain('Faults none');
      expect(pastHud).toContain("Past faults (2) Worker 'Bare': the script did not start; The ground makers did not load");
      const pastDoctor = doctorErrors();
      expect(pastDoctor.state).toBe('healthy');
      expect(pastDoctor.says).toContain('2 past:');
    } finally {
      consoleError.mockRestore();
      workerFaults.splice(0, workerFaults.length, ...saved);
    }
  });

  it('answers the registered status verb from the same statusOf snapshot', async () => {
    const flat = fakeRenderer();
    const session = { flat, gpu: { faults: {} }, camera: {}, clock: { now: 0n }, debug: {} } as unknown as BareSession;
    const visit = agentVisit(session, () => ({}), () => ({}), async () => ({}) as never);
    const { card } = verbNamed('status')!;
    const reply = await card.answer({ args: [], flags: {}, agent: visit } as never);
    expect(reply.ok).toBe(true);
    if (reply.ok) {
      expect(reply.value).toEqual(statusOf(session));
    }
  });
});
