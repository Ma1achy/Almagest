import type { Params } from '../../lines/params';
import { packNoise, type NoiseField } from '../../lines/noise';
import {
  limbAlphas,
  shellCurves,
  shellParamsOf,
  type LimbGroup,
  type ShellArc,
  type ShellParams,
} from './sim';
import { handArrays, type HandArrays } from '../hand';
import { describeRibbons, type RibbonDesc } from '../marks/ribbons';
import type { DrawingsMeta, Variation } from '../../lines/variation';

export interface ShellSceneOptions {
  strokes?: number[];
  placementKey?: number;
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

export interface ShellLimb {
  R: RibbonDesc;
  groups: LimbGroup[];
}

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
  const base = R.nCurves - extra.length;
  return { R, groups: groups.map((g) => ({ ...g, first: base + g.first })) };
}
