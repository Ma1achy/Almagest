/**
 * The scene description of a shell galaxy's simulated shells (ADR 0003, 0009), shared by both
 * engines: the satellite's parameters and the hand its dots are drawn with (`shellSprites`), and the
 * arcs as stroke ribbons (`shellArcs`), which v21 appends to the galaxy's curves
 * (app23.js:L1269) and which ignore the camera.
 */
import type { Params } from '../core/params';
import { packNoise, type NoiseField } from '../core/noise';
import {
  limbAlphas,
  shellCurves,
  shellParamsOf,
  type LimbGroup,
  type ShellArc,
  type ShellParams,
} from '../sim/shells';
import { handArrays, type HandArrays } from './hand';
import { describeRibbons, type RibbonDesc } from './ribbons';
import type { DrawingsMeta, Variation } from './variation';

export interface ShellSceneOptions {
  /** v21's stroke rows for the arcs (replayed from `mulberry32(seed · 5 + 17)`), or the engine's draws */
  strokes?: number[];
  /** re-key the satellite's stars (the calibration of ADR 0015) */
  placementKey?: number;
  /**
   * The shells v21 found for the seed, in place of the detection's (the golden comparison draws
   * with v21's discrete choices, ADR 0018; which shells exist is structure, not marks)
   */
  arcs?: ShellArc[];
}

export interface ShellScene extends HandArrays {
  P: Params;
  p: ShellParams;
  key: number;
  meta: DrawingsMeta;
  variation: Variation;
  opts: ShellSceneOptions;
  noise: NoiseField;
}

/** The scene of the shells of `P`, drawn with `variation`'s hand. */
export function buildShellScene(
  P: Params,
  meta: DrawingsMeta,
  variation: Variation,
  opts: ShellSceneOptions = {},
): ShellScene {
  const p = shellParamsOf(P);
  return {
    P,
    p,
    key: (opts.placementKey ?? p.seed) >>> 0,
    meta,
    variation,
    opts,
    noise: packNoise(),
    ...handArrays(P, variation, meta),
  };
}

/**
 * The arcs as ribbons, drawn through a face-on camera (their points are in the plate's frame): a
 * scene with no curves of its own, `lines` 0, and no dust, whose only curves are the arcs.
 */
export function shellRibbons(scene: ShellScene, arcs: readonly ShellArc[]): RibbonDesc | null {
  return shellRibbonsLimb(scene, arcs)?.R ?? null;
}

/** The ribbons of the arcs, and (under `dynAuto` in the scene) the limb windows the view tier sets. */
export interface ShellLimb {
  R: RibbonDesc;
  /** each meridian's points and the curve index (in the ribbons) of its first window */
  groups: LimbGroup[];
}

/**
 * The alphas of every limb window for a line of sight in the galaxy frame: [curve index, alpha]
 * pairs, for the view tier to write into the curve records (CPU `cf`, GPU `curves`).
 */
export function limbWrites(limb: ShellLimb, los: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const g of limb.groups) {
    limbAlphas(g.pts, los).forEach((a, q) => out.push([g.first + q, a]));
  }
  return out;
}

export function shellRibbonsLimb(scene: ShellScene, arcs: readonly ShellArc[]): ShellLimb | null {
  if (!arcs.length || !scene.meta.strokes) return null;
  const P: Params = {
    ...scene.P,
    lines: 0,
    dust: 0,
    dustAuto: 0,
    dustScribble: 0,
    dustLines: 0,
    incl: 0,
    az: 0,
    pa: 0,
    winding: 1,
  };
  const groups: LimbGroup[] = [];
  const extra = shellCurves(
    arcs,
    scene.p,
    scene.meta.strokes,
    scene.opts.strokes,
    scene.P.shellAuto > 0,
    groups,
  );
  const R = describeRibbons(
    P,
    scene.variation,
    scene.meta.strokes,
    undefined,
    0,
    undefined,
    scene.noise,
    undefined,
    undefined,
    extra,
  );
  // the extra curves are the ribbons' last: a window's index among them becomes its index in R
  const base = R.nCurves - extra.length;
  return { R, groups: groups.map((g) => ({ ...g, first: base + g.first })) };
}
