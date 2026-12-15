/**
 * The renderer's per-frame GPU work as pass graphs (migration step J2). Three graphs share one
 * set of pass declarations:
 *
 * Display runs scene composition and telescope before the detector and display.
 * Linear readback can stop at raster, scene or optics. Fixtures copy raw emission.
 *
 * `lodWarmupGraph` is the LOD spawn on its own, for the linear readback's warm-up submits.
 *
 */

import type { TelescopePass } from './telescope';
import { type RasterVariantTap, type SessionLinearTap, STAGE_TAPS } from '../observe/stages';
import { PassGraph, type PassDecl, type ResourceDecl, type TimedContext } from './pass-graph';
import { EXT_VOL_NX, EXT_VOL_NY, EXT_VOL_NZ } from '../generated/abi';
import type { DustVolume } from '../dust-volume';

export { EXT_VOL_NX, EXT_VOL_NY, EXT_VOL_NZ };
export const MAX_LOD_PASSES = 5;

/** GPU objects the passes bind, resolved by the renderer just before each execution. */
export interface FrameBindings {
  lodPipe: GPUComputePipeline;
  lodPassBgs: (GPUBindGroup | null)[];
  clearTilesPipe: GPUComputePipeline;
  clearBg: GPUBindGroup;
  splatExtVolPipe: GPUComputePipeline;
  splatExtVolBg: GPUBindGroup;
  resolveExtVolPipe: GPUComputePipeline;
  resolveExtVolBg: GPUBindGroup;
  extAccumBuf: GPUBuffer;
  cullCountPipe: GPUComputePipeline;
  cullBg: GPUBindGroup;
  dustVolume: DustVolume;
  precomputeLightPipe: GPUComputePipeline;
  precomputeLightBg: GPUBindGroup;
  prefixTilesPipe: GPUComputePipeline;
  prefixBg: GPUBindGroup;
  scatterTilesPipe: GPUComputePipeline;
  scatterBg: GPUBindGroup;
  sortTilesPipe: GPUComputePipeline;
  sortBg: GPUBindGroup[];
  rasterTilesPipe: GPUComputePipeline;
  rasterBg: GPUBindGroup[];
  spillPipe: GPUComputePipeline;
  spillBg: GPUBindGroup;
  spillDispatch: GPUBuffer;
  godRayPipe: GPUComputePipeline;
  godRayBg: GPUBindGroup;
  godRayBilateralPipe: GPUComputePipeline;
  godRayBilateralBg: GPUBindGroup;
  autoExpClearPipe: GPUComputePipeline;
  autoExpClearBg: GPUBindGroup;
  autoExpHistPipe: GPUComputePipeline;
  autoExpHistBg: GPUBindGroup;
  autoExpAdaptPipe: GPUComputePipeline;
  autoExpAdaptBg: GPUBindGroup;
  skyDisplayPipe: GPURenderPipeline;
  skyDisplayBg: GPUBindGroup;
  opticsPipe: GPURenderPipeline;
  opticsBg: GPUBindGroup;
  fieldTilePipe: GPUComputePipeline;
  fieldTileBg: GPUBindGroup;
  skyLinearPipe: GPURenderPipeline;
  skyLinearBg: GPUBindGroup;
  fgEmissionBuf: GPUBuffer;
}

/** One LOD spawn dispatch: a run of tasks at one child level, with its uniform slot. */
export interface LodDispatch {
  passSlot: number;
  workgroups: number;
}

/** Per-execution inputs. The renderer keeps one and refreshes it each frame. */
export interface FrameContext extends TimedContext {
  b: FrameBindings;
  timestampWrites: (slot: number, enabled: boolean) => GPUComputePassTimestampWrites | undefined;
  renderTimestampWrites: (
    slot: number,
    enabled: boolean,
  ) => GPURenderPassTimestampWrites | undefined;
  tsOn: boolean;

  lodDispatches: readonly LodDispatch[];

  activeSlots: number;
  tilesX: number;
  tilesY: number;
  numTiles: number;
  halfW: number;
  halfH: number;
  width: number;
  height: number;

  buildExtVolume: boolean;
  enableVolumetrics: boolean;
  enableGodRays: boolean;
  tileField?: boolean;
  runAutoExposure: boolean;

  telescope?: TelescopePass;
  filterLayer?: number;
  filterRaster?: GPUBuffer;
  /** Canvas view for `displayGraph`. */
  displayTarget: GPUTextureView | null;
  /** rgba32float target and its mappable copy for `linearGraph`. */
  linearTarget: GPUTexture | null;
  linearReadback: { buffer: GPUBuffer; bytesPerRow: number } | null;
  /** Mappable copy of the raw emission buffer for `fixtureGraph`. */
  fixtureReadback: { buffer: GPUBuffer; bytes: number } | null;
}

export function createFrameContext(
  b: FrameBindings,
  timestampWrites: FrameContext['timestampWrites'],
  renderTimestampWrites: FrameContext['renderTimestampWrites'],
): FrameContext {
  return {
    b,
    timestampWrites,
    renderTimestampWrites,
    tsOn: false,
    lodDispatches: [],
    activeSlots: 0,
    tilesX: 0,
    tilesY: 0,
    numTiles: 0,
    halfW: 0,
    halfH: 0,
    width: 0,
    height: 0,
    buildExtVolume: false,
    enableVolumetrics: false,
    enableGodRays: false,
    runAutoExposure: false,
    displayTarget: null,
    linearTarget: null,
    linearReadback: null,
    fixtureReadback: null,
  };
}

// --------------------------------------------------------------------------- resources

const upload = (kind: 'buffer' | 'texture' = 'buffer'): ResourceDecl => ({
  kind,
  origin: 'upload',
});
const pass = (kind: 'buffer' | 'texture' = 'buffer'): ResourceDecl => ({ kind, origin: 'pass' });
const persistent = (kind: 'buffer' | 'texture' = 'buffer'): ResourceDecl => ({
  kind,
  origin: 'persistent',
});
const transient = (kind: 'buffer' | 'texture'): ResourceDecl => ({ kind, origin: 'transient' });

/**
 * Every resource a pass binds. Uploads are written by the CPU before the graph runs. Persistent
 * resources are read by some pass in frames where their writer is disabled, so the reader sees
 * the last frame's (or the initial) contents; that is today's behaviour, kept as is.
 */
export const FRAME_RESOURCES = {
  obs: upload(),
  skyExtra: upload(),
  fieldTable: upload(),
  volUniform: upload(),
  camOptics: upload(),
  autoExpUniform: upload(),
  bandLut: upload(),
  lodUniform: upload(),
  spawnQueue: upload(),
  residuals: upload(),
  lodWeights: upload(),
  // Uploaded (macro splats and stars) and written in place by the LOD spawn.
  splats: upload(),
  sceneTarget: pass('texture'),
  telescopeFlux: persistent(),
  // Baked once at init.
  turb3d: persistent('texture'),

  tileCounts: pass(),
  spillDispatch: pass(),
  tileCursors: pass(),
  tileOffsets: pass(),
  tileEntries: pass(),
  tileBounds: pass(),
  projPrims: pass(),
  extAccum: pass(),
  // Dust clipmap levels, per-splat dust emission and the march outputs.
  dustEmit: pass(),
  dustVolume: pass('texture'),
  fgEmission: pass(),
  fgTrans: pass(),
  godRayHalfA: pass('texture'),
  autoExpHist: pass(),

  // The lighting and god-ray passes share the extinction volume.
  ext3d: persistent('texture'),
  // Written only when volumetrics and the extinction volume are both on; the raster binds it always.
  splatLightCache: persistent(),
  // Written only in display frames; the compose binds them always.
  godRayHalfB: persistent('texture'),
  autoExpState: persistent(),

  displayTarget: transient('texture'),
  linearTarget: transient('texture'),
  linearReadback: transient('buffer'),
  fixtureReadback: transient('buffer'),
} as const satisfies Record<string, ResourceDecl>;

type R = keyof typeof FRAME_RESOURCES;
type FramePass = PassDecl<FrameContext> & { reads: readonly R[]; writes: readonly R[] };

const blocks = (n: number): number => Math.ceil(Math.max(n, 1) / 64);

function compute(
  enc: GPUCommandEncoder,
  ctx: FrameContext,
  slot: number,
  pipe: GPUComputePipeline,
  bg: GPUBindGroup,
  x: number,
  y?: number,
  z?: number,
): void {
  const p = enc.beginComputePass({ timestampWrites: ctx.timestampWrites(slot, ctx.tsOn) });
  p.setPipeline(pipe);
  p.setBindGroup(0, bg);
  if (y === undefined) p.dispatchWorkgroups(x);
  else p.dispatchWorkgroups(x, y, z);
  p.end();
}

// --------------------------------------------------------------------------- passes

/** LOD child synthesis, one compute pass per child level (timestamp slots 0..4). */
export const lodSpawnPass: FramePass = {
  name: 'lod-spawn',
  reads: ['lodUniform', 'spawnQueue'],
  writes: ['splats'],
  enabled: (ctx) => ctx.lodDispatches.length > 0,
  encode: (enc, ctx) => {
    let mask = 0;
    for (const d of ctx.lodDispatches) {
      const p = enc.beginComputePass({
        timestampWrites: ctx.timestampWrites(d.passSlot, ctx.tsOn),
      });
      p.setPipeline(ctx.b.lodPipe);
      p.setBindGroup(0, ctx.b.lodPassBgs[d.passSlot]!);
      p.dispatchWorkgroups(d.workgroups);
      p.end();
      if (ctx.tsOn) mask |= 1 << d.passSlot;
    }
    return mask;
  },
};

/** Pass 1a: clear tile counts and cursors. */
export const clearTilesPass: FramePass = {
  name: 'clear-tiles',
  reads: ['obs'],
  writes: ['tileCounts', 'tileCursors'],
  timestampSlots: [5],
  encode: (enc, ctx) =>
    compute(
      enc,
      ctx,
      5,
      ctx.b.clearTilesPipe,
      ctx.b.clearBg,
      Math.max(1, Math.ceil(ctx.numTiles / 256)),
    ),
};

/**
 * Pass 1b: splat the dual-cascade 96x96x64 extinction volume into the atomic accumulator. Runs
 * before the cull whenever 3D dust is on, so the cull and the compose sample this frame's volume.
 */
export const extVolumeSplatPass: FramePass = {
  name: 'ext-volume-splat',
  reads: ['obs', 'volUniform', 'splats', 'residuals', 'lodWeights'],
  writes: ['extAccum'],
  timestampSlots: [7],
  enabled: (ctx) => ctx.buildExtVolume,
  encode: (enc, ctx) => {
    enc.clearBuffer(ctx.b.extAccumBuf);
    compute(enc, ctx, 7, ctx.b.splatExtVolPipe, ctx.b.splatExtVolBg, blocks(ctx.activeSlots));
  },
};

/** Pass 1c: resolve the accumulator into the 3D extinction texture. */
export const extVolumeResolvePass: FramePass = {
  name: 'ext-volume-resolve',
  reads: ['extAccum'],
  writes: ['ext3d'],
  timestampSlots: [8],
  enabled: (ctx) => ctx.buildExtVolume,
  encode: (enc, ctx) =>
    compute(
      enc,
      ctx,
      8,
      ctx.b.resolveExtVolPipe,
      ctx.b.resolveExtVolBg,
      EXT_VOL_NX / 4,
      EXT_VOL_NY / 4,
      EXT_VOL_NZ / 4,
    ),
};

/** Pass 1d: ellipsoid setup, band LUT and tile counting. */
export const cullCountPass: FramePass = {
  name: 'cull-count',
  reads: ['obs', 'splats', 'residuals', 'bandLut', 'lodWeights'],
  writes: ['projPrims', 'tileBounds', 'tileCounts', 'dustEmit'],
  timestampSlots: [6],
  encode: (enc, ctx) =>
    compute(enc, ctx, 6, ctx.b.cullCountPipe, ctx.b.cullBg, blocks(ctx.activeSlots)),
};

/** Pass 1d': dust clipmap deposit and resolve (slot 30), then the half-resolution dust march (slot 29). */
export const dustVolumePass: FramePass = {
  name: 'dust-volume',
  reads: ['obs', 'volUniform', 'splats', 'residuals', 'lodWeights', 'dustEmit', 'ext3d'],
  writes: ['dustVolume'],
  timestampSlots: [29, 30],
  encode: (enc, ctx) => {
    const r = ctx.b.dustVolume.encode(
      enc, ctx.activeSlots, ctx.timestampWrites(30, ctx.tsOn), ctx.timestampWrites(29, ctx.tsOn));
    // A cached frame reports 0 for the pass it skipped, not the last run's time.
    return { skipped: (r.deposited ? 0 : 1 << 30) | (r.marched ? 0 : 1 << 29) };
  },
};

/** Pass 1e: per-splat light and shadow cache. */
export const splatLightingPass: FramePass = {
  name: 'splat-lighting',
  reads: [
    'obs',
    'volUniform',
    'splats',
    'residuals',
    'lodWeights',
    'projPrims',
    'tileBounds',
    'ext3d',
  ],
  writes: ['splatLightCache'],
  timestampSlots: [17],
  enabled: (ctx) => ctx.enableVolumetrics && ctx.buildExtVolume,
  encode: (enc, ctx) =>
    compute(
      enc,
      ctx,
      17,
      ctx.b.precomputeLightPipe,
      ctx.b.precomputeLightBg,
      blocks(ctx.activeSlots),
    ),
};

/** Pass 2: single-workgroup exclusive prefix sum across tiles. */
export const prefixTilesPass: FramePass = {
  name: 'prefix-tiles',
  reads: ['obs', 'tileCounts'],
  writes: ['tileOffsets', 'spillDispatch'],
  timestampSlots: [9],
  encode: (enc, ctx) => compute(enc, ctx, 9, ctx.b.prefixTilesPipe, ctx.b.prefixBg, 1),
};

/** Pass 3: atomic scatter into contiguous per-tile slices. */
export const scatterTilesPass: FramePass = {
  name: 'scatter-tiles',
  reads: ['obs', 'tileBounds', 'tileOffsets', 'tileCursors'],
  writes: ['tileEntries', 'tileCursors'],
  timestampSlots: [10],
  encode: (enc, ctx) =>
    compute(enc, ctx, 10, ctx.b.scatterTilesPipe, ctx.b.scatterBg, blocks(ctx.activeSlots), 16, 1),
};

// Each band has its own immutable row offset. A queue write between dispatches
// would change the offset for all dispatches in the submitted command buffer.
export const TILE_ROWS = 32;
function dispatchBands(pass: GPUComputePassEncoder, ctx: FrameContext, groups: GPUBindGroup[], strips = 1) {
  for (let y = 0; y < ctx.tilesY; y += TILE_ROWS) {
    pass.setBindGroup(0, groups[y / TILE_ROWS]!);
    pass.dispatchWorkgroups(ctx.tilesX, Math.min(TILE_ROWS, ctx.tilesY - y), strips);
  }
}

/** Match the raster grid so even 256 × 256 tiles fit the per-axis dispatch limit. */
export const sortTilesPass: FramePass = {
  name: 'sort-tiles',
  reads: ['obs', 'tileBounds', 'tileOffsets', 'tileCursors', 'tileEntries'],
  writes: ['tileOffsets', 'tileEntries'],
  timestampSlots: [11],
  encode: (enc, ctx) => {
    const p = enc.beginComputePass({ timestampWrites: ctx.timestampWrites(11, ctx.tsOn) });
    p.setPipeline(ctx.b.sortTilesPipe);
    dispatchBands(p, ctx, ctx.b.sortBg);
    p.end();
  },
};

/** Pass 5: 16x16 front-to-back f32 radiative integrator into the emission and transmittance buffers. */
export const rasterTilesPass: FramePass = {
  name: 'raster-tiles',
  reads: [
    'obs',
    'projPrims',
    'tileOffsets',
    'tileCursors',
    'spillDispatch',
    'tileEntries',
    'tileBounds',
    'turb3d',
    'volUniform',
    'splatLightCache',
    'dustVolume',
  ],
  writes: ['fgEmission', 'fgTrans', 'tileCursors', 'tileEntries'],
  timestampSlots: [12],
  encode: (enc, ctx) => {
    const p = enc.beginComputePass({ timestampWrites: ctx.timestampWrites(12, ctx.tsOn) });
    p.setPipeline(ctx.b.rasterTilesPipe);
    dispatchBands(p, ctx, ctx.b.rasterBg, 4);
    // Dispatch boundaries order storage accesses. Only after the first raster
    // has consumed its lists may spill workers reuse the pool.
    p.setPipeline(ctx.b.spillPipe);
    p.setBindGroup(0, ctx.b.spillBg);
    p.dispatchWorkgroupsIndirect(ctx.b.spillDispatch, 0);
    p.end();
  },
};

const godRaysOn = (ctx: FrameContext): boolean => ctx.enableGodRays && ctx.buildExtVolume;

/** Pass 5c: half-resolution 3D crepuscular ray march. */
export const godRayMarchPass: FramePass = {
  name: 'god-ray-march',
  reads: ['obs', 'volUniform', 'ext3d', 'turb3d'],
  writes: ['godRayHalfA'],
  timestampSlots: [14],
  enabled: godRaysOn,
  encode: (enc, ctx) =>
    compute(
      enc,
      ctx,
      14,
      ctx.b.godRayPipe,
      ctx.b.godRayBg,
      Math.ceil(ctx.halfW / 8),
      Math.ceil(ctx.halfH / 8),
      1,
    ),
};

/** Pass 5d: 3x3 optical-depth bilateral denoise of the ray march. */
export const godRayBilateralPass: FramePass = {
  name: 'god-ray-bilateral',
  reads: ['godRayHalfA'],
  writes: ['godRayHalfB'],
  timestampSlots: [15],
  enabled: godRaysOn,
  encode: (enc, ctx) =>
    compute(
      enc,
      ctx,
      15,
      ctx.b.godRayBilateralPipe,
      ctx.b.godRayBilateralBg,
      Math.ceil(ctx.halfW / 8),
      Math.ceil(ctx.halfH / 8),
      1,
    ),
};

/** Pass 5e: 4x4-strided log2-luminance histogram and temporal eye adaptation, one compute pass. */
export const autoExposurePass: FramePass = {
  name: 'auto-exposure',
  reads: ['obs', 'autoExpUniform', 'telescopeFlux'],
  writes: ['autoExpHist', 'autoExpState'],
  timestampSlots: [18],
  enabled: (ctx) => ctx.runAutoExposure,
  encode: (enc, ctx) => {
    const b = ctx.b;
    const p = enc.beginComputePass({ timestampWrites: ctx.timestampWrites(18, ctx.tsOn) });
    p.setPipeline(b.autoExpClearPipe);
    p.setBindGroup(0, b.autoExpClearBg);
    p.dispatchWorkgroups(1);

    p.setPipeline(b.autoExpHistPipe);
    p.setBindGroup(0, b.autoExpHistBg);
    p.dispatchWorkgroups(
      Math.max(1, Math.ceil(ctx.width / 64)),
      Math.max(1, Math.ceil(ctx.height / 64)),
      1,
    );

    p.setPipeline(b.autoExpAdaptPipe);
    p.setBindGroup(0, b.autoExpAdaptBg);
    p.dispatchWorkgroups(1);
    p.end();
  },
};

const COMPOSE_READS: readonly R[] = [
  'obs',
  'skyExtra',
  'fieldTable',
  'fgEmission',
  'fgTrans',
  'turb3d',
  'volUniform',
  'godRayHalfB',
  'camOptics',
];

/** Pass 6: detector and tone mapping into the canvas (timestamp slot 16). */
export const composeDisplayPass: FramePass = {
  name: 'compose-display',
  reads: ['telescopeFlux', 'obs', 'skyExtra', 'camOptics', 'autoExpState'],
  writes: ['displayTarget'],
  timestampSlots: [16],
  encode: (enc, ctx) => {
    const p = enc.beginRenderPass({
      colorAttachments: [
        {
          view: ctx.displayTarget!,
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        },
      ],
      timestampWrites: ctx.renderTimestampWrites(16, ctx.tsOn),
    });
    p.setPipeline(ctx.b.skyDisplayPipe);
    p.setBindGroup(0, ctx.b.skyDisplayBg);
    p.draw(3);
    p.end();
  },
};

/** Pass 6, linear variant: the same shader's linear entry into an rgba32float target. Untimed. */
export const composeLinearPass: FramePass = {
  name: 'compose-linear',
  reads: COMPOSE_READS,
  writes: ['linearTarget'],
  encode: (enc, ctx) => {
    const p = enc.beginRenderPass({
      colorAttachments: [
        {
          view: (ctx.telescope?.scene ?? ctx.linearTarget!).createView(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
        },
      ],
      timestampWrites: ctx.renderTimestampWrites(19, !!ctx.telescope && ctx.tsOn),
    });
    p.setPipeline(ctx.b.skyLinearPipe);
    p.setBindGroup(0, ctx.b.skyLinearBg);
    p.draw(3);
    p.end();
  },
};

const fieldTilePass: FramePass = {
  name: 'field-tiles',
  reads: ['obs', 'skyExtra', 'fieldTable'],
  writes: ['telescopeFlux'],
  enabled: ctx => !!ctx.tileField,
  timestampSlots: [28],
  encode: (enc, ctx) => compute(enc, ctx, 28, ctx.b.fieldTilePipe, ctx.b.fieldTileBg,
    Math.ceil(ctx.width/8), Math.ceil(ctx.height/8), 1),
};

const scenePass: FramePass = {
  ...composeLinearPass,
  reads: [...COMPOSE_READS, 'telescopeFlux'],
  name: 'scene',
  writes: ['sceneTarget'],
  enabled: (ctx) => !!ctx.telescope && !ctx.filterRaster,
  timestampSlots: [19],
};

export const telescopePass: FramePass = {
  name: 'telescope',
  reads: ['sceneTarget', 'fgEmission'],
  writes: ['telescopeFlux'],
  enabled: (ctx) => !!ctx.telescope,
  timestampSlots: [13],
  encode: (enc, ctx) =>
    ctx.telescope!.encode(
      enc,
      ctx.timestampWrites(13, ctx.tsOn),
      ctx.filterLayer,
      ctx.filterRaster,
    ),
};

const linearOutputPass: FramePass = {
  ...composeLinearPass,
  reads: [...COMPOSE_READS, 'telescopeFlux', 'autoExpState'],
  encode: (enc, ctx) => {
    if (!ctx.telescope) return composeLinearPass.encode(enc, ctx);
    const p = enc.beginRenderPass({
      colorAttachments: [
        {
          view: ctx.linearTarget!.createView(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: [0, 0, 0, 0],
        },
      ],
    });
    p.setPipeline(ctx.b.opticsPipe);
    p.setBindGroup(0, ctx.b.opticsBg);
    p.draw(3);
    p.end();
  },
};

/** Copies the linear target into its mappable buffer (256-byte aligned rows). */
export const linearReadbackPass: FramePass = {
  name: 'linear-readback',
  reads: ['linearTarget'],
  writes: ['linearReadback'],
  encode: (enc, ctx) => {
    const t = ctx.linearTarget!;
    const rb = ctx.linearReadback!;
    enc.copyTextureToBuffer(
      { texture: t },
      { buffer: rb.buffer, bytesPerRow: rb.bytesPerRow, rowsPerImage: ctx.height },
      { width: ctx.width, height: ctx.height, depthOrArrayLayers: 1 },
    );
  },
};

/** Copies the raw rasteriser emission buffer for the parity fixtures. */
export const fixtureReadbackPass: FramePass = {
  name: 'fixture-readback',
  reads: ['fgEmission'],
  writes: ['fixtureReadback'],
  encode: (enc, ctx) => {
    const rb = ctx.fixtureReadback!;
    enc.copyBufferToBuffer(ctx.b.fgEmissionBuf, 0, rb.buffer, 0, rb.bytes);
  },
};

/** Clear through auto exposure: the passes every graph shares, in their fixed order. */
export const TILE_RADIATIVE_PASSES: readonly FramePass[] = [
  clearTilesPass,
  extVolumeSplatPass,
  extVolumeResolvePass,
  cullCountPass,
  dustVolumePass,
  splatLightingPass,
  prefixTilesPass,
  scatterTilesPass,
  sortTilesPass,
  rasterTilesPass,
  godRayMarchPass,
  godRayBilateralPass,
];

// --------------------------------------------------------------------------- graphs and taps

/**
 * Optics starts from the very same shader branch as scene. Only raster skips scattering.
 */
export const LINEAR_TAPS = {
  raster: { resource: 'linearReadback', stageWord: 1, extraScattering: false },
  [STAGE_TAPS.calibration]: { resource: 'linearReadback', stageWord: 0, extraScattering: true },
  [STAGE_TAPS.telescope]: { resource: 'linearReadback', stageWord: 0, extraScattering: true },
  scene: { resource: 'linearReadback', stageWord: 0, extraScattering: true },
} as const satisfies Record<Exclude<SessionLinearTap, 'tauV' | 'tauVColumn' | RasterVariantTap>, unknown>;
export type LinearTapName = keyof typeof LINEAR_TAPS;

// Consumer optics consume the scene before the telescope and detector.
export const filmSceneGraph = new PassGraph<FrameContext, never>(
  'film-scene', FRAME_RESOURCES, [lodSpawnPass, ...TILE_RADIATIVE_PASSES, scenePass], {},
);

export const displayGraph = new PassGraph<FrameContext, typeof STAGE_TAPS.display>(
  'display',
  FRAME_RESOURCES,
  [lodSpawnPass, ...TILE_RADIATIVE_PASSES, fieldTilePass, scenePass, telescopePass, autoExposurePass, composeDisplayPass],
  { display: { resource: 'displayTarget' } },
);

export const linearGraph = new PassGraph<FrameContext, LinearTapName>(
  'linear',
  FRAME_RESOURCES,
  [...TILE_RADIATIVE_PASSES, scenePass, telescopePass, autoExposurePass, linearOutputPass, linearReadbackPass],
  LINEAR_TAPS,
);

export const fixtureGraph = new PassGraph<FrameContext, 'fixture-raster'>(
  'fixture',
  FRAME_RESOURCES,
  [...TILE_RADIATIVE_PASSES, fixtureReadbackPass],
  { 'fixture-raster': { resource: 'fixtureReadback' } },
);

export const lodWarmupGraph = new PassGraph<FrameContext, never>(
  'lod-warmup',
  FRAME_RESOURCES,
  [lodSpawnPass],
  {},
);

// The spill workers reuse the sorted pool. Rebuild it for each filter,
// leaving the complete display pass last for metering and diagnostics.
export const filterGraph = new PassGraph<FrameContext, never>(
  'filter',
  FRAME_RESOURCES,
  [
    clearTilesPass,
    cullCountPass,
    // Emission is per filter; the march re-runs with this filter's flux.
    { ...dustVolumePass, name: 'filter-dust-volume', timestampSlots: [], encode: (enc, ctx) => {
      ctx.b.dustVolume.encode(enc, ctx.activeSlots, undefined, undefined, false);
    } },
    prefixTilesPass,
    scatterTilesPass,
    sortTilesPass,
    { ...rasterTilesPass, name: 'filter-raster' },
    { ...scenePass, name: 'filter-scene' },
    { ...telescopePass, name: 'filter-telescope' },
  ],
  {},
);
