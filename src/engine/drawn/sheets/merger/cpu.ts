/**
 * A merger on the CPU engine (ADR 0011): the twin of src/render/merger.ts, with the same tiers.
 * The model tier runs the test stars (./kernels/merger.ts), reads the framing from them, bins the
 * tidal map and builds each galaxy as a single galaxy; the view tier blends the state at `mTime`,
 * makes the debris's marks and the tidal grids, then runs each galaxy's own view tier with its tides
 * (./stipple.ts `CpuStipple`), and `mWarp`'s drawings.
 */
import { cameraOf } from '../../lines/camera';
import type { Params } from '../../lines/params';
import type { Instance } from '../../lines/galaxy/instance';
import { CLASS_COUNT, Cls } from '../../lines/classes';
import {
  buildMergerScene,
  framesFromRadii,
  mergerFraming,
  mergerViewUniform,
  mwarpDesc,
  mwarpView,
  type MergerFraming,
  type MergerScene,
  type MergerSceneOptions,
  mergerOccluder,
} from './scene';
import { STIPPLE_LAYERS, markCounts, type MarkCounts } from '../scene';
import type { DrawingsMeta } from '../../lines/variation';
import type { InkLayer } from '../layers';
import { wholeFrame, snapSelect, type MergerFrame } from './sim';
import { CpuMergerStars } from './kernel';
import { MERGER_SLOTS, runMergerSprites } from './sprites-kernel';
import { INSTANCE_WORDS } from '../marks/project-kernel';
import { compact } from '../marks/scan';
import { TideData } from '../marks/tide-kernel';
import { runVectors, vectorInputs } from '../marks/vector-kernel';
import { CpuShellScene } from '../shells/cpu';
import { CpuStipple, type CpuStippleView } from '../marks/cpu-stipple';
import { instanceList, vectorLayers } from '../lists';
import { buildShellScene } from '../shells/scene';

export interface CpuMergerView {
  layers: InkLayer[];
  counts: MarkCounts;
  perClass: Uint32Array;
  framing: MergerFraming;
  galaxies: [CpuStippleView, CpuStippleView];
}

export class CpuMerger {
  readonly scene: MergerScene;
  readonly stars: CpuMergerStars;
  readonly tide: TideData;
  readonly galaxies: [CpuStipple, CpuStipple];
  readonly frames: { chosen: MergerFrame; end: MergerFrame };
  /** the simulated shells, when `shellsOn` */
  readonly shells: CpuShellScene | null;
  /** the lens's host (M9): a merging pair can lens a galaxy behind it */
  readonly lensHost: CpuStipple | null;
  /** the main parameters' own sky, trails, arrow and overlays, placed by the real camera */
  readonly skyHost: CpuStipple | null;

  /** The model tier: the simulation, the framing, the bins and the two galaxies. */
  constructor(
    P: Params,
    meta: DrawingsMeta,
    opts: MergerSceneOptions = {},
    onChunk?: (phase: 'timeline' | 'future', done: number, of: number) => void,
    /** the two ends of this very run, made before (kept.ts) */
    kept?: { chosen: Float32Array; horizon: Float32Array },
  ) {
    this.scene = buildMergerScene(P, meta, opts);
    const D = this.scene.desc;
    this.stars = new CpuMergerStars(D);
    if (kept?.chosen.length === D.total * 4) this.stars.recall(kept);
    else this.stars.run(onChunk);
    const track = D.track;
    const radii = (sel: Parameters<CpuMergerStars['blend']>[0], C: typeof track.C) =>
      CpuMergerStars.radii(this.stars.blend(sel), D.total, wholeFrame(C, track.M).c);
    this.frames = framesFromRadii(
      this.scene,
      radii(snapSelect(track, 1), track.C),
      radii(
        {
          phase: 'future',
          exact: false,
          i0: track.future.nSnaps - 1,
          i1: track.future.nSnaps - 1,
          a: 0,
          n: track.future.nSnaps,
        },
        track.Cend,
      ),
    );
    this.tide = new TideData(D.total, D.n[0], 400, 400, P.mergeAuto > 0);
    this.tide.setInitial(this.stars.ic);
    this.tide.buildBins();
    this.shells = P.shellsOn
      ? new CpuShellScene(
          buildShellScene(P, meta, this.scene.variation, {
            ...opts.shells,
            ...(opts.placementKey !== undefined ? { placementKey: opts.placementKey } : {}),
          }),
        )
      : null;
    this.lensHost = this.scene.lensHost ? new CpuStipple(this.scene.lensHost) : null;
    this.skyHost = this.scene.skyHost ? new CpuStipple(this.scene.skyHost) : null;
    this.galaxies = [0, 1].map(
      (g) =>
        new CpuStipple(this.scene.galaxies[g] as MergerScene['galaxies'][number], {
          data: this.tide,
          g: g as 0 | 1,
          r2: 1,
        }),
    ) as [CpuStipple, CpuStipple];
  }

  /** The view tier at a zoom (and, when given, a moment `mTime`). */
  view(zoom: number, mTime?: number, spare?: readonly [number, number]): CpuMergerView {
    const scene = this.scene;
    if (mTime !== undefined) scene.P.mTime = mTime;
    if (!this.stars.ran && Math.abs(scene.P.mTime - 1) > 1e-3) this.stars.run();
    const D = scene.desc;
    const fr = mergerFraming(scene, zoom, this.frames);
    const cur = this.stars.blend(fr.sel);
    const mv = mergerViewUniform(scene, fr, zoom);
    const marks = runMergerSprites(mv, cur, this.stars.ic, scene.pool, scene.dotBase, this.tide);
    this.tide.buildGrid();
    // the debris, compacted by class as the stipple's
    const n = D.total * MERGER_SLOTS;
    const { out, counts, cap } = compact(marks.classes, n, marks.u32);
    const outF = new Float32Array(out.buffer);
    const list = (cls: number): Instance[] => {
      const k = counts[cls] ?? 0;
      return instanceList(
        outF.subarray(cls * cap * INSTANCE_WORDS, (cls * cap + k) * INSTANCE_WORDS),
        out.subarray(cls * cap * INSTANCE_WORDS, (cls * cap + k) * INSTANCE_WORDS),
        k,
      );
    };
    const debris: InkLayer[] = STIPPLE_LAYERS.filter((l) => l.cls !== 0).map((l) => ({
      kind: 'sprites',
      atlas: l.atlas,
      gain: 1,
      instances: list(l.cls),
    }));
    // each galaxy with its tides
    const views = this.galaxies.map((s, g) => {
      const G = fr.galaxies[g as 0 | 1];
      if (s.tide) s.tide.r2 = G.r2;
      return s.view(G.camera);
    }) as [CpuStippleView, CpuStippleView];
    // mWarp's drawings
    const MW = mwarpDesc(scene);
    const mw: InkLayer[] = [];
    if (MW) {
      const vo = runVectors(
        vectorInputs(
          MW.lib,
          mwarpView(scene, MW, fr),
          scene.pool,
          scene.dotBase,
          scene.galaxies[0].galaxy.noise,
          this.tide,
        ),
      );
      mw.push(...vectorLayers(vo, MW.nDots, MW.nBlobs));
    }
    // after the debris, as the GPU's (src/render/merger.ts inkLayers): the shells, then the lens
    // over the merged scene
    const tail: InkLayer[] = [];
    const sh = this.shells?.view(zoom);
    if (sh) tail.push(...sh.layers);
    const lens = this.lensHost?.view(cameraOf(scene.P, zoom), scene.P.mTime, spare).lens;
    if (lens) {
      const LL = lens.layers;
      tail.push(...LL.line, ...LL.vectors, ...LL.pieces, ...LL.dots, ...LL.knots, ...LL.stars);
      tail.push(...LL.cores);
    }
    // the main parameters' own sky, trails, arrow and overlays: the background goes under all
    if (this.skyHost && scene.skyHost && scene.P.occlAuto > 0)
      this.skyHost.occluder = mergerOccluder(
        scene,
        fr,
        cameraOf(scene.P, zoom),
        scene.skyHost.home,
      );
    const host = this.skyHost?.view(cameraOf(scene.P, zoom), scene.P.mTime, spare);
    const hostBack = host?.layers.slice(0, host.nBack) ?? [];
    const hostFront = host?.layers.slice(host.nBack) ?? [];
    const perClass = new Uint32Array(CLASS_COUNT);
    for (let c = 0; c < CLASS_COUNT; c++)
      perClass[c] =
        (host?.perClass[c] ?? 0) +
        (lens?.perClass[c] ?? 0) +
        (counts[c] ?? 0) +
        views.reduce((acc, v) => acc + (v.perClass[c] ?? 0), 0) +
        (c === Cls.old ? (sh?.dots ?? 0) : 0);
    const sum = (k: keyof MarkCounts) =>
      views.reduce((acc, v) => acc + (v.counts[k] ?? 0), 0) + (host?.counts[k] ?? 0);
    const total: MarkCounts = { ...markCounts(perClass) };
    for (const k of [
      'curves',
      'pieces',
      'ribbonSegments',
      'hatches',
      'drawings',
      'vectorCaps',
      'vectorDots',
      'vectorBlobs',
      'streamDots',
      'streamKnots',
    ] as const)
      total[k] = sum(k);
    return {
      layers: [
        ...hostBack,
        ...views.flatMap((v) => v.layers),
        ...mw,
        ...debris,
        ...tail,
        ...hostFront,
      ],
      counts: total,
      perClass,
      framing: fr,
      galaxies: views,
    };
  }
}
