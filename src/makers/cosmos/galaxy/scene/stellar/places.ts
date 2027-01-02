import * as det from '../../../../../core/math/det';
import { SCENE_RD } from '../../../../../core/physics/dynamics/units';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_FGSTARS, STREAM_PHOTO_VARIATION } from '../../../../../universe/stream/names';
import { isAccepted } from '../../generator';
import * as accepted from '../../generator/catalogue';
import { catalogueStars } from '../../generator/diffuse-stellar';
import { barPoint } from '../../physics/stellar/bar';
import { BAR_Q } from '../../physics/stellar/bar.twin';
import { evalTngStellarPopulation } from '../../subsystems/disc/features';
import { evalDiscWarpZ } from '../../subsystems/disc/warp';
import {
  BAR_TIP_R,
  barHook,
  buildGalaxyStructureContext,
  evalBarSweptGap,
  evalSpiralPotentialResponse,
  smoothstep01,
  type GalaxyStructureContext,
} from '../../subsystems/galaxy-field';
import { stellarPlan } from '../../subsystems/stars/diffuse/allocation';
import { solveSersicMge15, type MgeShell15 } from '../../subsystems/stars/diffuse/profile';
import type { ProceduralGalaxyParams } from '../../types';
import { mapPoint, newMapSample, type DeformationMap } from '../deformation';
import { tidalLogAgeYr } from '../tides/age';
import { buildGalaxyScene, isComposed } from '../galaxy-spec';
import { stellarLight } from './populations';

export interface GalaxyLightPart {
  readonly ctx: GalaxyStructureContext;
  readonly map: DeformationMap | null;
  readonly weight: number;
}

export interface StellarPlaceSource {
  readonly ctx: GalaxyStructureContext;
  readonly parts: readonly GalaxyLightPart[];
}

export interface SampledStellarPlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly part: number;
  readonly big: number;
  readonly logAge: number;
  readonly logZ: number;
}

export interface StellarComponentModel {
  readonly ctx: GalaxyStructureContext;
  readonly plan: ReturnType<typeof stellarPlan>;
  readonly bulgeShells: readonly MgeShell15[];
  readonly haloShells: readonly MgeShell15[];
  readonly bulgeRe: number;
  readonly haloRe: number;
  readonly haloFlat: number;
  readonly thickLight: number;
  readonly breakRadius: number;
  readonly breakSlope: number;
  readonly irrCenters: readonly (readonly [number, number, number, number])[];
  readonly companions: readonly (readonly [number, number, number, number])[];
  readonly weights: readonly { readonly kind: string; readonly weight: number }[];
  readonly totalWeight: number;
}

// source: Freeman (1970) exponential disc Gamma(2, 1) inverse CDF via Newton iteration.
export function sampleExponentialRadius(u: number): number {
  const t = Math.max(1e-10, -det.log(1 - 0.998 * Math.min(Math.max(u, 0), 1)));
  let radius = t + Math.sqrt(2 * t);
  for (let j = 0; j < 3; j++) radius -= (radius - det.log1p(radius) - t) * (1 + radius) / radius;
  return radius;
}

export function galaxyLightPlan(ctx: GalaxyStructureContext) {
  const p = ctx.params;
  const old = isAccepted(p);
  const light = { ...(old ? accepted.stellarLight(p, ctx) : stellarLight(p, ctx)), ...ctx.stellarAllocation };
  return stellarPlan(ctx, Math.max(1, Math.round(p.nStellar)), p.intrinsicLum1e6LsunR * light.diffuse, false, light,
    old ? catalogueStars : undefined);
}

export function stellarComponentModel(ctx: GalaxyStructureContext): StellarComponentModel {
  const p = ctx.params;
  const seed = p.seed >>> 0;
  const plan = galaxyLightPlan(ctx);
  const bulgeRe = Math.max(p.bulgeSize * (1 + 0.45 * ctx.wEllip), 0.06);
  const bulgeShells = solveSersicMge15(p.sersicN, bulgeRe, p.coreBreak ?? 0);
  const wIcl = smoothstep01(0, 0.65, p.gcSwarm ?? 0);
  const haloRe = 1.75 + 0.9 * wIcl;
  const haloFlat = Math.max(p.bulgeFlat * 0.95, 0.52);
  const haloShells = solveSersicMge15(1.6 + 0.8 * wIcl, haloRe, 0.25);

  const lowMass = 1 / (1 + det.pow((plan.light.stellarMass / 1e10), 0.68));
  const thickLight = 0.065 + 0.21 * lowMass;
  const breakRadius = p.discBreakRadius === undefined
    ? 2.15 + 0.88 * randF32(seed, STREAM_PHOTO_VARIATION, 59, 0)
    : Math.max(1.2, Math.min(4, p.discBreakRadius));
  const breakSlope = p.discBreak ?? 1.05 + 0.75 * det.sin(seed * 1.33);

  const irrCenters: [number, number, number, number][] = [];
  if (plan.isPureIrregular) {
    for (let c = 0; c < 7; c++) {
      const rr = 0.25 + 1.55 * randF32(seed, STREAM_PHOTO_VARIATION, 700 + c, 0);
      const aa = 2 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, 700 + c, 1);
      const zz = (randF32(seed, STREAM_PHOTO_VARIATION, 700 + c, 2) - 0.5) * 0.35;
      const rad = 0.22 + 0.38 * randF32(seed, STREAM_PHOTO_VARIATION, 700 + c, 3);
      irrCenters.push([rr * det.cos(aa), rr * det.sin(aa), zz, rad]);
    }
  }

  const compStrength = Math.min(1, Math.max(0, p.companions ?? 0));
  const compCount = [1e-3, 0.22, 0.5].filter(v => compStrength > v).length;
  const companions: [number, number, number, number][] = [];
  for (let s = 0; s < compCount; s++) {
    const far = 3.2 + 1.8 * randF32(seed, STREAM_PHOTO_VARIATION, 950 + s, 0);
    const angle = 2 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, 950 + s, 1);
    const z = (randF32(seed, STREAM_PHOTO_VARIATION, 950 + s, 2) - 0.5) * 1.6;
    companions.push([far * det.cos(angle), far * det.sin(angle), z, 0.14 + 0.12 * randF32(seed, STREAM_PHOTO_VARIATION, 950 + s, 3)]);
  }

  const { diffuse } = plan.light;
  const entries: { kind: string; weight: number }[] = [
    { kind: 'bulge', weight: diffuse * plan.wBulge },
    { kind: 'halo', weight: diffuse * plan.wHalo },
    { kind: 'bar', weight: diffuse * plan.wBar },
    { kind: 'ring', weight: diffuse * plan.wRing },
    { kind: 'disc', weight: diffuse * (plan.wDisc + plan.field + plan.dispersed) },
    { kind: 'polar', weight: diffuse * plan.fPolar },
    { kind: 'coll', weight: diffuse * plan.fColl },
    { kind: 'jet', weight: diffuse * plan.fJet },
    { kind: 'shells', weight: diffuse * plan.fShells },
    { kind: 'streams', weight: diffuse * plan.fStreams },
    { kind: 'tail', weight: diffuse * plan.fOuterTail },
    { kind: 'companions', weight: compCount ? diffuse * plan.fDwarfComps : 0 },
    { kind: 'merger', weight: diffuse * plan.fStaticMerger },
    { kind: 'clusters', weight: plan.light.ob + plan.light.gc },
    { kind: 'hii', weight: 3 * plan.light.hii },
  ].filter(e => e.weight > 1e-9);
  const totalWeight = entries.reduce((s, e) => s + e.weight, 0);
  return {
    ctx, plan, bulgeShells, haloShells, bulgeRe, haloRe, haloFlat,
    thickLight, breakRadius, breakSlope, irrCenters, companions, weights: entries, totalWeight,
  };
}

function pickShell(shells: readonly MgeShell15[], u: number): { shell: MgeShell15; index: number } {
  let acc = 0;
  for (let k = 0; k < shells.length; k++) {
    acc += shells[k]!.lumFrac;
    if (u <= acc || k === shells.length - 1) return { shell: shells[k]!, index: k };
  }
  return { shell: shells[shells.length - 1]!, index: shells.length - 1 };
}

function sampleSpheroidPlace(
  shells: readonly MgeShell15[],
  rEff: number,
  qFlat: number,
  prolate: boolean,
  baseAngleRad: number,
  twistDeg: number,
  bpPeanut: number,
  uShell: number,
  gx: number,
  gy: number,
  gz: number,
): [number, number, number] {
  const { shell, index } = pickShell(shells, uShell);
  const q = Math.min(Math.max(qFlat, 0.22), 1);
  const axA = shell.sigma;
  const axB = prolate ? shell.sigma * q : shell.sigma * (0.92 + 0.08 * q);
  const axC = prolate ? shell.sigma * q * 0.96 : shell.sigma * q;
  const pa = baseAngleRad + ((twistDeg * (index / Math.max(shells.length - 1, 1) - 0.35)) * Math.PI) / 180;
  const cPa = det.cos(pa), sPa = det.sin(pa);
  const lx = gx * axA, ly = gy * axB;
  let lz = gz * axC;
  if (bpPeanut > 1e-3) {
    const bpGate = bpPeanut * det.exp(-(det.whole((shell.sigma / Math.max(1.35 * rEff, 0.12)), 2)));
    if (bpGate > 1e-4) {
      const xb = Math.abs(lx) / Math.max(0.55 * rEff, 0.08);
      lz *= 1 + 0.55 * bpGate * xb * xb * det.exp(-0.55 * xb * xb);
    }
  }
  return [cPa * lx - sPa * ly, sPa * lx + cPa * ly, lz];
}

export function sampleGalaxyPlace(
  model: StellarComponentModel,
  uComp: number,
  u0: number,
  u1: number,
  u2: number,
  u3: number,
  g1: number,
  g2: number,
  g3: number,
  index: number,
  armModulate = true,
): SampledStellarPlace | null {
  const { ctx, plan } = model;
  const p = ctx.params;
  if (!(model.totalWeight > 0)) return null;

  let target = uComp * model.totalWeight;
  let kind = model.weights[model.weights.length - 1]!.kind;
  for (const entry of model.weights) {
    if (target <= entry.weight) { kind = entry.kind; break; }
    target -= entry.weight;
  }

  if (kind === 'bulge') {
    const [x, y, z] = sampleSpheroidPlace(
      model.bulgeShells, model.bulgeRe, p.bulgeFlat, Boolean(p.prolate),
      ctx.barAngleRad, p.isophoteTwistDeg ?? 0, (p.bpPseudobulge ?? 0) * (1 - 0.65 * ctx.wBar),
      u0, g1, g2, g3,
    );
    return { x, y, z, part: 0, big: 0, logAge: 10.0, logZ: -0.05 };
  }

  if (kind === 'halo') {
    const [x, y, z] = sampleSpheroidPlace(
      model.haloShells, model.haloRe, model.haloFlat, Boolean(p.prolate),
      ctx.barAngleRad + 0.18, (p.isophoteTwistDeg ?? 0) * 0.5, 0,
      u0, g1, g2, g3,
    );
    return { x, y, z, part: 1, big: 0, logAge: 10.05, logZ: -1.2 };
  }

  if (kind === 'bar') {
    const bLen = Math.max(p.barLen, 0.25);
    const axisRatio = Math.max(0.15, Math.min(0.8, p.barWidth ?? BAR_Q));
    const [u, v] = barPoint(u0, u1, axisRatio);
    const au = Math.abs(u);
    const lx = u * bLen;
    const ly = v * bLen + ctx.winding * Math.sign(u || 1) * barHook(au) * bLen + bLen * plan.bend * u * u;
    const baseHz = Math.max(p.thick * 0.72, 0.02);
    const xBuckle = au / 0.46;
    const peanut = (p.bpPseudobulge ?? 0) * xBuckle * xBuckle * det.exp(-0.68 * xBuckle * xBuckle);
    const lz = g3 * (baseHz * (1 + 0.85 * peanut) + bLen * 0.12 * peanut);
    const cB = det.cos(ctx.barAngleRad), sB = det.sin(ctx.barAngleRad);
    return { x: cB * lx - sB * ly, y: sB * lx + cB * ly, z: lz, part: 2, big: 0, logAge: 9.8 - 0.2 * au, logZ: -0.1 };
  }

  if (kind === 'ring') {
    const rBarRef = Math.max(p.barLen, 0.25) * BAR_TIP_R;
    const rInnerBase = 0.38 * (1 - ctx.wBar) + ctx.wBar * Math.max(p.ringR, rBarRef);
    const rInnerSmooth = Math.max(p.ringR, 0.28) * (1 - ctx.wBar) + rInnerBase * ctx.wBar;
    const resonances = !p.unrestricted && plan.barVal > 0 ? ctx.rings : null;
    const outer = !p.unrestricted && u2 > 0.68 && plan.outerRing > 0;
    const rMajor = outer
      ? (resonances?.outer ?? Math.min(rInnerSmooth * 2.19, 3.25))
      : (resonances?.inner ?? rInnerSmooth);
    const qAxis = outer ? 0.82 : 1 - 0.12 * ctx.wBar;
    const th = 2 * Math.PI * u0;
    const spread = 1 + g1 * (outer ? 0.055 : 0.062);
    const lx = rMajor * spread * det.cos(th), ly = rMajor * qAxis * spread * det.sin(th);
    const cB = det.cos(ctx.barAngleRad), sB = det.sin(ctx.barAngleRad);
    const x = cB * lx - sB * ly, y = sB * lx + cB * ly;
    const hz = Math.max(p.thick * 0.46, 0.015);
    const z = evalDiscWarpZ(ctx, det.hypot(x, y), det.atan2(y, x)) + g3 * hz;
    return { x, y, z, part: 3, big: 0, logAge: 9.1, logZ: -0.05 };
  }

  if (kind === 'disc') {
    const isThick = !plan.isPureIrregular && u2 < model.thickLight;
    let r = sampleExponentialRadius(u0) * SCENE_RD * (isThick ? 1.16 : 0.92);
    let phi = 2 * Math.PI * u1;
    const lop = p.lopsidedM1 ?? 0;
    if (lop > 0) r *= 1 + lop * 0.42 * det.tanh(r) * det.cos(phi - 0.6);
    let x = r * det.cos(phi), y = r * det.sin(phi);
    const zThick = isThick ? Math.max(p.thick * 1.75, 0.045) : Math.max(p.thick * 0.62, 0.015);
    const flare = 1 + 0.35 * smoothstep01(1.45, 2.65, r);
    let z = evalDiscWarpZ(ctx, r, phi) + g3 * zThick * flare;
    if (plan.isPureIrregular && model.irrCenters.length > 0 && index % 4 !== 0) {
      const cc = model.irrCenters[index % model.irrCenters.length]!;
      x = cc[0] + g1 * cc[3];
      y = cc[1] + g2 * cc[3];
      z = cc[2] + g3 * cc[3] * 0.52;
      r = det.hypot(x, y);
      phi = det.atan2(y, x);
    }
    if (armModulate && !isThick && !plan.isPureIrregular) {
      const arm = Math.min(1.6, 1.1 + 1.2 * (p.armStrength ?? 0.5));
      const resp = evalSpiralPotentialResponse(ctx, r, phi);
      const barGap = 0.85 + 0.15 * evalBarSweptGap(ctx, x, y);
      const edge = Math.max(0, Math.min(9, r / SCENE_RD) - model.breakRadius);
      const cut = det.exp(-model.breakSlope * edge * edge / (0.26 + edge));
      const pull = ((0.28 + arm * resp) / (0.28 + arm)) * 1.5 * barGap * (0.25 + 0.75 * cut);
      if (u3 > pull) return null;
    } else if (armModulate && u3 > 0.53) {
      return null;
    }
    const [logAge, logZ] = evalTngStellarPopulation(ctx, r, Math.abs(g3) * zThick, isThick ? 0 : 0.3 * p.armStrength, u2);
    return { x, y, z, part: 4, big: 0, logAge: isThick ? Math.max(logAge, 9.74) : logAge, logZ };
  }

  if (kind === 'polar') {
    const tilt = ((p.polarTiltDeg ?? 84) * Math.PI) / 180;
    const r = 1.48 + 0.86 * u0 + g1 * 0.1;
    const phi = 2 * Math.PI * u1;
    const ly = r * det.sin(phi), lz = g3 * 0.04;
    return { x: r * det.cos(phi), y: det.cos(tilt) * ly - det.sin(tilt) * lz, z: det.sin(tilt) * ly + det.cos(tilt) * lz, part: 3, big: 0, logAge: 8.6, logZ: -0.35 };
  }

  if (kind === 'coll') {
    const phi = 2 * Math.PI * u0;
    const r = 2.34 - 0.35 * u1 + g1 * 0.05;
    return { x: 0.24 + r * det.cos(phi), y: -0.09 + 0.85 * r * det.sin(phi), z: g3 * 0.025, part: 3, big: 0, logAge: 8.2, logZ: -0.25 };
  }

  if (kind === 'companions' && model.companions.length) {
    const c = model.companions[index % model.companions.length]!;
    return { x: c[0] + g1 * c[3], y: c[1] + g2 * c[3], z: c[2] + g3 * c[3] * 0.7, part: 1, big: 0, logAge: 9.8, logZ: -0.6 };
  }

  if (kind === 'jet') {
    const sign = index % 2 ? 1 : -1;
    const tilt = ((p.jetTiltDeg ?? 18) * Math.PI) / 180;
    const d = (0.1 + 1.8 * u0) * sign;
    const spread = 0.03 + 0.06 * Math.abs(d);
    return { x: d * det.sin(tilt) + g1 * spread, y: g2 * spread, z: d * det.cos(tilt) + g3 * spread, part: 1, big: 0, logAge: 7.5, logZ: 0 };
  }

  if (kind === 'shells' || kind === 'streams' || kind === 'tail' || kind === 'merger') {
    const r = 0.8 + 2.4 * Math.sqrt(u0);
    const phi = 2 * Math.PI * u1;
    return { x: r * det.cos(phi) + g1 * 0.12, y: r * det.sin(phi) + g2 * 0.12, z: g3 * 0.25, part: 1, big: 0, logAge: 9.7, logZ: -0.5 };
  }

  const isHii = kind === 'hii';
  const anchors = ctx.anchors.filter(a => (isHii ? a.kind === 2 : a.kind < 2));
  if (anchors.length) {
    const a = anchors[Math.floor(u0 * anchors.length) % anchors.length]!;
    const spread = Math.max(0.005, a.radius * 0.25);
    return { x: a.x + g1 * spread, y: a.y + g2 * spread, z: a.z + g3 * spread * 0.5, part: 5, big: isHii ? 2 : 1, logAge: a.logAge, logZ: a.logZ };
  }
  if (ctx.sfComplexes.length) {
    const hub = ctx.sfComplexes[Math.floor(u0 * ctx.sfComplexes.length) % ctx.sfComplexes.length]!;
    const x = hub.rShock * det.cos(hub.phiShock) + g1 * hub.radius;
    const y = hub.rShock * det.sin(hub.phiShock) + g2 * hub.radius;
    const z = evalDiscWarpZ(ctx, det.hypot(x, y), det.atan2(y, x)) + g3 * 0.02;
    return { x, y, z, part: 5, big: isHii ? 2 : 1, logAge: isHii ? 6.6 : 7.0, logZ: 0 };
  }
  const r = sampleExponentialRadius(u0) * SCENE_RD * 0.9;
  const phi = 2 * Math.PI * u1;
  return {
    x: r * det.cos(phi), y: r * det.sin(phi), z: evalDiscWarpZ(ctx, r, phi) + g3 * 0.02,
    part: 5, big: isHii ? 2 : 1, logAge: isHii ? 6.6 : 7.2, logZ: 0,
  };
}

export function subjectStarPlaces(params: ProceduralGalaxyParams): readonly [number, number, number][] {
  const seed = params.seed >>> 0;
  const subj = params.subjectMode ?? 'galaxy';
  const out: [number, number, number][] = [];
  if (subj === 'star') out.push([0, 0, 1.25]);
  const count = subj === 'star' ? 8 : 4;
  for (let k = 0; k < count; k++) {
    out.push([
      (randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 0) - 0.5) * 4.8,
      (randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 1) - 0.5) * 4.8,
      (randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 2) - 0.5) * 4.8,
    ]);
  }
  return out;
}

export type DrawnGalaxyInput =
  | ProceduralGalaxyParams
  | { readonly structureCtx: GalaxyStructureContext; readonly galaxies?: readonly { readonly ctx: GalaxyStructureContext }[] };

export function galaxyPlaceSource(input: DrawnGalaxyInput): StellarPlaceSource {
  const params = 'structureCtx' in input ? input.structureCtx.params : input;
  const composed = isComposed(params) || ('structureCtx' in input && Boolean(input.structureCtx.placedPopulations));
  if (!composed) {
    const ctx = 'structureCtx' in input ? input.structureCtx : buildGalaxyStructureContext(params, true);
    return { ctx, parts: [{ ctx, map: null, weight: Math.max(params.intrinsicLum1e6LsunR, 1) }] };
  }
  const scene = buildGalaxyScene(params);
  const existing = 'structureCtx' in input ? input.galaxies : undefined;
  const parts: GalaxyLightPart[] = scene.galaxies.map(({ spec, map }, i) => ({
    ctx: existing?.[i]?.ctx ?? buildGalaxyStructureContext(spec.params, true),
    map,
    weight: Math.max(spec.params.intrinsicLum1e6LsunR, 1),
  }));
  const first = parts[0]!.ctx;
  const ctx: GalaxyStructureContext = 'structureCtx' in input
    ? input.structureCtx
    : { ...first, params, placedPopulations: true };
  return { ctx, parts };
}

export function mapStellarPlace(map: DeformationMap | null, place: SampledStellarPlace, smp = newMapSample()): SampledStellarPlace {
  if (!map) return place;
  const disc = place.part === 4;
  const [x, y, z] = mapPoint(map, [place.x, place.y, place.z], place.part < 2, smp).x;
  return { ...place, x, y, z, logAge: disc ? tidalLogAgeYr(place.logAge, map, smp) : place.logAge };
}
