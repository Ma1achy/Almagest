// The benchmark's fixed scenario set: scenes, optics modes, canvas modes and
// suites. This is the one place to change what the benchmark runs. Bump
// SCENARIO_SET_VERSION on any change here or in the flights it names
// (tests/motion-paths.ts), so reports from different sets are never compared
// as like for like. Plain data: a native build can read the same table.

export const SCENARIO_SET_VERSION = '2026-12-19.1';

/** Poses per second of the scripted flights (tests/motion-paths.ts). */
export const POSE_RATE_HZ = 60;

export type SceneGroup = 'inside' | 'outside' | 'multi';

export interface BenchScene {
  id: string;
  group: SceneGroup;
  /** Scenario preset to load first. */
  preset: string;
  /** Flight name in tests/motion-paths.ts (`origin`, `trajectory`). */
  path: string;
  /** Uses the motion-paths rigid group of three galaxies (params.placements). */
  placements?: boolean;
}

export const SCENES: readonly BenchScene[] = [
  {id: 'sun', group: 'inside', preset: 'milky_way', path: 'sun'},
  {id: 'arm', group: 'inside', preset: 'milky_way', path: 'arm'},
  {id: 'disc', group: 'inside', preset: 'milky_way', path: 'disc'},
  {id: 'close', group: 'outside', preset: 'milky_way', path: 'close'},
  {id: 'edge', group: 'outside', preset: 'milky_way', path: 'edge'},
  {id: 'i60', group: 'outside', preset: 'milky_way', path: 'i60'},
  {id: 'face', group: 'outside', preset: 'milky_way', path: 'face'},
  {id: 'antennae', group: 'multi', preset: 'antennae_merger', path: 'antennae_merger'},
  {id: 'minor', group: 'multi', preset: 'rosse_merger_minor', path: 'rosse_merger_minor'},
  {id: 'triple', group: 'multi', preset: 'spiral', path: 'triple', placements: true},
];

export interface BenchOptics {
  id: string;
  label: string;
  /** Observe-library device name (src/graph/observe.ts, src/ui/device-picker.ts); null keeps the scenario's camera. */
  device: string | null;
  /** Applied after the device. Film metering reads wall-clock time, so film pins a manual exposure. */
  obs?: Record<string, unknown>;
}

export const OPTICS: readonly BenchOptics[] = [
  {id: 'survey', label: 'Default survey', device: null},
  {id: 'hst', label: 'Hubble ACS', device: 'Hubble ACS'},
  {id: 'film', label: 'Film · CineStill 800T (halation, grain)', device: 'Canon AE-1 · CineStill 800T',
    obs: {filmAutomatic: false, filmExposureIndex: 1}},
  {id: 'eye', label: 'Human eye', device: 'Human eye'},
];

export interface BenchCanvas {
  id: string;
  /** 'native' multiplies the CSS size by devicePixelRatio. The app itself draws at CSS pixels. */
  scale: 'native' | 1;
}

/** Within each optics pass a scene runs at DPR 1 before the larger, riskier native canvas. */
export const CANVASES: readonly BenchCanvas[] = [
  {id: 'dpr1', scale: 1},
  {id: 'native', scale: 'native'},
];

export interface GateSpec {
  phase: 'flight';
  optics: string;
  canvas: string;
  budgetMs: number;
}

/**
 * The frame-rate gate: the flight phase in the survey look at native device
 * resolution, against one 60 Hz frame. Groups are SCENES.group.
 */
export const GATE: GateSpec = {phase: 'flight', optics: 'survey', canvas: 'native', budgetMs: 16.7};

/** The secondary line: the same gate at DPR 1 (CSS pixels, upscaled). */
export const GATE_DPR1: GateSpec = {...GATE, canvas: 'dpr1'};

/** Every run freezes detector noise so frames are repeatable. */
export const FIXED_OBS: Record<string, unknown> = {freezeDetectorNoise: true};

export interface BenchSuite {
  id: string;
  label: string;
  /** Scene x optics x canvas blocks; the union runs in planRuns order. */
  blocks: {scenes: string[] | '*'; optics: string[]; canvases: string[]}[];
  /** Truncate each phase to this many poses (short spec suite). */
  maxPoses?: {flight: number; hold: number; reverse: number};
  /** Scene and seconds per block of the profiling on/off comparison; null skips it. */
  overhead: {scene: string; canvas: string; blockFrames: number; blocks: number} | null;
  /** Measure model and detector edits once per scene. */
  edits: boolean;
  /** Give up waiting for a scene to converge after this long. */
  settleTimeoutMs: number;
}

export const SUITES: readonly BenchSuite[] = [
  {
    id: 'standard', label: 'Standard',
    blocks: [
      {scenes: '*', optics: ['survey'], canvases: ['native', 'dpr1']},
      {scenes: ['sun', 'i60', 'antennae'], optics: ['hst', 'film', 'eye'], canvases: ['native', 'dpr1']},
    ],
    overhead: {scene: 'i60', canvas: 'dpr1', blockFrames: 90, blocks: 4},
    edits: true,
    settleTimeoutMs: 20000,
  },
  {
    id: 'full', label: 'Full (every scene in every optics mode)',
    blocks: [{scenes: '*', optics: ['survey', 'hst', 'film', 'eye'], canvases: ['native', 'dpr1']}],
    overhead: {scene: 'i60', canvas: 'dpr1', blockFrames: 90, blocks: 4},
    edits: true,
    settleTimeoutMs: 20000,
  },
  {
    id: 'gate', label: 'Gate (survey only, native and DPR 1)',
    blocks: [{scenes: '*', optics: ['survey'], canvases: ['native', 'dpr1']}],
    overhead: null,
    edits: false,
    settleTimeoutMs: 20000,
  },
  {
    id: 'short', label: 'Short (test)',
    blocks: [{scenes: ['i60'], optics: ['survey', 'film'], canvases: ['dpr1']}, {scenes: ['i60'], optics: ['survey'], canvases: ['native']}],
    maxPoses: {flight: 30, hold: 20, reverse: 10},
    overhead: {scene: 'i60', canvas: 'dpr1', blockFrames: 20, blocks: 2},
    edits: true,
    settleTimeoutMs: 8000,
  },
];

export interface PlannedRun {
  id: string;
  scene: BenchScene;
  optics: BenchOptics;
  canvas: BenchCanvas;
}

function byId<T extends {id: string}>(list: readonly T[], id: string, kind: string): T {
  const found = list.find(x => x.id === id);
  if (!found) throw new Error(`Unknown benchmark ${kind} ${id}`);
  return found;
}

export function findSuite(id: string): BenchSuite {
  return byId(SUITES, id, 'suite');
}

/**
 * The suite cut down to the listed scenes, optics and canvases (null keeps
 * all), for profiling one case. Keeps the suite id, so a reload resumes it
 * from the same plan when the page passes the same filter again.
 */
export function restrictSuite(suite: BenchSuite, only: {scenes?: string[] | null; optics?: string[] | null; canvases?: string[] | null}): BenchSuite {
  const keep = (list: string[], wanted?: string[] | null) => wanted?.length ? list.filter(x => wanted.includes(x)) : list;
  const blocks = suite.blocks.map(b => ({
    scenes: keep(b.scenes === '*' ? SCENES.map(s => s.id) : b.scenes, only.scenes),
    optics: keep(b.optics, only.optics),
    canvases: keep(b.canvases, only.canvases),
  })).filter(b => b.scenes.length && b.optics.length && b.canvases.length);
  const overhead = suite.overhead && (!only.scenes?.length || only.scenes.includes(suite.overhead.scene)) &&
    (!only.canvases?.length || only.canvases.includes(suite.overhead.canvas)) ? suite.overhead : null;
  return {...suite, blocks, overhead};
}

/**
 * The suite's runs in four passes: survey at DPR 1, survey at native size
 * (the gate), then the other optics at DPR 1 and at native size. Each pass
 * is grouped by scene in SCENES order so a scene loads once per pass. DPR 1
 * goes first in each look so a device that cannot take the larger canvas
 * has a smaller run to project from and has still recorded the DPR 1 line.
 */
export function planRuns(suite: BenchSuite): PlannedRun[] {
  const wanted = new Set<string>();
  for (const block of suite.blocks) {
    const scenes = block.scenes === '*' ? SCENES.map(s => s.id) : block.scenes;
    for (const scene of scenes) for (const optics of block.optics) for (const canvas of block.canvases) {
      byId(SCENES, scene, 'scene');
      byId(OPTICS, optics, 'optics');
      byId(CANVASES, canvas, 'canvas');
      wanted.add(`${scene}/${optics}/${canvas}`);
    }
  }
  const runs: PlannedRun[] = [];
  for (const survey of [true, false]) for (const canvas of CANVASES) for (const scene of SCENES) for (const optics of OPTICS) {
    const id = `${scene.id}/${optics.id}/${canvas.id}`;
    if ((optics.id === 'survey') === survey && wanted.has(id)) runs.push({id, scene, optics, canvas});
  }
  return runs;
}
