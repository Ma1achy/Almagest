import { mulberry32 } from '../../../core/random/mulberry';
import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault } from '../../../universe/address/faces';
import { defaultStoreBudget, MemoryLedger } from '../memory/ledger';
import { shareField } from '../memory/inspect';
import { packCrowdScene } from './pack';
import { evaluateReferenceCrowd } from './reference';
import { CrowdStream } from './stream';
import {
  ALL_CROWD_SWITCHES,
  MAX_INSTANCES_PER_SLICE,
  type CrowdArchetypeSpec,
  type CrowdCounts,
  type CrowdSwitches,
} from './types';

export type CrowdVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface CrowdVerbAsk {
  readonly args: readonly string[];
  readonly seed: number;
}

export interface CrowdDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

export interface LiveCrowdReader {
  counts(): CrowdCounts | undefined;
  switches(): CrowdSwitches;
}

let activeCrowdReader: LiveCrowdReader | undefined;

export function attachCrowdReader(reader: LiveCrowdReader | undefined): void {
  activeCrowdReader = reader;
}

export function readCrowdCounts(): CrowdCounts | undefined {
  return activeCrowdReader?.counts();
}

export type DistributionProfile = 'horizon' | 'blocks' | 'shell';

export interface CrowdSampleReport {
  readonly profile: DistributionProfile;
  readonly seed: number;
  readonly counts: CrowdCounts;
  readonly storeBytes: number;
  readonly activeBuckets: number;
  readonly units: Readonly<Record<string, string>>;
}

export function buildSeededCrowdSample(
  seed: number,
  profile: DistributionProfile,
  totalInstances = 1024,
): Result<CrowdSampleReport, CrowdVerbFault> {
  const rand = mulberry32(seed ^ (profile === 'horizon' ? 0x1111 : profile === 'blocks' ? 0x2222 : 0x3333));
  const ledger = new MemoryLedger(defaultStoreBudget(64 << 20));
  const stream = new CrowdStream(ledger);
  const archetype: CrowdArchetypeSpec = {
    key: 'archetype/' + profile,
    emittedWm2Sr: profile === 'shell' ? [0.15, 0.2, 0.3] : [0, 0, 0],
    transmission: 0,
    pointRadiusM: profile === 'shell' ? 12 : 2,
    lods: [
      { key: profile + '/lod0', indexCount: 192, firstIndex: 0, baseVertex: 0, resident: true, errorM: 0, lowerM: 0 },
      { key: profile + '/lod1', indexCount: 48, firstIndex: 192, baseVertex: 64, resident: true, errorM: 0.4, lowerM: 0.1 },
      { key: profile + '/lod2', indexCount: 12, firstIndex: 240, baseVertex: 96, resident: true, errorM: 2.0, lowerM: 0.3 },
      { key: profile + '/lod3', indexCount: 6, firstIndex: 252, baseVertex: 104, resident: true, errorM: 8.0, lowerM: 0.6 },
    ],
  };
  const registered = stream.registerArchetype(archetype, 'crowd-sample', 0);
  if (!registered.ok) return failed({ kind: 'outside-law', law: 'crowd-memory', says: registered.error.kind } as const);

  const cellCount = 8;
  const perCell = Math.max(1, Math.floor(totalInstances / cellCount));
  for (let c = 0; c < cellCount; c++) {
    const bandZ = profile === 'shell' ? 200 + c * 1500 : 20 + c * 220;
    const spreadX = profile === 'blocks' ? 120 : 600;
    const instances = [];
    for (let i = 0; i < perCell; i++) {
      const px = (rand() - 0.5) * spreadX * (1 + c * 0.6);
      const py = profile === 'shell' ? (rand() - 0.5) * spreadX : 0;
      const pz = bandZ + (rand() - 0.5) * 180;
      const radiusM = profile === 'shell' ? 6 + rand() * 8 : profile === 'blocks' ? 8 + rand() * 14 : 2 + rand() * 4;
      instances.push({
        archetypeIndex: 0,
        position: [px, py, pz] as [number, number, number],
        radiusM,
        scaleM: radiusM,
        rotation: [0, 0, 0, 1] as [number, number, number, number],
        reflectance: [0.3 + rand() * 0.4, 0.35 + rand() * 0.35, 0.25 + rand() * 0.3] as readonly [number, number, number],
        emittedScale: profile === 'shell' ? 1 : 0,
        keepPoint: profile === 'shell',
      });
    }
    const admitted = stream.admitCell({
      key: `${profile}/cell-${c}`,
      owner: 'crowd-sample',
      frameIndex: 0,
      center: [0, 0, bandZ],
      radiusM: spreadX * (1 + c * 0.6),
      instances,
    }, 0);
    if (!admitted.ok) return failed({ kind: 'outside-law', law: 'crowd-memory', says: admitted.error.kind } as const);
  }
  stream.stepStream(0, 10, totalInstances + 64, 64 << 20);
  const built = stream.buildSceneInput(
    { width: 960, height: 600, nearM: 0.05, targetErrorPx: 1, minSizePx: 1, logDepthSpan: 32 },
    ALL_CROWD_SWITCHES,
  );
  if (!built.ok) return failed({ kind: 'outside-law', law: 'crowd-stream', says: built.error.says } as const);
  const packed = packCrowdScene(built.value, undefined, 700, 64 << 20);
  if (!packed.ok) return failed({ kind: 'outside-law', law: 'crowd-pack', says: packed.error.kind } as const);
  const ref = evaluateReferenceCrowd(built.value, undefined, 700);
  return succeeded({
    profile,
    seed,
    counts: { ...ref.counts, slices: packed.value.slices.length, bufferBytes: packed.value.bufferBytes },
    storeBytes: ledger.bytes,
    activeBuckets: ref.counts.activeBuckets,
    units: {
      sentInstances: 'instances',
      drawnInstances: 'instances',
      hiddenInstances: 'instances',
      trianglesDrawn: 'triangles',
      bufferBytes: 'bytes',
      storeBytes: 'bytes',
    },
  });
}

export function answerCrowdsVerb(
  ask: CrowdVerbAsk,
  reader: LiveCrowdReader | undefined = activeCrowdReader,
): Result<unknown, CrowdVerbFault> {
  const action = ask.args[0] ?? 'stats';
  if (!['stats', 'passes', 'why', 'proof'].includes(action)) {
    return failed({ kind: 'usage', say: 'Use crowds [stats|passes|why|proof] [horizon|blocks|shell].' });
  }
  if (action === 'passes') {
    const active = reader?.switches() ?? ALL_CROWD_SWITCHES;
    return succeeded({
      switches: active,
      maxInstancesPerSlice: MAX_INSTANCES_PER_SLICE,
      units: { maxInstancesPerSlice: 'instances' },
    });
  }
  if (action === 'proof') {
    const arg = ask.args[1] ?? 'horizon';
    if (arg !== 'horizon' && arg !== 'blocks' && arg !== 'shell') {
      return failed({ kind: 'usage', say: 'Choose a profile: horizon, blocks or shell.' });
    }
    return buildSeededCrowdSample(ask.seed, arg);
  }
  const live = reader?.counts();
  if (!live) {
    const sample = buildSeededCrowdSample(ask.seed, 'horizon', 512);
    if (!sample.ok) return sample;
    return succeeded({
      attached: false,
      note: 'No live crowd host is running in this process; showing a seeded reference sample.',
      ...sample.value,
    });
  }
  return succeeded({
    attached: true,
    counts: live,
    switches: reader?.switches() ?? ALL_CROWD_SWITCHES,
    units: {
      sentInstances: 'instances',
      drawnInstances: 'instances',
      hiddenInstances: 'instances',
      trianglesDrawn: 'triangles',
      bufferBytes: 'bytes',
      slices: 'slices',
    },
  });
}

export function checkCrowds(seed: number, reader: LiveCrowdReader | undefined = activeCrowdReader): CrowdDoctorLine {
  const live = reader?.counts();
  if (live) {
    const balanced = live.drawnInstances + live.hiddenInstances === live.sentInstances;
    if (!balanced) {
      return {
        of: 'crowds',
        state: 'fails',
        says: `Count mismatch: drawn ${live.drawnInstances} + hidden ${live.hiddenInstances} != sent ${live.sentInstances}`,
        next: 'crowds stats',
      };
    }
    return {
      of: 'crowds',
      state: 'healthy',
      says: `${live.drawnInstances}/${live.sentInstances} drawn, ${live.hiddenInstances} hidden (${live.trianglesDrawn} triangles, ${live.bufferBytes} bytes)`,
      next: 'crowds why',
    };
  }
  const sample = buildSeededCrowdSample(seed, 'horizon', 256);
  if (!sample.ok) {
    const why = sample.error.kind === 'outside-law' ? sample.error.says : sample.error.kind;
    return { of: 'crowds', state: 'fails', says: why, next: 'crowds proof horizon' };
  }
  const c = sample.value.counts;
  return {
    of: 'crowds',
    state: 'healthy',
    says: `Reference sample ready: ${c.drawnInstances} drawn, ${c.hiddenInstances} hidden of ${c.sentInstances} sent (${c.bufferBytes} bytes)`,
    next: 'crowds proof horizon',
  };
}

export const crowdDrawnField = shareField(
  'things.crowd-drawn',
  'Crowd drawn share',
  'instance',
  'one counter read',
  'Surviving crowd instances divided by submitted crowd instances after chip culling',
  () => {
    const c = readCrowdCounts();
    return c && c.sentInstances > 0 ? c.drawnInstances / c.sentInstances : 0;
  },
);
