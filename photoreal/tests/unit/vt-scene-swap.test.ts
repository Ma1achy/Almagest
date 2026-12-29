import { expect, it } from 'vitest';
import { VtHost } from '../../src/photometric/volume/host';
import type { Hvic } from '../../src/photometric/volume/hvic';

// Scene builds overlap. One that was superseded can finish last, and must
// leave the buffers that every scene shares alone.
it('only the current scene writes the shared buffers, whatever order builds finish in', async () => {
  const log: string[] = [];
  const finish: Record<string, () => void> = {};
  const host = Object.assign(Object.create(VtHost.prototype), {
    scene: null, emptyKey: '', building: '', fills: 0, bandGen: 0, bandSolvingKey: '',
    built: Promise.resolve(), bandBuilt: Promise.resolve(),
    destroyScene: (s: { key: string }) => log.push(`destroy ${s.key}`),
    build: ({ key }: { key: string }) => new Promise(done => {
      finish[key] = () => done({ key, commit: () => log.push(`commit ${key}`) });
    }),
  }) as VtHost;
  const set = (key: string) => host.setScene({ key } as Parameters<VtHost['setScene']>[0]);
  set('old');
  set('new');
  finish.new!();
  await host.whenBuilt();
  finish.old!();
  await new Promise(r => setTimeout(r));
  expect(log).toEqual(['commit new', 'destroy old']);
  expect(host.sceneKey).toBe('new');
});

it('activates HVIC atomically on scene swap and never mixes old scene with new light during overlapping builds', async () => {
  const log: string[] = [];
  let activeBank = 0xffffffff;
  let activeKey = '';
  const hvic = {
    pending: false,
    get activeBankIndex() { return activeBank; },
    activate(sc: { key: string }, bands: string, bank: number) {
      activeBank = bank;
      activeKey = `${sc.key}|${bands}`;
      log.push(`activate ${sc.key} bank=${bank}`);
    },
    deactivate() {
      activeBank = 0xffffffff;
      activeKey = '';
      log.push('deactivate');
    },
  } as unknown as Hvic;

  const finish: Record<string, () => void> = {};
  const host = Object.assign(Object.create(VtHost.prototype), {
    scene: null, emptyKey: '', building: '', fills: 0, bandGen: 0, bandSolvingKey: '',
    built: Promise.resolve(), bandBuilt: Promise.resolve(),
    hvic,
    destroyScene: (s: { key: string }) => log.push(`destroy ${s.key}`),
    build: ({ key }: { key: string }) => new Promise(done => {
      const targetBank = activeBank === 0 ? 1 : 0;
      log.push(`build-start ${key} bank=${targetBank}`);
      finish[key] = () => {
        log.push(`solve-done ${key} bank=${targetBank}`);
        done({
          key,
          tree: { roots: [{}] },
          hvicBank: targetBank,
          hvicBands: 'vis',
          lightsFrozen: true,
          pendingLight: [],
          commit: () => log.push(`commit ${key}`),
        });
      };
    }),
  }) as VtHost;

  const set = (key: string) => host.setScene({ key } as Parameters<VtHost['setScene']>[0]);

  // 1) First scene A solves HVIC before committing; first frame sees complete lighting immediately.
  set('A');
  expect(activeBank).toBe(0xffffffff);
  finish.A!();
  await host.whenBuilt();
  expect(host.sceneKey).toBe('A');
  expect(activeBank).toBe(0);
  expect(activeKey).toBe('A|vis');
  expect(hvic.pending).toBe(false);

  // 2) Overlapping builds B then C while A is live on bank 0:
  // A remains completely intact on bank 0 until C finishes; B never commits or activates.
  set('B');
  set('C');
  expect(host.sceneKey).toBe('A');
  expect(activeBank).toBe(0);
  finish.C!();
  await host.whenBuilt();
  expect(host.sceneKey).toBe('C');
  expect(activeBank).toBe(1);
  expect(activeKey).toBe('C|vis');
  finish.B!();
  await new Promise(r => setTimeout(r));
  expect(host.sceneKey).toBe('C');
  expect(activeBank).toBe(1);
  expect(log).toEqual([
    'build-start A bank=0',
    'solve-done A bank=0',
    'commit A',
    'activate A bank=0',
    'build-start B bank=1',
    'build-start C bank=1',
    'solve-done C bank=1',
    'destroy A',
    'commit C',
    'activate C bank=1',
    'solve-done B bank=1',
    'destroy B',
  ]);
});

it('keeps old complete lighting during IR/band toggles and never re-solves on camera moves', async () => {
  const log: string[] = [];
  let activeBank = 0;
  let activeGen = 'A|vis|0,0,0,0,0,0,0,0,0,0,0';
  let solveCalls = 0;
  let releaseBandSolve!: () => void;
  const tree = { roots: [{ first: 0, dims: [1, 1, 1] }], systems: [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]], count: 1, uploaded: 1, dirty: new Set() };
  const hvic = {
    pending: false,
    get activeBankIndex() { return activeBank; },
    matches: (t: unknown, gen: string) => t === tree && gen === activeGen,
    solveAll: async () => {
      solveCalls++;
      const target = activeBank === 0 ? 1 : 0;
      log.push(`band-solve-start bank=${target} active=${activeBank}`);
      await new Promise<void>(r => { releaseBandSolve = r; });
      log.push(`band-solve-end bank=${target} active=${activeBank}`);
      return target;
    },
    activate: (sc: { key: string }, bands: string, bank: number) => {
      activeBank = bank;
      activeGen = `${sc.key}|${bands}`;
      log.push(`band-activate bank=${bank}`);
    },
  } as unknown as Hvic;

  const sc = {
    key: 'A', tree, packets: [[]], content: [{}], prims: [], primsAt: 1,
    res: { select: () => [] },
    lightsFrozen: true, pendingLight: [], bg: {} as GPUBindGroup,
  };
  const host = Object.assign(Object.create(VtHost.prototype), {
    device: { queue: { writeBuffer: () => {} } },
    frame: {},
    scene: sc, emptyKey: '', building: 'A', fills: 0, frameIndex: 0,
    lastIr: 'vis', tableRows: new Float32Array(24),
    built: Promise.resolve(), bandBuilt: Promise.resolve(), hvicLock: Promise.resolve(),
    bandGen: 0, bandSolvingKey: '',
    hvic,
    hvicInputs: {
      froxelBg: () => ({} as GPUBindGroup),
      encodeSpectra: () => {},
      waitSources: () => Promise.resolve(),
    },
    upload: () => {},
    bindGroup: () => sc.bg,
  }) as VtHost;

  // Moving the camera across poses must never trigger a re-solve.
  const enc = {} as GPUCommandEncoder;
  host.encode(enc, [0, 0, 0], [1, 0, 0], 1e-3, null, false, true, false, true);
  host.encode(enc, [1, 2, 0.1], [-0.5, 0.2, 0], 2e-3, null, false, true, false, true);
  expect(solveCalls).toBe(0);
  expect(activeBank).toBe(0);

  // Switching IR bands launches a background solve into bank 1 while keeping bank 0 active.
  (host as unknown as { lastIr: string }).lastIr = 'jwst_ir';
  host.encode(enc, [1, 2, 0.1], [0, 0, 0], 2e-3, null, false, true, false, true);
  await Promise.resolve();
  await Promise.resolve();
  expect(solveCalls).toBe(1);
  expect(activeBank).toBe(0); // Old complete bank still active while solving!

  releaseBandSolve();
  await host.whenBuilt();
  expect(activeBank).toBe(1);
  expect(log).toEqual([
    'band-solve-start bank=1 active=0',
    'band-solve-end bank=1 active=0',
    'band-activate bank=1',
  ]);
});
