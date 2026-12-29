import { byName, inSpace } from '../../../core/random/chain';
import type { Moment } from '../../../universe/time/clock';
import { meanParticleMassKg } from './settled';
import type {
  ParticleDesign,
  ParticlePlaceCauses,
  ParticleSourceRecord,
  ParticleSurfacePatch,
  ParticleWindField,
  Vector3M,
} from './types';

export interface WorldCellSpec {
  readonly parentAddress: string;
  readonly parentSeed: number;
  readonly level: number;
  readonly cellX: number;
  readonly cellY: number;
  readonly cellZ: number;
  readonly cellWidthM: number;
  readonly cellHeightM: number;
  readonly epoch?: Moment;
}

export function worldCellAddress(spec: Pick<WorldCellSpec, 'parentAddress' | 'level' | 'cellX' | 'cellY' | 'cellZ'>): string {
  return `${spec.parentAddress}/pcell:${spec.level},${spec.cellX},${spec.cellY},${spec.cellZ}`;
}

export function worldCellCenterM(spec: Pick<WorldCellSpec, 'cellX' | 'cellY' | 'cellZ' | 'cellWidthM' | 'cellHeightM'>): Vector3M {
  return [
    (spec.cellX + 0.5) * spec.cellWidthM,
    (spec.cellY + 0.5) * spec.cellWidthM,
    (spec.cellZ + 0.5) * spec.cellHeightM,
  ];
}

const fallsFromAbove = (design: ParticleDesign): boolean => design.causes.minRainMmPerHour !== undefined;

export function sourceFromDesignInCell(
  spec: WorldCellSpec,
  design: ParticleDesign,
  place: Pick<ParticlePlaceCauses, 'fluidDensityKgM3' | 'gravityMps2' | 'rainMmPerHour' | 'orbitRadPerS'>,
  wind: ParticleWindField,
  surface: ParticleSurfacePatch,
  rateShare = 1,
): ParticleSourceRecord | undefined {
  const { emission, body, termination } = design.parts;
  const sheet = design.causes.domain === 'sheet', aloft = fallsFromAbove(design);
  const middleM = worldCellCenterM(spec), halfHeightM = 0.5 * spec.cellHeightM;
  const lowestM = middleM[2] - halfHeightM, highestM = middleM[2] + halfHeightM;
  const holds = (heightM: number) => heightM >= lowestM && heightM < highestM;
  const surfaceM = Math.max(surface.groundHeightAtOriginM, surface.waterLevelM ?? -Infinity);
  if (aloft ? highestM <= surfaceM : !holds(surfaceM)) return undefined;

  const halfExtentM: Vector3M = !sheet ? emission.halfExtentM
    : [0.5 * spec.cellWidthM, 0.5 * spec.cellWidthM, aloft ? halfHeightM : Math.min(halfHeightM, emission.halfExtentM[2])];
  const originZM = aloft ? middleM[2]
    : termination.underwater && surface.waterLevelM !== null ? surface.waterLevelM - halfExtentM[2] - 0.05
      : surfaceM + halfExtentM[2] + 0.05;
  const address = `${worldCellAddress(spec)}/${design.id}`;
  const made: ParticleSourceRecord = {
    address,
    seed: byName(inSpace(spec.parentSeed, 'stand', spec.level, spec.cellX, spec.cellY, spec.cellZ), 'individual', design.id),
    designId: design.id,
    epoch: spec.epoch ?? 0n,
    durationS: null,
    peakRatePerS: emission.baseRatePerS,
    activeRateShare: Math.min(1, Math.max(0, rateShare)),
    originM: [middleM[0], middleM[1], originZM],
    fluidDensityKgM3: place.fluidDensityKgM3,
    gravityMps2: place.gravityMps2,
    parts: {
      ...design.parts,
      emission: { ...emission, halfExtentM },
      forces: { ...design.parts.forces, defaultGravityMps2: place.gravityMps2, orbitRadPerS: place.orbitRadPerS ?? design.parts.forces.orbitRadPerS },
    },
    wind,
    surface,
  };
  if (!sheet) return made;
  const areaM2 = spec.cellWidthM * spec.cellWidthM;
  if (!aloft) return { ...made, peakRatePerS: emission.ratePerM2PerS * areaM2 };
  // source: 1 mm of water in an hour is 1/3600 kg on each m2 a second; falling at v they stand 1/v apart, each cell renewing its own within a life.
  const perM2PerS = place.rainMmPerHour / 3600 / meanParticleMassKg(made);
  return { ...made, peakRatePerS: (perM2PerS * areaM2 * spec.cellHeightM) / (body.terminalSpeedMps * emission.maxLifeS) };
}

export interface Around {
  readonly parentAddress: string;
  readonly parentSeed: number;
  readonly eyeM: Vector3M;
  readonly reachM: number;
  readonly cellWidthM: number;
  readonly cellHeightM: number;
  readonly level: number;
  readonly epoch?: Moment;
}

export function cellsInReach({ eyeM, reachM, ...cell }: Around, design: ParticleDesign, windMps: number): WorldCellSpec[] {
  const { emission, body, forces } = design.parts, longestS = emission.maxLifeS * (1 + emission.lifeJitter);
  const strayM = (windMps + forces.vortexSpinMps + emission.velocitySpreadMps) * longestS + body.flutterAmplitudeM;
  const fallenM = fallsFromAbove(design) ? (body.terminalSpeedMps + emission.velocitySpreadMps) * longestS : 0;
  const span = (at: number, below: number, above: number, sizeM: number) => {
    const first = Math.floor((at - below) / sizeM);
    return Array.from({ length: Math.floor((at + above) / sizeM) - first + 1 }, (_, i) => first + i);
  };
  const across = reachM + strayM;
  return span(eyeM[2], reachM, reachM + fallenM, cell.cellHeightM).flatMap(cellZ =>
    span(eyeM[1], across, across, cell.cellWidthM).flatMap(cellY =>
      span(eyeM[0], across, across, cell.cellWidthM).map(cellX => ({ ...cell, cellX, cellY, cellZ }))));
}
