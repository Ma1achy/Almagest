// The benchmark's fixed scenario set: scenes, optics modes, canvas modes and
// suites. This is the one place to change what the benchmark runs. Bump
// SCENARIO_SET_VERSION on any change here or in the flights it names
// (tests/motion-paths.ts), so reports from different sets are never compared
// as like for like. Plain data: a native build can read the same table.

export const SCENARIO_SET_VERSION = '2026-12-18.2';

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

/** In run order: every DPR 1 run lands before the larger, riskier native canvas. */
export const CANVASES: readonly BenchCanvas[] = [
  {id: 'dpr1', scale: 1},
  {id: 'native', scale: 'native'},
];

/**
 * The frame-rate gate: the flight phase in the survey look at DPR 1 (what
 * the app draws today), against one 60 Hz frame. Groups are SCENES.group.
 */
export const GATE = {phase: 'flight', optics: 'survey', canvas: 'dpr1', budgetMs: 16.7} as const;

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
 * The suite's runs in four passes: survey at DPR 1 (the gate), the other
 * optics at DPR 1, then the same two at native size. Each pass is grouped
 * by scene in SCENES order so a scene loads once per pass. A device that
 * cannot take the heavier optics or the larger canvas has already recorded
 * the gate.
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
  for (const canvas of CANVASES) for (const survey of [true, false]) for (const scene of SCENES) for (const optics of OPTICS) {
    const id = `${scene.id}/${optics.id}/${canvas.id}`;
    if ((optics.id === 'survey') === survey && wanted.has(id)) runs.push({id, scene, optics, canvas});
  }
  return runs;
}
