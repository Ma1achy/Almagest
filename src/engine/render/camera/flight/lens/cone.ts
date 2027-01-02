import { dot, sub, unit } from '../../../../../core/math/vec';
import { astronomicalUnitM, lightSpeedMS, parsecM, solarRadiusM } from '../../../../../core/physics/constants';
import {
  childFrame,
  PC_PER_KM,
  positionAt,
  universeFrame,
  type Frame,
  type Vec3,
} from '../../../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../core/result';
import type { Metres, Pixels, Radians } from '../../../../../core/units';
import type { StarCell, StellarBranches, TreeStar } from '../../../../../makers/cosmos/galaxy/subsystems/stars/gives';
import type { Answer, Take } from '../../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../../universe/address/place-key';
import { stellarTrack } from '../../../../../universe/ages/stellar-track';
import { places } from '../../../../../universe/systems/orbits/orbit';
import type { Body, StarSystem } from '../../../../../universe/systems/record';
import type { Moment } from '../../../../../universe/time/clock';
import { defaultCamera } from '../state';
import {
  evaluateAngularDetail,
  type AngularDetail,
  type DetailStage,
  type SubjectKind,
} from './angular';
import {
  apertureForAngleM,
  glassResolution,
  type DetailMedium,
  type GlassReading,
  type GlassSetting,
} from './glass';
import { lockCameraOn, retardedMoment, targetRayErrorPx } from './lock';
import { foregroundGrid, planStretches, type ForegroundGrid, type RayStretch } from './stretches';

const PC_PER_M = PC_PER_KM / 1000;
// source: docs/endless-zoom.md §3.4, cell and star cone traversal budgets
const DEFAULT_MAX_CELLS = 40_000;
const DEFAULT_MAX_STARS = 12_000;
const DEFAULT_CELL_OPEN_PX = 4;
const DEFAULT_SYSTEM_REACH_AU = 40;
const DEFAULT_NEAR_PC = 1e-12;
const CORONAL_LOOP_SCALE_M: Metres = 70_000;

export interface ViewCone {
  readonly eyePc: Vec3;
  readonly axes: readonly [Vec3, Vec3, Vec3];
  readonly focalPx: Pixels;
  readonly widthPx: Pixels;
  readonly heightPx: Pixels;
  readonly nearPc?: number;
  readonly glass?: GlassReading;
}

export interface ConeBudget {
  readonly maxCells?: number;
  readonly maxStars?: number;
  readonly cellOpenPx?: Pixels;
  readonly systemReachAu?: number;
}

export interface ConeStar {
  readonly address: string;
  readonly atPc: Vec3;
  readonly distancePc: number;
  readonly distanceM: Metres;
  readonly xPx: Pixels;
  readonly yPx: Pixels;
  readonly massSun: number;
  readonly ageGyr: number;
  readonly lightLsunR: number;
  readonly apparentFlux: number;
  readonly radiusM: Metres;
  readonly diameterPx: Pixels;
  readonly stage: DetailStage;
  readonly openSystem: boolean;
  readonly pointShare: number;
  readonly discShare: number;
}

export interface ConeWalkResult {
  readonly cellsVisited: number;
  readonly cellsOpened: number;
  readonly starsExamined: number;
  readonly stars: readonly ConeStar[];
  readonly discStars: number;
  readonly openSystems: number;
  readonly resolvedLightLsunR: number;
  readonly unresolvedLightLsunR: number;
  readonly totalConeLightLsunR: number;
  readonly budgetHit: boolean;
}

function boxIntersectsCone(
  atPc: Vec3,
  edgePc: number,
  eyePc: Vec3,
  axes: readonly [Vec3, Vec3, Vec3],
  wx: number,
  wy: number,
  nearPc: number,
): { hit: boolean; nearDepthPc: number; centreDepthPc: number } {
  const half = 0.5 * edgePc;
  const radius = Math.sqrt(3) * half;
  const dx = atPc[0] - eyePc[0];
  const dy = atPc[1] - eyePc[1];
  const dz = atPc[2] - eyePc[2];
  const centreDepthPc = -(dx * axes[2][0] + dy * axes[2][1] + dz * axes[2][2]);
  if (centreDepthPc + radius <= nearPc) return { hit: false, nearDepthPc: 0, centreDepthPc };
  const nearDepthPc = Math.max(nearPc, centreDepthPc - radius);
  const farDepthPc = centreDepthPc + radius;
  const rx = Math.abs(dx * axes[0][0] + dy * axes[0][1] + dz * axes[0][2]);
  const ry = Math.abs(dx * axes[1][0] + dy * axes[1][1] + dz * axes[1][2]);
  const sx = Math.hypot(1, wx);
  const sy = Math.hypot(1, wy);
  if (rx > wx * farDepthPc + radius * sx) return { hit: false, nearDepthPc, centreDepthPc };
  if (ry > wy * farDepthPc + radius * sy) return { hit: false, nearDepthPc, centreDepthPc };
  return { hit: true, nearDepthPc, centreDepthPc };
}

function starRadiusM(star: Pick<TreeStar, 'massSun' | 'ironDex' | 'ageGyr'>): Metres {
  const tracked = stellarTrack(star.massSun, star.ironDex, Math.max(0, star.ageGyr));
  return Math.max(tracked.radiusSuns, 1e-6) * solarRadiusM;
}

export function walkStarCone(
  branches: StellarBranches,
  cone: ViewCone,
  budget?: ConeBudget,
): ConeWalkResult {
  const maxCells = budget?.maxCells ?? DEFAULT_MAX_CELLS;
  const maxStars = budget?.maxStars ?? DEFAULT_MAX_STARS;
  const cellOpenPx = budget?.cellOpenPx ?? DEFAULT_CELL_OPEN_PX;
  const systemReachM = (budget?.systemReachAu ?? DEFAULT_SYSTEM_REACH_AU) * astronomicalUnitM;
  const nearPc = cone.nearPc ?? DEFAULT_NEAR_PC;
  const halfW = 0.5 * cone.widthPx;
  const halfH = 0.5 * cone.heightPx;
  const wx = halfW / cone.focalPx;
  const wy = halfH / cone.focalPx;
  const glass = cone.glass ?? (() => {
    const res = glassResolution(cone.focalPx, { preset: 'unlimited' });
    return res.ok ? res.value : undefined!;
  })();

  interface FrontierItem {
    readonly cell: StarCell;
    readonly angularEdgePx: number;
    readonly score: number;
  }

  const frontier: FrontierItem[] = [];
  let cellsVisited = 0;
  let cellsOpened = 0;
  let starsExamined = 0;
  let resolvedLightLsunR = 0;
  let unresolvedLightLsunR = 0;
  let budgetHit = false;
  const stars: ConeStar[] = [];

  const considerCell = (cell: StarCell) => {
    const hit = boxIntersectsCone(cell.atPc, cell.edgePc, cone.eyePc, cone.axes, wx, wy, nearPc);
    if (!hit.hit) return;
    cellsVisited++;
    const angularEdgePx = (cell.edgePc * cone.focalPx) / Math.max(hit.nearDepthPc, nearPc);
    const apparentLight = cell.lightLsunR / Math.max(hit.nearDepthPc * hit.nearDepthPc, 1e-24);
    frontier.push({ cell, angularEdgePx, score: angularEdgePx * Math.max(1e-12, Math.log1p(apparentLight)) });
  };

  for (const root of branches.cells) considerCell(root);

  const acceptStar = (star: TreeStar): boolean => {
    starsExamined++;
    const rel = sub(star.atPc, cone.eyePc);
    const depthPc = -dot(rel, cone.axes[2]);
    if (!(depthPc > nearPc)) return false;
    const rx = dot(rel, cone.axes[0]);
    const ry = dot(rel, cone.axes[1]);
    if (Math.abs(rx) > wx * depthPc || Math.abs(ry) > wy * depthPc) return false;
    const distancePc = Math.hypot(rel[0], rel[1], rel[2]);
    const distanceM = distancePc * parsecM;
    const radiusM = starRadiusM(star);
    const detail = evaluateAngularDetail('star', radiusM, distanceM, cone.focalPx, glass);
    const systemDetail = evaluateAngularDetail('system', systemReachM, distanceM, cone.focalPx, glass);
    stars.push({
      address: star.address,
      atPc: star.atPc,
      distancePc,
      distanceM,
      xPx: halfW + (rx / depthPc) * cone.focalPx,
      yPx: halfH + (ry / depthPc) * cone.focalPx,
      massSun: star.massSun,
      ageGyr: star.ageGyr,
      lightLsunR: star.lightLsunR,
      apparentFlux: star.lightLsunR / (distancePc * distancePc),
      radiusM,
      diameterPx: detail.truePx,
      stage: detail.stage,
      openSystem: systemDetail.truePx >= 2,
      pointShare: detail.pointShare,
      discShare: detail.discShare,
    });
    return true;
  };

  while (frontier.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < frontier.length; i++) {
      if (frontier[i]!.score > frontier[bestIdx]!.score) bestIdx = i;
    }
    const current = frontier[bestIdx]!;
    frontier[bestIdx] = frontier[frontier.length - 1]!;
    frontier.pop();

    const { cell, angularEdgePx } = current;
    const canOpen = angularEdgePx >= cellOpenPx && cellsVisited < maxCells && stars.length < maxStars;
    if (!canOpen) {
      if (angularEdgePx >= cellOpenPx) budgetHit = true;
      unresolvedLightLsunR += cell.lightLsunR;
      continue;
    }

    const kids = cell.children();
    if (kids.length > 0) {
      cellsOpened++;
      for (const kid of kids) considerCell(kid);
      continue;
    }

    const members = cell.stars();
    if (stars.length + members.length > maxStars) {
      budgetHit = true;
      unresolvedLightLsunR += cell.lightLsunR;
      continue;
    }
    cellsOpened++;
    let cellResolvedLight = 0;
    for (const star of members) {
      if (acceptStar(star)) cellResolvedLight += star.lightLsunR;
    }
    resolvedLightLsunR += cellResolvedLight;
    unresolvedLightLsunR += Math.max(0, cell.lightLsunR - cellResolvedLight);
  }

  for (const group of branches.clusters) {
    const hit = boxIntersectsCone(group.atPc, 2 * group.radiusPc, cone.eyePc, cone.axes, wx, wy, nearPc);
    if (!hit.hit) continue;
    const clusterPx = (2 * group.radiusPc * cone.focalPx) / Math.max(hit.nearDepthPc, nearPc);
    if (clusterPx < cellOpenPx || stars.length + group.count > maxStars) {
      unresolvedLightLsunR += group.lightLsunR;
      continue;
    }
    let groupLight = 0;
    for (let i = 0; i < group.count; i++) {
      const member = group.member(i);
      if (!member.ok) continue;
      if (acceptStar(member.value)) groupLight += member.value.lightLsunR;
    }
    resolvedLightLsunR += groupLight;
    unresolvedLightLsunR += Math.max(0, group.lightLsunR - groupLight);
  }

  stars.sort((a, b) => b.diameterPx - a.diameterPx || b.apparentFlux - a.apparentFlux);
  const discStars = stars.filter(s => s.stage === 'disc' || s.stage === 'surface' || s.stage === 'below-floor').length;
  const openSystems = stars.filter(s => s.openSystem).length;

  return {
    cellsVisited,
    cellsOpened,
    starsExamined,
    stars,
    discStars,
    openSystems,
    resolvedLightLsunR,
    unresolvedLightLsunR,
    totalConeLightLsunR: resolvedLightLsunR + unresolvedLightLsunR,
    budgetHit,
  };
}

export interface InspectedBody {
  readonly id: string;
  readonly name: string;
  readonly kind: Body['kind'];
  readonly radiusM: Metres;
  readonly distanceM: Metres;
  readonly detail: AngularDetail;
}

export interface LongLensReport {
  readonly address: string;
  readonly observerPc: Vec3;
  readonly targetPc: Vec3;
  readonly distancePc: number;
  readonly distanceM: Metres;
  readonly lightTimeS: number;
  readonly evaluatedMoment: Moment;
  readonly fieldRad: Radians;
  readonly focalPx: Pixels;
  readonly f32ErrorPx: Pixels;
  readonly glass: GlassReading;
  readonly foreground: ForegroundGrid;
  readonly stretches: readonly RayStretch[];
  readonly subject: AngularDetail;
  readonly flareLoopApertureM?: Metres;
  readonly bodies: readonly InspectedBody[];
  readonly interveningStars: number;
}

export interface LongLensQuery {
  readonly address: string;
  readonly moment: Moment;
  readonly observerPc?: Vec3;
  readonly observerAddress?: string;
  readonly fieldRad?: Radians;
  readonly widthPx?: Pixels;
  readonly heightPx?: Pixels;
  readonly glass?: GlassSetting;
  readonly lightTime?: boolean;
  readonly featureM?: Metres;
  readonly medium?: DetailMedium;
}

function subjectKindOf(body: Body): SubjectKind {
  if (body.make === 'hole') return 'black-hole';
  return body.kind;
}

function bodyOffsetInSystemM(system: StarSystem, bodyId: string, evalMoment: Moment): Vec3 {
  const map = places(system, evalMoment);
  return map.get(bodyId) ?? [0, 0, 0];
}

export async function inspectTargetThroughLens(
  take: Take,
  query: LongLensQuery,
): Promise<Answer<LongLensReport>> {
  const parts = placeParts(query.address);
  if (!parts.ok || !parts.value.star) {
    return failed({ kind: 'nothing-there', address: query.address, what: 'a star or body address' });
  }
  const { galaxy, star, body: bodyId } = parts.value;
  const starAddress = placeKey({ galaxy, star });

  const treeFace = await take('star-tree');
  if (!treeFace.ok) return treeFace;
  const tree = await treeFace.value.of({ address: galaxy, moment: query.moment });
  if (!tree.ok) return tree;
  if (!tree.value.branches) return failed({ kind: 'part-not-in-yet', what: 'stellar branches' });

  const foundStar = tree.value.branches.star(starAddress);
  if (!foundStar.ok) return foundStar;
  const targetStar = foundStar.value;

  let observerPc: Vec3 = query.observerPc ?? [0, 0, 0];
  let observerBodyOffsetM: Vec3 = [0, 0, 0];
  let sameSystem = false;

  if (query.observerAddress) {
    const obsParts = placeParts(query.observerAddress);
    if (!obsParts.ok || !obsParts.value.star) {
      return failed({ kind: 'nothing-there', address: query.observerAddress, what: 'an observer star or body address' });
    }
    if (obsParts.value.galaxy !== galaxy) {
      return failed({ kind: 'part-not-in-yet', what: 'intergalactic observer-to-target sightlines through star-tree' });
    }
    const obsStarAddr = placeKey({ galaxy, star: obsParts.value.star });
    const obsStar = tree.value.branches.star(obsStarAddr);
    if (!obsStar.ok) return obsStar;
    observerPc = obsStar.value.atPc;
    sameSystem = obsStarAddr === starAddress;
    if (obsParts.value.body) {
      const agesFace = await take('ages');
      if (!agesFace.ok) return agesFace;
      const obsAged = await agesFace.value.of({ address: obsStarAddr, moment: query.moment });
      if (!obsAged.ok) return obsAged;
      const obsSystem = obsAged.value.system?.system;
      if (obsSystem) {
        const b = obsSystem.bodies.find(x => x.id === obsParts.value.body);
        if (!b) return failed({ kind: 'nothing-there', address: query.observerAddress, what: 'observer body' });
        const atM = bodyOffsetInSystemM(obsSystem, b.id, query.moment);
        observerBodyOffsetM = [atM[0] + b.radius, atM[1], atM[2]];
      }
    }
  }

  const agesFace = await take('ages');
  if (!agesFace.ok) return agesFace;
  const firstAged = await agesFace.value.of({ address: query.address, moment: query.moment });
  if (!firstAged.ok) return firstAged;

  const initialDeltaPc = sub(targetStar.atPc, observerPc);
  const initialSystem = firstAged.value.system?.system;
  let targetBodyOffsetM: Vec3 = [0, 0, 0];
  if (initialSystem && bodyId) {
    targetBodyOffsetM = bodyOffsetInSystemM(initialSystem, bodyId, query.moment);
  }
  const initialDeltaM: Vec3 = [
    initialDeltaPc[0] * parsecM + (targetBodyOffsetM[0] - observerBodyOffsetM[0]),
    initialDeltaPc[1] * parsecM + (targetBodyOffsetM[1] - observerBodyOffsetM[1]),
    initialDeltaPc[2] * parsecM + (targetBodyOffsetM[2] - observerBodyOffsetM[2]),
  ];
  const initialDistanceM = Math.hypot(initialDeltaM[0], initialDeltaM[1], initialDeltaM[2]);
  if (!(initialDistanceM > 0)) {
    return failed({ kind: 'outside-law', law: 'long-lens', says: 'Observer and target occupy the same point.' });
  }

  const evalMoment = query.lightTime ? retardedMoment(query.moment, initialDistanceM) : query.moment;
  const aged = evalMoment === query.moment
    ? firstAged
    : await agesFace.value.of({ address: query.address, moment: evalMoment });
  if (!aged.ok) return aged;

  const system = aged.value.system?.system;
  const targetBody = bodyId
    ? system?.bodies.find(b => b.id === bodyId) ?? aged.value.body
    : aged.value.body ?? system?.bodies.find(b => b.kind === 'star');
  if (!targetBody) {
    return failed({ kind: 'nothing-there', address: query.address, what: 'body at this date' });
  }

  const bodyPositionsM = system ? places(system, evalMoment) : new Map<string, Vec3>();
  const finalTargetOffsetM = bodyPositionsM.get(targetBody.id) ?? [0, 0, 0];
  const deltaM: Vec3 = [
    initialDeltaPc[0] * parsecM + (finalTargetOffsetM[0] - observerBodyOffsetM[0]),
    initialDeltaPc[1] * parsecM + (finalTargetOffsetM[1] - observerBodyOffsetM[1]),
    initialDeltaPc[2] * parsecM + (finalTargetOffsetM[2] - observerBodyOffsetM[2]),
  ];
  const distanceM = Math.hypot(deltaM[0], deltaM[1], deltaM[2]);
  const distancePc = distanceM / parsecM;

  const widthPx = query.widthPx ?? 1600;
  const heightPx = query.heightPx ?? 1600;
  const fieldRad = query.fieldRad ?? Math.max(1e-16, Math.min(Math.PI / 3, (4 * targetBody.radius) / distanceM));
  const focalPx = (0.5 * heightPx) / Math.tan(0.5 * fieldRad);
  const glassRes = glassResolution(focalPx, query.glass);
  if (!glassRes.ok) {
    return failed({ kind: 'outside-law', law: 'long-lens', says: glassRes.error.say });
  }
  const glass = glassRes.value;

  const universe = universeFrame();
  const galaxyFrame = childFrame(universe, { id: galaxy, kind: 'galaxy', unitPc: 1, radius: 1e6 });
  const targetSystemFrame = childFrame(galaxyFrame, { id: starAddress, kind: 'system', unitPc: PC_PER_M, offset: targetStar.atPc, radius: 1e16 });
  const targetBodyFrame = childFrame(targetSystemFrame, { id: query.address, kind: 'body', unitPc: PC_PER_M, offset: finalTargetOffsetM, radius: Math.max(targetBody.radius * 4, 1e6) });
  const observerFrameId = query.observerAddress ?? `${galaxy}/observer`;
  const observerSystemFrame: Frame = sameSystem
    ? targetSystemFrame
    : childFrame(galaxyFrame, { id: observerFrameId, kind: 'system', unitPc: PC_PER_M, offset: observerPc, radius: 1e16 });
  const known = sameSystem
    ? [universe, galaxyFrame, targetSystemFrame, targetBodyFrame]
    : [universe, galaxyFrame, observerSystemFrame, targetSystemFrame, targetBodyFrame];
  const frames = { scene: galaxyFrame, known };
  const eyePos = positionAt(observerSystemFrame, observerBodyOffsetM);
  const targetPos = positionAt(targetBodyFrame, [0, 0, 0]);
  const cam = { ...defaultCamera(widthPx, heightPx), mode: 'fly' as const, fovYDeg: (fieldRad * 180) / Math.PI };
  cam.flyPos = [...(sameSystem ? targetStar.atPc : observerPc)];
  cam.place = { at: eyePos, flyPos: [...cam.flyPos] };
  const locked = lockCameraOn(cam, frames, targetPos, { address: query.address, lightTime: query.lightTime });
  if (!locked.ok) {
    return failed({ kind: 'outside-law', law: 'long-lens', says: locked.error.say });
  }

  const f32ErrorPx = Math.max(
    targetRayErrorPx(cam, frames, targetPos, 0.5 * widthPx - 0.5, 0.5 * heightPx - 0.5),
    targetRayErrorPx(cam, frames, targetPos, -0.35 * widthPx, 0.25 * heightPx),
  );

  const forward = unit(deltaM);
  const back: Vec3 = [-forward[0], -forward[1], -forward[2]];
  const upHint: Vec3 = Math.abs(back[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const right = unit([
    upHint[1] * back[2] - upHint[2] * back[1],
    upHint[2] * back[0] - upHint[0] * back[2],
    upHint[0] * back[1] - upHint[1] * back[0],
  ]);
  const down = unit([
    back[1] * right[2] - back[2] * right[1],
    back[2] * right[0] - back[0] * right[2],
    back[0] * right[1] - back[1] * right[0],
  ]);
  const coneWalk = walkStarCone(tree.value.branches, {
    eyePc: [
      observerPc[0] + observerBodyOffsetM[0] / parsecM,
      observerPc[1] + observerBodyOffsetM[1] / parsecM,
      observerPc[2] + observerBodyOffsetM[2] / parsecM,
    ],
    axes: [right, down, back],
    focalPx,
    widthPx,
    heightPx,
    glass,
  }, { maxCells: 1024, maxStars: 256 });
  const intervening = coneWalk.stars
    .filter(s => s.address !== starAddress && s.distanceM < distanceM)
    .slice(0, 8)
    .map(s => ({ distanceM: s.distanceM, radiusM: s.radiusM, label: s.address }));

  const stretches = planStretches({
    nearM: 1,
    farM: Math.max(distanceM * 10, 1e21),
    targetM: distanceM,
    targetRadiusM: targetBody.radius,
    focalPx,
    widthPx,
    heightPx,
    intervening,
  });

  const featureRadiusM = query.featureM ? 0.5 * query.featureM : targetBody.radius;
  const subject = evaluateAngularDetail(
    subjectKindOf(targetBody),
    featureRadiusM,
    distanceM,
    focalPx,
    glass,
    query.medium,
  );

  const bodies: InspectedBody[] = (system?.bodies ?? [targetBody]).map(b => {
    const posM = bodyPositionsM.get(b.id) ?? [0, 0, 0];
    const bDeltaM: Vec3 = [
      initialDeltaPc[0] * parsecM + (posM[0] - observerBodyOffsetM[0]),
      initialDeltaPc[1] * parsecM + (posM[1] - observerBodyOffsetM[1]),
      initialDeltaPc[2] * parsecM + (posM[2] - observerBodyOffsetM[2]),
    ];
    const bDistM = Math.hypot(bDeltaM[0], bDeltaM[1], bDeltaM[2]);
    return {
      id: b.id,
      name: b.name,
      kind: b.kind,
      radiusM: b.radius,
      distanceM: bDistM,
      detail: evaluateAngularDetail(subjectKindOf(b), b.radius, bDistM, focalPx, glass),
    };
  });

  const flareLoopApertureM = targetBody.kind === 'star'
    ? apertureForAngleM(CORONAL_LOOP_SCALE_M / distanceM, glass.wavelengthUm)
    : undefined;

  return succeeded({
    address: query.address,
    observerPc,
    targetPc: [
      targetStar.atPc[0] + finalTargetOffsetM[0] / parsecM,
      targetStar.atPc[1] + finalTargetOffsetM[1] / parsecM,
      targetStar.atPc[2] + finalTargetOffsetM[2] / parsecM,
    ],
    distancePc,
    distanceM,
    lightTimeS: distanceM / lightSpeedMS,
    evaluatedMoment: evalMoment,
    fieldRad,
    focalPx,
    f32ErrorPx,
    glass,
    foreground: foregroundGrid(fieldRad),
    stretches,
    subject,
    ...(flareLoopApertureM !== undefined && { flareLoopApertureM }),
    bodies,
    interveningStars: coneWalk.stars.filter(s => s.address !== starAddress && s.distanceM < distanceM).length,
  });
}
