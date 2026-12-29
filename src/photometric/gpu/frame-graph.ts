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
import type { LookPass } from './look';
import { type RasterVariantTap, type SessionLinearTap, STAGE_TAPS } from '../observe/stages';
import { PassGraph, type PassDecl, type ResourceDecl, type TimedContext } from './pass-graph';
import type { DustVolume } from '../dust-volume';
import type { ItemHost } from '../../engine/surface/host';
import type { BodyPass } from '../body/pass';
import type { SubmitCut } from './submit-budget';
import type { PassGuard } from './faults';

export const MAX_LOD_PASSES = 5;

/** GPU objects the passes bind, resolved by the renderer just before each execution. */
export interface FrameBindings {
  lodPipe: GPUComputePipeline;
  lodPassBgs: (GPUBindGroup | null)[];
  clearTilesPipe: GPUComputePipeline;
  clearBg: GPUBindGroup;
  cullCountPipe: GPUComputePipeline;
  cullBg: GPUBindGroup;
  dustVolume: DustVolume;
  body: BodyPass;
  items: ItemHost;
  prefixTilesPipe: GPUComputePipeline;
  prefixBg: GPUBindGroup;
  scatterTilesPipe: GPUComputePipeline;
  scatterBg: GPUBindGroup;
  shortSortPipe: GPUComputePipeline;
  shortSortBg: GPUBindGroup;
  sortTilesPipe: GPUComputePipeline;
  sortBg: GPUBindGroup;
  rasterTilesPipe: GPUComputePipeline;
  rasterBg: GPUBindGroup[];
  spillPipe: GPUComputePipeline;
  spillBg: GPUBindGroup;
  spillDispatch: GPUBuffer;
  autoExpHistPipe: GPUComputePipeline;
  autoExpHistBg: GPUBindGroup;
  autoExpAdaptPipe: GPUComputePipeline;
  autoExpAdaptBg: GPUBindGroup;
  cells?: {
    expose: GPUComputePipeline;
    write: GPUBindGroup;
    display: GPURenderPipeline;
    read: GPUBindGroup;
    x: number;
    y: number;
    phases: number;
  };
  look?: LookPass;
  displayBundle?: GPURenderBundle;
  skyDisplayPipe: GPURenderPipeline;
  skyDisplayBg: GPUBindGroup;
  opticsPipe: GPURenderPipeline;
  opticsBg: GPUBindGroup;
  sceneTilesPipe: GPUComputePipeline;
  sceneTilesBg: GPUBindGroup;
  skyCellsPipe: GPUComputePipeline;
  skyCellsBg: GPUBindGroup;
  fieldKnotsPipe: GPUComputePipeline;
  fieldKnotsBg: GPUBindGroup;
  fieldTestsPipe: GPUComputePipeline;
  fieldTestsBg: GPUBindGroup;
  skyLinearPipe: GPURenderPipeline;
  skyLinearBg: GPUBindGroup;
  fgEmissionBuf: GPUBuffer;
  brightExtractArgs?: {
    obsBuf: GPUBuffer;
    projPrimsBuf: GPUBuffer;
    tileBoundsBuf: GPUBuffer;
    autoExpStateBuf: GPUBuffer;
    layerViews: [GPUTextureView, GPUTextureView];
  };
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

  tileField?: boolean;
  runAutoExposure: boolean;

  telescope?: TelescopePass;
  filterLayer?: number;
  filterRaster?: GPUBuffer;
  /** Canvas view for `displayGraph`. Asked for by the last pass only: a frame given up before it leaves the canvas as it was. */
  displayTarget: (() => GPUTextureView) | null;
  /** rgba32float target and its mappable copy for `linearGraph`. */
  linearTarget: GPUTexture | null;
  linearReadback: { buffer: GPUBuffer; bytesPerRow: number } | null;
  /** Mappable copy of the raw emission buffer for `fixtureGraph`. */
  fixtureReadback: { buffer: GPUBuffer; bytes: number } | null;
  /** Submit the commands encoded so far and continue in a new encoder (gpu/submit-budget.ts). */
  cut?: SubmitCut;
  /** Submits what is encoded so far while the frame's passes each go alone. */
  between?: () => void;
  /** The same inside a pass that can be long. Also where the passes go alone for another reason: that does not cut a pass. */
  within?: () => void;
  /** The caller encodes the remaining march groups itself, waiting between submits. */
  deferDust?: boolean;
  /** The picture averaged over frames (reconstruct/taa.ts), when that stage is on. */
  average?: (enc: GPUCommandEncoder, timestampWrites?: GPUComputePassTimestampWrites) => void;
  /** Only the display's frames leave passes out; a readback fails as a whole. */
  guard?: PassGuard;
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
  // Dust clipmap levels, per-splat dust emission and the march outputs.
  dustEmit: pass(),
  dustVolume: pass('texture'),
  // A star system in front of the galaxy: written and read only while the scene holds one.
  bodies: upload(),
  layer: persistent('texture'),
  sunView: persistent('texture'),
  layerFront: persistent('texture'),
  fgEmission: pass(),
  fgTrans: pass(),
  autoExpHist: pass(),

  autoExpState: persistent(),
  look: pass('texture'),

  displayTarget: transient('texture'),
  linearTarget: transient('texture'),
  linearReadback: transient('buffer'),
  fixtureReadback: transient('buffer'),
} as const satisfies Record<string, ResourceDecl>;

type R = keyof typeof FRAME_RESOURCES;
/** A pass of the frame must say what the picture is without it: one that says nothing does not compile. */
type FramePass = PassDecl<FrameContext> & { reads: readonly R[]; writes: readonly R[]; without: NonNullable<PassDecl<FrameContext>['without']> };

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
  without: 'none',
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
  without: 'none',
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

/** Pass 1d: ellipsoid setup, band LUT and tile counting. */
export const cullCountPass: FramePass = {
  name: 'cull-count',
  without: 'none',
  needs: ['clear-tiles'],
  reads: ['obs', 'splats', 'residuals', 'bandLut', 'lodWeights', 'camOptics'],
  writes: ['projPrims', 'tileBounds', 'tileCounts', 'dustEmit'],
  timestampSlots: [6],
  encode: (enc, ctx) =>
    compute(enc, ctx, 6, ctx.b.cullCountPipe, ctx.b.cullBg, blocks(ctx.activeSlots)),
};

/** A star system's spheres and suns as one layer, before the march, which skips what they hide (slot 7). */
export const bodyTracePass: FramePass = {
  name: 'body-trace',
  without: 'none',
  reads: ['bodies', 'sunView'],
  writes: ['layer'],
  timestampSlots: [7],
  enabled: (ctx) => !!ctx.b.body.scene,
  encode: (enc, ctx) => ctx.b.body.encode(enc, ctx.timestampWrites(7, ctx.tsOn), ctx.within),
};

/** What the things near the eye hide from the strongest sun, where that has changed (engine/light). Before all that lights ground or things. */
export const sunViewPass: FramePass = {
  name: 'sun-view',
  without: 'less',
  reads: ['bodies'],
  writes: ['sunView'],
  enabled: (ctx) => !!ctx.b.items?.shades,
  encode: (enc, ctx) => ctx.b.items.encodeSun(enc, ctx.between),
};

/** Things on and between the spheres, joined with their layer: seen, lit and joined strip by strip (engine/surface/host.ts). */
export const itemsPass: FramePass = {
  name: 'items',
  // Its things are joined to the spheres' layer, which stays as it is.
  without: 'less',
  reads: ['bodies', 'sunView', 'layer'],
  writes: ['layer'],
  enabled: (ctx) => !!ctx.b.items?.on,
  encode: (enc, ctx) => ctx.b.items.encode(enc, ctx.between),
};

/** The dust and light between the eye and that system: a few rays (slot 8). */
export const layerFrontPass: FramePass = {
  name: 'layer-front',
  without: 'none',
  reads: ['obs', 'bodies', 'dustEmit', 'turb3d', 'dustVolume'],
  writes: ['layerFront'],
  timestampSlots: [8],
  enabled: (ctx) => !!ctx.b.body.scene,
  encode: (enc, ctx) => ctx.b.dustVolume.encodeFront(enc, ctx.b.body.at, ctx.b.body.front, ctx.timestampWrites(8, ctx.tsOn)),
};

/** Pass 1d': dust clipmap deposit and resolve (slot 30), then the half-resolution dust march (slot 29). */
export const dustVolumePass: FramePass = {
  name: 'dust-volume',
  without: 'none',
  reads: ['obs', 'volUniform', 'splats', 'residuals', 'lodWeights', 'dustEmit', 'turb3d'],
  writes: ['dustVolume'],
  timestampSlots: [29, 30],
  encode: (enc, ctx) => {
    const r = ctx.b.dustVolume.encode(
      enc, ctx.activeSlots, ctx.timestampWrites(30, ctx.tsOn), ctx.timestampWrites(29, ctx.tsOn),
      true, -1, ctx.cut, ctx.deferDust);
    // A cached frame reports 0 for the pass it skipped, not the last run's time.
    return { skipped: (r.deposited ? 0 : 1 << 30) | (r.marched ? 0 : 1 << 29) };
  },
};

/** Pass 1e: Extract bright unresolved point stars from projPrims into pyramid brightList. */
export const extractBrightStarsPass: FramePass = {
  name: 'extract-bright-stars',
  // The stars stay in the raster.
  without: 'less',
  needs: ['cull-count'],
  reads: ['obs', 'projPrims', 'tileBounds', 'dustVolume', 'autoExpState', 'layer'],
  writes: ['projPrims'],
  enabled: (ctx) =>
    !!ctx.telescope?.activePyramid &&
    ctx.telescope.layerCount === 0 &&
    !ctx.filterRaster &&
    // Only the telescope draws them again.
    !ctx.telescope.cannot && !ctx.guard?.skips('telescope') &&
    !!ctx.b.brightExtractArgs,
  encode: (enc, ctx) => {
    const a = ctx.b.brightExtractArgs!;
    const dv = ctx.b.dustVolume.rasterEntries();
    if (dv.length !== 3) return;
    ctx.telescope!.encodeExtractBrightStars(enc, {
      ...a,
      dvViews: [
        dv[0]!.resource as GPUTextureView,
        dv[1]!.resource as GPUTextureView,
        dv[2]!.resource as GPUTextureView,
      ],
      activeSlots: ctx.activeSlots,
    });
  },
};

/** Pass 2: single-workgroup exclusive prefix sum across tiles. */
export const prefixTilesPass: FramePass = {
  name: 'prefix-tiles',
  without: 'none',
  needs: ['cull-count'],
  reads: ['obs', 'tileCounts'],
  writes: ['tileOffsets', 'spillDispatch'],
  timestampSlots: [9],
  encode: (enc, ctx) => compute(enc, ctx, 9, ctx.b.prefixTilesPipe, ctx.b.prefixBg, 1),
};

/** Pass 3: atomic scatter into contiguous per-tile slices. */
export const scatterTilesPass: FramePass = {
  name: 'scatter-tiles',
  without: 'none',
  needs: ['prefix-tiles'],
  reads: ['obs', 'tileBounds', 'tileOffsets', 'tileCursors', 'projPrims', 'tileCounts'],
  writes: ['tileEntries', 'tileCursors', 'tileCounts'],
  timestampSlots: [10],
  // Stripe long rows across 32 lanes. The divisor must divide the 64-wide
  // workgroup. Sort restores contribution order after atomic scatter.
  encode: (enc, ctx) =>
    compute(enc, ctx, 10, ctx.b.scatterTilesPipe, ctx.b.scatterBg, blocks(ctx.activeSlots), 32, 1),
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

/** Rank short lists directly, then use the prefix index for longer runs. */
export const sortTilesPass: FramePass = {
  name: 'sort-tiles',
  without: 'none',
  needs: ['scatter-tiles'],
  reads: ['obs', 'tileBounds', 'tileOffsets', 'tileCursors', 'tileEntries', 'spillDispatch'],
  writes: ['tileOffsets', 'tileEntries'],
  timestampSlots: [11],
  encode: (enc, ctx) => {
    const p = enc.beginComputePass({ timestampWrites: ctx.timestampWrites(11, ctx.tsOn) });
    p.setPipeline(ctx.b.shortSortPipe);
    p.setBindGroup(0, ctx.b.shortSortBg);
    p.dispatchWorkgroups(ctx.tilesX, ctx.tilesY);
    p.setPipeline(ctx.b.sortTilesPipe);
    p.setBindGroup(0, ctx.b.sortBg);
    p.dispatchWorkgroupsIndirect(ctx.b.spillDispatch, 12);
    p.end();
  },
};

/** Pass 5: 16x16 front-to-back f32 radiative integrator into the emission and transmittance buffers. */
export const rasterTilesPass: FramePass = {
  name: 'raster-tiles',
  without: 'none',
  // Unsorted lists have the same form and blend in the wrong order.
  needs: ['sort-tiles'],
  reads: [
    'obs',
    'projPrims',
    'tileCounts',
    'tileOffsets',
    'tileCursors',
    'spillDispatch',
    'tileEntries',
    'tileBounds',
    'dustVolume',
    'layer',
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

/** Pass 5e: 4x4 block log2-luminance histogram and current-frame metering, one compute pass. */
export const autoExposurePass: FramePass = {
  name: 'auto-exposure',
  without: 'none',
  reads: ['obs', 'autoExpUniform', 'telescopeFlux'],
  writes: ['autoExpHist', 'autoExpState'],
  timestampSlots: [18],
  enabled: (ctx) => ctx.runAutoExposure,
  encode: (enc, ctx) => {
    const b = ctx.b;
    const p = enc.beginComputePass({ timestampWrites: ctx.timestampWrites(18, ctx.tsOn) });
    if (!ctx.telescope?.metered) {
      p.setPipeline(b.autoExpHistPipe);
      p.setBindGroup(0, b.autoExpHistBg);
      p.dispatchWorkgroups(
        Math.max(1, Math.ceil(ctx.width / 64)),
        Math.max(1, Math.ceil(ctx.height / 64)),
        1,
      );
    }

    p.setPipeline(b.autoExpAdaptPipe);
    p.setBindGroup(0, b.autoExpAdaptBg);
    p.dispatchWorkgroups(1);
    p.end();
    // The reduction empties the bins. A detector-only frame that meters the
    // same image again (a new pattern) must fill them itself.
    if (ctx.telescope) ctx.telescope.metered = false;
  },
};

/** Far wings of light much brighter than white. The meter comes first: it does not see them, so they cannot make it swing. */
export const wingsPass: FramePass = {
  name: 'telescope-wings',
  without: 'less',
  reads: ['obs', 'telescopeFlux', 'autoExpState'],
  writes: ['telescopeFlux'],
  enabled: (ctx) => !!ctx.telescope?.hasWings && !!ctx.b.brightExtractArgs && !ctx.filterRaster,
  encode: (enc, ctx) => ctx.telescope!.encodeWings(enc, ctx.b.brightExtractArgs!.autoExpStateBuf, ctx.b.brightExtractArgs!.obsBuf),
};

/** Glare and local contrast of a developed look (timestamp slot 15). */
export const lookPass: FramePass = {
  name: 'look',
  // The same light, developed plainly.
  without: { encode: (_, ctx) => ctx.b.look?.off() },
  reads: ['obs', 'telescopeFlux', 'autoExpState'],
  writes: ['look'],
  timestampSlots: [15],
  enabled: (ctx) => !!ctx.b.look?.active,
  encode: (enc, ctx) => ctx.b.look?.encode(enc, ctx.timestampWrites(15, ctx.tsOn)),
};

const COMPOSE_READS: readonly R[] = [
  'obs',
  'skyExtra',
  'fieldTable',
  'fgEmission',
  'fgTrans',
  'turb3d',
  'camOptics',
  'layer',
  'layerFront',
];

/** Pass 6: detector and tone mapping into the canvas (timestamp slot 16). */
export const composeDisplayPass: FramePass = {
  name: 'compose-display',
  without: 'none',
  shows: true,
  reads: ['telescopeFlux', 'obs', 'skyExtra', 'camOptics', 'autoExpState'],
  writes: ['displayTarget'],
  timestampSlots: [16],
  encode: (enc, ctx) => {
    const cells = ctx.b.cells;
    const stamps = ctx.renderTimestampWrites(16, ctx.tsOn);
    if (cells) {
      const pass = enc.beginComputePass({timestampWrites: stamps && {
        querySet: stamps.querySet, beginningOfPassWriteIndex: stamps.beginningOfPassWriteIndex,
      }});
      pass.setPipeline(cells.expose);
      pass.setBindGroup(0,cells.write);
      pass.dispatchWorkgroups(cells.x,cells.y,cells.phases);
      pass.end();
    }
    const p = enc.beginRenderPass({
      colorAttachments: [
        {
          view: ctx.displayTarget!(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        },
      ],
      timestampWrites: cells && stamps ? {
        querySet: stamps.querySet, endOfPassWriteIndex: stamps.endOfPassWriteIndex,
      } : stamps,
    });
    if (!cells && ctx.b.displayBundle) {
      p.executeBundles([ctx.b.displayBundle]);
    } else {
      p.setPipeline(cells?.display ?? ctx.b.skyDisplayPipe);
      p.setBindGroup(0, cells?.read ?? ctx.b.skyDisplayBg);
      p.draw(3);
    }
    p.end();
  },
};

/** Pass 6, linear variant: the same shader's linear entry into an rgba32float target. Untimed. */
export const composeLinearPass: FramePass = {
  name: 'compose-linear',
  without: 'none',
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

const scenePass: FramePass = {
  ...composeLinearPass,
  reads: [...COMPOSE_READS, 'telescopeFlux'],
  name: 'scene',
  without: 'none',
  writes: ['sceneTarget'],
  enabled: (ctx) => !!ctx.telescope && !ctx.filterRaster,
  timestampSlots: [19],
};

/** The display scene: tiled field and scene radiance straight into the telescope input. */
const sceneTilesPass: FramePass = {
  name: 'scene',
  without: 'none',
  reads: [...COMPOSE_READS, 'tileCursors', 'dustVolume'],
  writes: ['sceneTarget'],
  enabled: (ctx) => !!ctx.telescope && !ctx.filterRaster,
  timestampSlots: [19],
  encode: (enc, ctx) => {
    const p = enc.beginComputePass({ timestampWrites: ctx.timestampWrites(19, ctx.tsOn) });
    p.setPipeline(ctx.b.fieldTestsPipe);
    p.setBindGroup(0, ctx.b.fieldTestsBg);
    p.dispatchWorkgroups(Math.ceil(ctx.width / 128), Math.ceil(ctx.height / 128));
    if (ctx.tileField) {
      p.setPipeline(ctx.b.fieldKnotsPipe);
      p.setBindGroup(0, ctx.b.fieldKnotsBg);
      p.dispatchWorkgroups(256); // the whole table: groups past the last source stop at once
      p.setPipeline(ctx.b.skyCellsPipe);
      p.setBindGroup(0, ctx.b.skyCellsBg);
      p.dispatchWorkgroups(Math.ceil(ctx.width / 16), Math.ceil(ctx.height / 16));
    }
    p.setPipeline(ctx.b.sceneTilesPipe);
    p.setBindGroup(0, ctx.b.sceneTilesBg);
    p.dispatchWorkgroups(Math.ceil(ctx.width / 8), Math.ceil(ctx.height / 8));
    p.end();
  },
};

/** The picture without its point stars, averaged over frames (timestamp slot 17). */
export const averagePass: FramePass = {
  name: 'picture-average',
  reads: ['obs', 'sceneTarget', 'fgEmission', 'tileCursors', 'dustVolume', 'layer'],
  writes: ['sceneTarget'],
  timestampSlots: [17],
  // Without it the picture stands as this frame made it.
  without: 'less',
  enabled: (ctx) => !!ctx.average && !!ctx.telescope && !ctx.filterRaster,
  encode: (enc, ctx) => ctx.average!(enc, ctx.timestampWrites(17, ctx.tsOn)),
};

export const telescopePass: FramePass = {
  name: 'telescope',
  // The same light without the blur. With several filters its input holds only one of them.
  without: { when: (ctx) => !!ctx.telescope?.copies && !ctx.filterRaster, encode: (enc, ctx) => ctx.telescope!.encodePlain(enc) },
  unable: (ctx) => ctx.telescope?.cannot ?? '',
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
  without: 'none',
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
  without: 'none',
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
  cullCountPass,
  sunViewPass,
  bodyTracePass,
  itemsPass,
  dustVolumePass,
  layerFrontPass,
  prefixTilesPass,
  scatterTilesPass,
  sortTilesPass,
  rasterTilesPass,
];

// The telescope draws the stars this pass takes out of the raster, so only
// graphs that end in the telescope may run it. Film and fixtures must not.
const TELESCOPE_PASSES: readonly FramePass[] = TILE_RADIATIVE_PASSES.flatMap(
  (p) => p === dustVolumePass ? [p, extractBrightStarsPass] : [p]);

// --------------------------------------------------------------------------- graphs and taps

/**
 * Optics starts from the very same shader branch as scene. All taps share the foreground march.
 */
export const LINEAR_TAPS = {
  raster: { resource: 'linearReadback', stageWord: 1 },
  [STAGE_TAPS.calibration]: { resource: 'linearReadback', stageWord: 0 },
  [STAGE_TAPS.telescope]: { resource: 'linearReadback', stageWord: 0 },
  scene: { resource: 'linearReadback', stageWord: 0 },
} as const satisfies Record<Exclude<SessionLinearTap, 'tauV' | 'tauVColumn' | RasterVariantTap>, unknown>;
export type LinearTapName = keyof typeof LINEAR_TAPS;

// Consumer optics consume the scene before the telescope and detector.
export const filmSceneGraph = new PassGraph<FrameContext, never>(
  'film-scene', FRAME_RESOURCES, [lodSpawnPass, ...TILE_RADIATIVE_PASSES, scenePass], {},
);

export const displayGraph = new PassGraph<FrameContext, typeof STAGE_TAPS.display>(
  'display',
  FRAME_RESOURCES,
  [lodSpawnPass, ...TELESCOPE_PASSES, sceneTilesPass, averagePass,
    // The scene already sits in the telescope input: no copy.
    { ...telescopePass, encode: (enc, ctx) => ctx.telescope!.encode(enc, ctx.timestampWrites(13, ctx.tsOn),
      ctx.filterLayer, ctx.filterRaster, true, ctx.runAutoExposure) },
    // All four take the telescope's image for this frame's; the wings add to it.
    ...[autoExposurePass, wingsPass, lookPass, composeDisplayPass].map(p => ({ ...p, needs: ['telescope'] }))],
  { display: { resource: 'displayTarget' } },
);

export const linearGraph = new PassGraph<FrameContext, LinearTapName>(
  'linear',
  FRAME_RESOURCES,
  // Measured light is blurred as the telescope blurs it, or not handed out.
  [...TELESCOPE_PASSES, scenePass, { ...telescopePass, without: 'none' }, autoExposurePass, linearOutputPass, linearReadbackPass],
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
      ctx.b.dustVolume.encode(enc, ctx.activeSlots, undefined, undefined, false, ctx.filterLayer, ctx.cut);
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
