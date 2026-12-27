/**
 * A scene is a list of `GalaxySpec`s, each emitted by the one component model in its canonical frame
 * and placed by a `DeformationMap` (RENDERER_ARCHITECTURE.md (b), "N galaxies, one system").
 *
 * - N = 1, no dynamics: one spec with no map. The isolated path runs untouched.
 * - A merger preset (`mergerActive`) is an N = 2 scene with interacting dynamics: each progenitor is
 *   an ordinary spec, and the merger simulation contributes only its cores and flow maps.
 *
 * Satellites and companions are meant to arrive the same way, as more low-mass specs with rigid or
 * tidal maps; nothing here assumes N = 2 beyond the two-body integrator that currently feeds it.
 */

import { SCENE_RD } from '../../../core/math/dynamics-units';
import {
  evaluateDynamicalMerger,
  isDynamicalMergerEnabled,
  mergerProgenitorInputs,
  MERGER_TIME_UNIT_MYR,
  type EvaluatedMergerState,
  type MergerFlowLattice,
  type MergerProgenitorInputs,
} from '../sim/merger/sim';
import { tierBudgets } from '../subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../types';
import type { NodeFrame } from './frame';
import { displacedParts, isDisplaced } from './displaced';
import { galaxyScale } from './units';
import { randF32 } from '../../../core/random/rng';
import { STREAM_PHOTO_VARIATION } from '../../../core/stream/names';
import { GROUP_LAST_MYR, groupCores, groupFlow, groupPaths, type GroupMember, type GroupPaths } from '../sim/group';
import {
  canonicalToDiscBasis,
  RigidMap,
  TidalMap,
  type DeformationMap,
  type Vec3,
} from './deformation';

/**
 * G1 canonical emitter input for every galaxy, including satellites and far LODs.
 * params.seed is the child seed. The current emitter uses dimensionless lengths and
 * r-band luminosity in 10⁶ L☉. Placement and dynamics belong to the scene.
 */
export interface GalaxySpec {
  /** Child key within the scene; the spec's seed is derived from (scene seed, key). */
  key: number;
  /** Plain, isolated emitter parameters (never `mergerActive`). */
  params: ProceduralGalaxyParams;
}

/** G1 mass budgets in M☉, before G3 redistribution. S derives spectra from populations. */
export interface GalaxyComponent {
  readonly kind:
    | 'bulge'
    | 'thinDisc'
    | 'thickDisc'
    | 'bar'
    | 'arms'
    | 'ring'
    | 'stellarHalo'
    | 'dust'
    | 'gas'
    | 'hii'
    | 'clusters'
    | 'agnJet';
  readonly kinematics: 'coldDisc' | 'hotSpheroid' | 'collisionalGas';
  readonly stellarMassMsun: number;
  readonly gasMassMsun: number;
}

/**
 * G1 physical extension for U placement. Keep the complete budget together until the
 * procedural adaptor supplies it. Each component owns its mass once across all LODs.
 * Canonical fields use (R/h_R, φ in radians, z/h_z). Detail redistributes that budget.
 */
export interface PhysicalGalaxySpec extends GalaxySpec {
  readonly frame: NodeFrame;
  readonly discScaleLengthKpc: number;
  readonly components: readonly GalaxyComponent[];
}

export type GalaxyDynamics = 'none' | 'orbits' | 'interacting';

export interface PlacedGalaxy {
  spec: GalaxySpec;
  /** null = identity: the emitted buffer is used as is. */
  map: DeformationMap | null;
}

export interface GalaxyScene {
  galaxies: PlacedGalaxy[];
  /** Galaxy-wide SFR enhancement applied to every progenitor's young populations (1 = none). */
  starburstGain: number;
  /** Interacting dynamics state, when the scene has any. */
  dynamics: EvaluatedMergerState | null;
}

/**
 * The component emitter's exponential disc has scale length 0.55 canonical units
 * (`diffuse-stellar.ts`, Gamma(2, 0.55) radii). The simulation's progenitor light profile was
 * exp(-0.92 R / r_d), so one canonical unit is r_d / (0.92 * 0.55) simulation units. This keeps each
 * progenitor's light where its potential puts the disc.
 */
export const EMITTER_DISC_SCALE = SCENE_RD;
const SIM_DISC_SCALE_PER_RD = 1.0 / 0.92;

export function simPerCanonical(rd: number): number {
  return (SIM_DISC_SCALE_PER_RD * rd) / EMITTER_DISC_SCALE;
}

/** Deterministic child seed: hash(parentSeed, childKey). Key 0 keeps the parent seed. */
export function childSeed(parentSeed: number, key: number): number {
  if (key === 0) return parentSeed >>> 0;
  let h = Math.imul((parentSeed ^ 0x9e3779b9) >>> 0, 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13) ^ Math.imul(key, 0x27d4eb2f), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** Elliptical progenitor structure (the core `elliptical` preset's spheroid). */
const ELLIPTICAL_STRUCTURE: Partial<ProceduralGalaxyParams> = {
  bulge: 0.86,
  bulgeSize: 0.58,
  bulgeFlat: 0.78,
  sersicN: 4.0,
  thick: 0.2,
  halo: 0.14,
  arms: 0,
  armStrength: 0,
  flocc: 0,
  bar: 0,
  ring: 0,
  dust: 0,
  nDustEmit: 0,
  knots: 0,
  gcSwarm: 0.88,
};

/** Apply the tier minimum before splitting, even when the preset starts with no dust. */
export function sceneDustBudget(p: ProceduralGalaxyParams, exact: boolean): number {
  const floor = exact ? 0 : tierBudgets(p.qualityTier, Math.round(p.nStellar) <= 3500).nDustMacro;
  return Math.max(Math.round(p.nDustEmit), floor);
}

/**
 * Adaptor: scene parameters + the shared progenitor inputs -> one plain isolated `GalaxySpec`
 * parameter set per progenitor. Light and splat budgets split by stellar mass.
 */
export function mergerProgenitorParams(
  p: ProceduralGalaxyParams,
  gIdx: 0 | 1,
  inputs: readonly [MergerProgenitorInputs, MergerProgenitorInputs],
): ProceduralGalaxyParams {
  const inp = inputs[gIdx];
  const totalMass = inputs[0].mass + inputs[1].mass;
  const share = inp.mass / totalMass;
  // Give the secondary the remainder so rounding cannot create an extra cloud.
  const primaryDust = Math.round(p.nDustEmit * (inputs[0].mass / totalMass));
  const out: ProceduralGalaxyParams = {
    ...p,
    seed: childSeed(p.seed, gIdx),
    mergerActive: false,
    tidalProgenitor: true,
    mergerSep: 0,
    companions: 0,
    nStellar: Math.round(p.nStellar * share),
    nDustEmit: gIdx === 0 ? primaryDust : p.nDustEmit - primaryDust,
    intrinsicLum1e6LsunR: p.intrinsicLum1e6LsunR * share,
    // Scene-level overlays belong to the first spec only.
    nFgStars: gIdx === 0 ? p.nFgStars : 0,
  };
  if (inp.type === 'elliptical') {
    Object.assign(out, ELLIPTICAL_STRUCTURE);
  } else if (inp.type === 'lenticular') {
    Object.assign(out, {
      bulge: 0.48,
      sersicN: 3.0,
      thick: 0.14,
      arms: 0,
      armStrength: 0,
      flocc: 0,
      bar: inp.bar,
      knots: Math.min(p.knots, 0.08),
      dust: p.dust * 0.3,
    });
  } else {
    Object.assign(out, { arms: inp.arms, bar: inp.bar });
  }
  return out;
}

function windingOf(p: ProceduralGalaxyParams): 1 | -1 {
  return (p.winding ?? 1) < 0 ? -1 : 1;
}

/** Placement of progenitor `gIdx` from the evaluated dynamics. */
export function progenitorMap(
  state: EvaluatedMergerState,
  gIdx: 0 | 1,
  params: ProceduralGalaxyParams,
): DeformationMap {
  const G = state.gals[gIdx];
  const rot = canonicalToDiscBasis(G.e1, G.e2, G.n, windingOf(params));
  const s = simPerCanonical(G.rd);
  const flow = state.flows[gIdx];
  const coreSim = state.coreSim[gIdx] as Vec3;
  if (!flow) {
    const coreWorld = (gIdx === 0 ? state.core0 : state.core1) as Vec3;
    return new RigidMap([coreWorld[0], coreWorld[1], coreWorld[2]], rot, state.scaleFactor * s);
  }
  return new TidalMap({
    coreSim,
    frameCentre: state.frameCentre,
    frameScale: state.scaleFactor,
    simPerCanonical: s,
    rot,
    e1: G.e1,
    e2: G.e2,
    n: G.n,
    flow,
    jacobiR: state.jacobiR[gIdx],
    rd: G.rd,
    tailAgeYr: Math.max(state.timeSincePericentre, 0) * MERGER_TIME_UNIT_MYR * 1e6,
    orbitNormal: [...state.orbitNormal],
    remnant: {
      timeSinceCoalescence: state.timeSinceCoalescence,
      plungeAxis: [...state.plungeAxis],
      r: state.remnantR,
      vc: state.remnantVc,
    },
    dustRemaining: state.gasFraction,
  });
}

/** Myr a group is shown at when none is given: after the first passages. */
export const GROUP_MYR = 600;
/** Is this scene a group under its own gravity? Two galaxies are a merger (mergerActive), which has more physics. */
export const isGroup = (p: ProceduralGalaxyParams) => !p.mergerActive && !p.placements?.length && !isDisplaced(p) && Math.round(p.groupMembers ?? 0) >= 3;
const PATHS = new Map<string, GroupPaths>();
/** The members of a group from its seed: the scene's own galaxy first, the others lighter, one in four without a spiral. */
export function groupMembers(p: ProceduralGalaxyParams): GroupMember[] {
  const n = Math.min(4, Math.round(p.groupMembers ?? 0)), u = (i: number, l: number) => randF32(p.seed >>> 0, STREAM_PHOTO_VARIATION, 15100 + i, l);
  return Array.from({ length: n }, (_, i) => {
    if (!i) return { mass: 1, type: p.bulge > .8 && !p.arms ? 'elliptical' : 'spiral', bulge: p.bulge };
    // Masses as a Schechter function falls between a tenth and the first's own.
    const mass = .15 * (.9 / .15) ** u(i, 0), early = u(i, 1);
    return { mass, type: early < .12 ? 'elliptical' : early < .25 ? 'lenticular' : 'spiral', bulge: .1 + .3 * u(i, 2) };
  });
}
const groupTime = (p: ProceduralGalaxyParams) => Math.min(GROUP_LAST_MYR, Math.max(0, p.groupTimeMyr ?? GROUP_MYR)) / MERGER_TIME_UNIT_MYR;
/** The tides of a group at a moment. The worker that made the scene hands them to the page, which asks for the scene again near its stars and must not work a second on it. */
export interface GroupTides { key: string; flows: (MergerFlowLattice | null)[] }
const TIDES = new Map<string, GroupTides['flows']>();
const tidesKey = (p: ProceduralGalaxyParams) => JSON.stringify([groupMembers(p), p.seed, groupTime(p)]);
export const groupTides = (p: ProceduralGalaxyParams): GroupTides | undefined => { const key = isGroup(p) ? tidesKey(p) : '', flows = TIDES.get(key); return flows && { key, flows }; };
export function takeTides(t: GroupTides | undefined): void {
  if (!t) return;
  TIDES.delete(t.key); TIDES.set(t.key, t.flows);
  if (TIDES.size > 6) TIDES.delete(TIDES.keys().next().value!);
}
/** Is the picture made of galaxies that each stand, or are carried, somewhere of their own? Their stars are then placed with them. */
export const isComposed = (p: ProceduralGalaxyParams) => isDynamicalMergerEnabled(p) || !!p.placements?.length || isGroup(p) || isDisplaced(p);

function groupScene(params: ProceduralGalaxyParams): GalaxyScene {
  const members = groupMembers(params), key = JSON.stringify([members, params.seed]), time = groupTime(params);
  let paths = PATHS.get(key);
  if (!paths) { if (PATHS.size > 3) PATHS.clear(); PATHS.set(key, paths = groupPaths(members, params.seed)); }
  // One unit of the first galaxy is one of the scene, whose middle is the group's.
  const cores = groupCores(paths, time), scale = 1 / simPerCanonical(paths.frames[0]!.rd), all = members.reduce((t, m) => t + m.mass, 0), kpc = galaxyScale(params), dust = sceneDustBudget(params, params.nStellar <= 1800);
  const tides = tidesKey(params), flows = TIDES.get(tides) ?? members.map((_, i) => groupFlow(paths, i, time));
  takeTides({ key: tides, flows });
  const galaxies = members.map((m, i): PlacedGalaxy => {
    const G = paths.frames[i]!, share = m.mass / all, s = simPerCanonical(G.rd), seed = childSeed(params.seed, i), u = (l: number) => randF32(seed, STREAM_PHOTO_VARIATION, 15200, l);
    const own: ProceduralGalaxyParams = { ...params, groupMembers: 0, seed, tidalProgenitor: true, companions: 0, kpcPerUnit: kpc * scale * s,
      nStellar: Math.round(params.nStellar * share), nDustEmit: Math.round(dust * share), intrinsicLum1e6LsunR: params.intrinsicLum1e6LsunR * share, nFgStars: i ? 0 : params.nFgStars,
      ...(i && (m.type === 'elliptical' ? ELLIPTICAL_STRUCTURE : { bulge: m.bulge, bar: .7 * Math.max(0, u(0) - .4), barAngleDeg: 360 * u(1), arms: m.type === 'lenticular' ? 0 : 2 + Math.floor(1.4 * u(2)), flocc: u(3), pitchDeg: 13 + 14 * u(4) })) };
    const rot = canonicalToDiscBasis(G.e1, G.e2, G.n, windingOf(own)), flow = flows[i]!, core = cores[i]!;
    const near = Math.min(...cores.map((c, j) => j === i ? Infinity : Math.hypot(c[0] - core[0], c[1] - core[1], c[2] - core[2]) * Math.cbrt(m.mass / (m.mass + members[j]!.mass) / 2)));
    return { spec: { key: i, params: own }, map: flow ? new TidalMap({ coreSim: core, frameCentre: [0, 0, 0], frameScale: scale, simPerCanonical: s, rot, e1: G.e1, e2: G.e2, n: G.n, flow, jacobiR: Math.max(near, G.rd), rd: G.rd, tailAgeYr: 0 })
      : new RigidMap(core.map(c => c * scale) as Vec3, rot, scale * s) };
  });
  return { galaxies, starburstGain: 1, dynamics: null };
}

const SCENE_CACHE = new Map<string, GalaxyScene>();
const SCENE_CACHE_MAX = 8;

/** Resolve a scene's galaxies. Pure in `params`; cached because emitters, starfield and worker all ask. */
export function buildGalaxyScene(params: ProceduralGalaxyParams): GalaxyScene {
  if (isGroup(params)) {
    const id = JSON.stringify(params), held = SCENE_CACHE.get(id);
    if (held) return held;
    const scene = groupScene(params);
    if (SCENE_CACHE.size >= SCENE_CACHE_MAX) SCENE_CACHE.delete(SCENE_CACHE.keys().next().value!);
    SCENE_CACHE.set(id, scene);
    return scene;
  }
  if (!isDynamicalMergerEnabled(params)) {
    if (isDisplaced(params) && !params.placements?.length) {
      const dust = sceneDustBudget(params, params.nStellar <= 1800);
      return { starburstGain: 1, dynamics: null, galaxies: displacedParts(params, galaxyScale(params)).map(({ key, params: own, map, share }) => ({
        map: map ?? (key ? new RigidMap([-2.35, 1, 1.4], Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1), .38) : new RigidMap([0, 0, 0], Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1), 1)),
        spec: { key, params: { ...own, seed: childSeed(params.seed, key), nStellar: Math.round(params.nStellar * share), nDustEmit: Math.round(dust * share),
          intrinsicLum1e6LsunR: params.intrinsicLum1e6LsunR * share, nFgStars: key ? 0 : params.nFgStars } } })) };
    }
    const group = params.placements;
    if (group?.length) {
      const n = group.length;
      const dust = sceneDustBudget(params, params.nStellar <= 1800);
      const galaxies = group.map(({ centre, angleDeg, scale }, key) => {
        const a = angleDeg * Math.PI / 180;
        const c = Math.cos(a), s = Math.sin(a);
        const map = new RigidMap(centre, Float64Array.of(c,-s,0,s,c,0,0,0,1), scale);
        const child = {
          ...params, placements: undefined, seed: (params.seed + Math.imul(key, 2654435761)) >>> 0,
          nStellar: Math.round(params.nStellar / n), nDustEmit: Math.round(dust / n),
          intrinsicLum1e6LsunR: params.intrinsicLum1e6LsunR / n,
        };
        return { spec: { key, params: child }, map };
      });
      return { galaxies, starburstGain: 1, dynamics: null };
    }
    return { galaxies: [{ spec: { key: 0, params }, map: null }], starburstGain: 1, dynamics: null };
  }
  const key = JSON.stringify(params);
  const hit = SCENE_CACHE.get(key);
  if (hit) return hit;

  const state = evaluateDynamicalMerger(params);
  const inputs = mergerProgenitorInputs(params);
  const budgeted = { ...params, nDustEmit: sceneDustBudget(params, Math.round(params.nStellar) <= 1800) };
  const galaxies: PlacedGalaxy[] = ([0, 1] as const).map((g) => {
    const specParams = mergerProgenitorParams(budgeted, g, inputs);
    // The emitters' clock is held at the preset moment across the timeline. Canonical splats are
    // the material labels of the flow map; letting the arm pattern, association drift and
    // generations move them as mTime plays slid them through torn and phase-mixed regions of the
    // map, where a tiny canonical step is a large jump. Motion comes from the map; the young
    // light follows the starburst history continuously through `starburstGain`.
    specParams.stellarTimeMyr = Number.isFinite(state.presetTimeSincePericentre)
      ? Math.max(state.presetTimeSincePericentre, 0) * MERGER_TIME_UNIT_MYR : 0;
    return { spec: { key: g, params: specParams }, map: progenitorMap(state, g, specParams) };
  });
  const scene: GalaxyScene = { galaxies, starburstGain: state.starburstGain, dynamics: state };
  if (SCENE_CACHE.size >= SCENE_CACHE_MAX) {
    const oldest = SCENE_CACHE.keys().next().value;
    if (oldest !== undefined) SCENE_CACHE.delete(oldest);
  }
  SCENE_CACHE.set(key, scene);
  return scene;
}
