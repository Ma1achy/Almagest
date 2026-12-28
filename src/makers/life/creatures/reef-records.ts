import { draw } from '../../../core/random/chain';
import { cos, exp, log, pow, sin } from '../../../core/math/det';
import type { Vec3 } from './growth/types';

export type ReefGrowthForm =
  | 'bush'
  | 'table'
  | 'mound'
  | 'brain'
  | 'stars'
  | 'plate'
  | 'pillar'
  | 'disc'
  | 'crowns'
  | 'fan'
  | 'whip'
  | 'sponge'
  | 'kelp'
  | 'seagrass'
  | 'weed'
  | 'vent-chimney';

export interface ReefSpeciesBase {
  readonly id: string;
  readonly latin: string;
  readonly group: 'stony-coral' | 'soft-coral' | 'sponge' | 'invertebrate' | 'weed' | 'vent';
  readonly form: ReefGrowthForm;
  readonly kingdom: 'animal' | 'plant';
  readonly trophic: 'autotroph' | 'filter' | 'herbivore' | 'chemotroph';
  readonly widthRangeM: readonly [number, number];
  readonly heightOverWidth: number;
  readonly tipRadiusM: number;
  readonly baseGainM: number;
  readonly branchGapM: number;
  readonly forkDeg: number;
  readonly lightOptShare: number;
  readonly lightSpreadLog: number;
  readonly flowOptShare: number;
  readonly flowSpread: number;
  readonly steepOptShare: number;
  readonly depthRangeM: readonly [number, number];
  readonly primaryRgb: Vec3;
  readonly secondaryRgb: Vec3;
  readonly builder: boolean;
  readonly limpShare: number;
}

// source: exp/port-creatures 13dcd8f6a reef/old/{coral,soft,weed,zone}.ts & Kaandorp et al. 2005 Proc. R. Soc. B 272:127-133
export const REEF_SPECIES_BASES: readonly ReefSpeciesBase[] = [
  { id: 'reef-staghorn', latin: 'Acropora cervicornis', group: 'stony-coral', form: 'bush', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.55, 1.4], heightOverWidth: 0.62, tipRadiusM: 0.0042, baseGainM: 0.03, branchGapM: 0.058, forkDeg: 52, lightOptShare: 0.45, lightSpreadLog: 0.7, flowOptShare: 0.35, flowSpread: 0.25, steepOptShare: 0.15, depthRangeM: [1, 28], primaryRgb: [0.68, 0.56, 0.44], secondaryRgb: [0.78, 0.68, 0.86], builder: true, limpShare: 0 },
  { id: 'reef-corymb', latin: 'Acropora nasuta', group: 'stony-coral', form: 'bush', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.26, 0.5], heightOverWidth: 0.48, tipRadiusM: 0.0046, baseGainM: 0.02, branchGapM: 0.024, forkDeg: 38, lightOptShare: 0.65, lightSpreadLog: 0.55, flowOptShare: 0.65, flowSpread: 0.28, steepOptShare: 0.15, depthRangeM: [0.5, 16], primaryRgb: [0.62, 0.49, 0.64], secondaryRgb: [0.84, 0.66, 0.88], builder: true, limpShare: 0 },
  { id: 'reef-fingers', latin: 'Acropora humilis', group: 'stony-coral', form: 'bush', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.24, 0.45], heightOverWidth: 0.42, tipRadiusM: 0.0085, baseGainM: 0.03, branchGapM: 0.031, forkDeg: 30, lightOptShare: 0.85, lightSpreadLog: 0.35, flowOptShare: 0.9, flowSpread: 0.22, steepOptShare: 0.1, depthRangeM: [0.3, 8], primaryRgb: [0.74, 0.54, 0.58], secondaryRgb: [0.88, 0.76, 0.78], builder: true, limpShare: 0 },
  { id: 'reef-table', latin: 'Acropora hyacinthus', group: 'stony-coral', form: 'table', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.9, 2.2], heightOverWidth: 0.27, tipRadiusM: 0.0045, baseGainM: 0.03, branchGapM: 0.035, forkDeg: 44, lightOptShare: 0.55, lightSpreadLog: 0.45, flowOptShare: 0.55, flowSpread: 0.25, steepOptShare: 0.35, depthRangeM: [1, 22], primaryRgb: [0.66, 0.58, 0.42], secondaryRgb: [0.78, 0.82, 0.58], builder: true, limpShare: 0 },
  { id: 'reef-cauliflower', latin: 'Pocillopora damicornis', group: 'stony-coral', form: 'bush', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.22, 0.42], heightOverWidth: 0.66, tipRadiusM: 0.0085, baseGainM: 0.03, branchGapM: 0.027, forkDeg: 46, lightOptShare: 0.6, lightSpreadLog: 0.7, flowOptShare: 0.75, flowSpread: 0.3, steepOptShare: 0.3, depthRangeM: [0.5, 25], primaryRgb: [0.76, 0.48, 0.56], secondaryRgb: [0.85, 0.72, 0.74], builder: true, limpShare: 0 },
  { id: 'reef-mound', latin: 'Porites lutea', group: 'stony-coral', form: 'mound', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.7, 3.2], heightOverWidth: 0.62, tipRadiusM: 0.08, baseGainM: 0.2, branchGapM: 0.18, forkDeg: 28, lightOptShare: 0.5, lightSpreadLog: 0.8, flowOptShare: 0.4, flowSpread: 0.35, steepOptShare: 0.15, depthRangeM: [0.5, 35], primaryRgb: [0.64, 0.58, 0.32], secondaryRgb: [0.52, 0.46, 0.28], builder: true, limpShare: 0 },
  { id: 'reef-brain', latin: 'Diploria labyrinthiformis', group: 'stony-coral', form: 'brain', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.26, 0.9], heightOverWidth: 0.68, tipRadiusM: 0.06, baseGainM: 0.14, branchGapM: 0.14, forkDeg: 25, lightOptShare: 0.45, lightSpreadLog: 0.8, flowOptShare: 0.5, flowSpread: 0.35, steepOptShare: 0.2, depthRangeM: [1, 32], primaryRgb: [0.58, 0.56, 0.34], secondaryRgb: [0.36, 0.62, 0.42], builder: true, limpShare: 0 },
  { id: 'reef-deep-plate', latin: 'Leptoseris fragilis', group: 'stony-coral', form: 'plate', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.35, 1.0], heightOverWidth: 0.22, tipRadiusM: 0.014, baseGainM: 0.04, branchGapM: 0.08, forkDeg: 64, lightOptShare: 0.06, lightSpreadLog: 0.9, flowOptShare: 0.2, flowSpread: 0.3, steepOptShare: 0.85, depthRangeM: [24, 125], primaryRgb: [0.52, 0.42, 0.28], secondaryRgb: [0.74, 0.52, 0.24], builder: true, limpShare: 0 },
  { id: 'reef-pillar', latin: 'Dendrogyra cylindrus', group: 'stony-coral', form: 'pillar', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.6, 1.3], heightOverWidth: 1.7, tipRadiusM: 0.055, baseGainM: 0.09, branchGapM: 0.16, forkDeg: 14, lightOptShare: 0.5, lightSpreadLog: 0.4, flowOptShare: 0.35, flowSpread: 0.2, steepOptShare: 0.05, depthRangeM: [2, 22], primaryRgb: [0.62, 0.52, 0.34], secondaryRgb: [0.54, 0.44, 0.28], builder: true, limpShare: 0 },
  { id: 'reef-sun-cups', latin: 'Tubastraea coccinea', group: 'stony-coral', form: 'crowns', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.1, 0.22], heightOverWidth: 0.6, tipRadiusM: 0.009, baseGainM: 0.018, branchGapM: 0.025, forkDeg: 42, lightOptShare: 0.03, lightSpreadLog: 1.0, flowOptShare: 0.55, flowSpread: 0.35, steepOptShare: 1.0, depthRangeM: [8, 110], primaryRgb: [0.88, 0.42, 0.12], secondaryRgb: [0.94, 0.72, 0.18], builder: true, limpShare: 0 },
  { id: 'reef-sea-fan', latin: 'Gorgonia ventalina', group: 'soft-coral', form: 'fan', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.45, 1.0], heightOverWidth: 0.95, tipRadiusM: 0.0028, baseGainM: 0.016, branchGapM: 0.042, forkDeg: 34, lightOptShare: 0.45, lightSpreadLog: 0.8, flowOptShare: 0.6, flowSpread: 0.25, steepOptShare: 0.3, depthRangeM: [2, 40], primaryRgb: [0.52, 0.26, 0.58], secondaryRgb: [0.66, 0.48, 0.38], builder: false, limpShare: 0.16 },
  { id: 'reef-red-fan', latin: 'Melithaea ochracea', group: 'soft-coral', form: 'fan', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.5, 1.6], heightOverWidth: 0.9, tipRadiusM: 0.0032, baseGainM: 0.02, branchGapM: 0.055, forkDeg: 36, lightOptShare: 0.05, lightSpreadLog: 1.0, flowOptShare: 0.55, flowSpread: 0.25, steepOptShare: 1.0, depthRangeM: [18, 95], primaryRgb: [0.78, 0.18, 0.16], secondaryRgb: [0.92, 0.74, 0.28], builder: false, limpShare: 0.16 },
  { id: 'reef-whips', latin: 'Ellisella elongata', group: 'soft-coral', form: 'whip', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.6, 1.5], heightOverWidth: 1.35, tipRadiusM: 0.0022, baseGainM: 0.006, branchGapM: 0.09, forkDeg: 12, lightOptShare: 0.04, lightSpreadLog: 1.0, flowOptShare: 0.4, flowSpread: 0.25, steepOptShare: 0.9, depthRangeM: [20, 120], primaryRgb: [0.76, 0.22, 0.18], secondaryRgb: [0.88, 0.64, 0.54], builder: false, limpShare: 0.3 },
  { id: 'reef-barrel-sponge', latin: 'Xestospongia muta', group: 'sponge', form: 'sponge', kingdom: 'animal', trophic: 'filter', widthRangeM: [0.5, 1.3], heightOverWidth: 1.05, tipRadiusM: 0.18, baseGainM: 0.26, branchGapM: 0.3, forkDeg: 10, lightOptShare: 0.12, lightSpreadLog: 0.8, flowOptShare: 0.4, flowSpread: 0.3, steepOptShare: 0.35, depthRangeM: [10, 80], primaryRgb: [0.58, 0.24, 0.26], secondaryRgb: [0.42, 0.28, 0.24], builder: true, limpShare: 0.02 },
  { id: 'reef-giant-kelp', latin: 'Macrocystis pyrifera', group: 'weed', form: 'kelp', kingdom: 'plant', trophic: 'autotroph', widthRangeM: [0.9, 2.6], heightOverWidth: 6.5, tipRadiusM: 0.0052, baseGainM: 0.014, branchGapM: 0.22, forkDeg: 22, lightOptShare: 0.55, lightSpreadLog: 0.8, flowOptShare: 0.55, flowSpread: 0.3, steepOptShare: 0.15, depthRangeM: [3, 34], primaryRgb: [0.36, 0.31, 0.11], secondaryRgb: [0.48, 0.42, 0.16], builder: true, limpShare: 0.55 },
  { id: 'reef-seagrass', latin: 'Thalassia testudinum', group: 'weed', form: 'seagrass', kingdom: 'plant', trophic: 'autotroph', widthRangeM: [0.18, 0.45], heightOverWidth: 1.2, tipRadiusM: 0.0022, baseGainM: 0.003, branchGapM: 0.04, forkDeg: 16, lightOptShare: 0.7, lightSpreadLog: 0.55, flowOptShare: 0.3, flowSpread: 0.25, steepOptShare: 0.04, depthRangeM: [0.4, 14], primaryRgb: [0.18, 0.46, 0.16], secondaryRgb: [0.34, 0.42, 0.18], builder: true, limpShare: 0.45 },
  { id: 'reef-sargassum', latin: 'Sargassum natans', group: 'weed', form: 'weed', kingdom: 'plant', trophic: 'autotroph', widthRangeM: [0.22, 0.6], heightOverWidth: 1.1, tipRadiusM: 0.0018, baseGainM: 0.004, branchGapM: 0.05, forkDeg: 32, lightOptShare: 0.9, lightSpreadLog: 0.4, flowOptShare: 0.6, flowSpread: 0.4, steepOptShare: 0.2, depthRangeM: [0, 12], primaryRgb: [0.44, 0.36, 0.12], secondaryRgb: [0.56, 0.46, 0.18], builder: true, limpShare: 0.45 },
  { id: 'reef-vent-tubeworm', latin: 'Riftia pachyptila', group: 'vent', form: 'vent-chimney', kingdom: 'animal', trophic: 'chemotroph', widthRangeM: [0.35, 1.1], heightOverWidth: 1.8, tipRadiusM: 0.018, baseGainM: 0.025, branchGapM: 0.08, forkDeg: 14, lightOptShare: 1e-6, lightSpreadLog: 3.5, flowOptShare: 0.45, flowSpread: 0.35, steepOptShare: 0.4, depthRangeM: [1200, 3800], primaryRgb: [0.82, 0.80, 0.74], secondaryRgb: [0.76, 0.12, 0.14], builder: true, limpShare: 0.12 },
];

export function reefSuitability(base: ReefSpeciesBase, lightShare: number, flowShare: number, steepShare: number, depthM: number): number {
  if (depthM < base.depthRangeM[0] * 0.5 || depthM > base.depthRangeM[1] * 1.35) return 0;
  if (base.group === 'vent') {
    const df = (flowShare - base.flowOptShare) / base.flowSpread;
    return depthM >= base.depthRangeM[0] ? exp(-0.5 * df * df) : 0;
  }
  const lightTerm = (log(Math.max(1e-5, lightShare) / Math.max(1e-5, base.lightOptShare))) / base.lightSpreadLog;
  const flowTerm = (flowShare - base.flowOptShare) / base.flowSpread;
  const steepTerm = Math.max(0, Math.abs(steepShare - base.steepOptShare) - 0.15) / 0.38;
  return exp(-0.5 * (lightTerm * lightTerm + flowTerm * flowTerm + steepTerm * steepTerm));
}

export interface CoralBranchSegment {
  readonly parentIndex: number;
  readonly startM: Vec3;
  readonly endM: Vec3;
  readonly radiusStartM: number;
  readonly radiusEndM: number;
}

// source: Kaandorp et al. 2005 & reef/old/coral.ts shaped(): surf thickens and shortens branches; dim still water opens and thins them
export function growCoralBranches(
  base: ReefSpeciesBase,
  seed: number,
  widthM: number,
  lightShare = base.lightOptShare,
  flowShare = base.flowOptShare,
): readonly CoralBranchSegment[] {
  const flowDelta = flowShare - 0.45;
  const lightLog = log(Math.max(0.01, lightShare) / 0.4);
  const tallRatio = base.heightOverWidth * exp(-0.55 * flowDelta - 0.08 * lightLog);
  const heightM = Math.max(0.05, widthM * tallRatio);
  const tipR = base.tipRadiusM * exp(0.45 * flowDelta);
  const baseR = Math.max(tipR * 1.4, (base.tipRadiusM + base.baseGainM) * exp(0.65 * flowDelta));
  const segs: CoralBranchSegment[] = [];

  if (base.form === 'mound' || base.form === 'brain' || base.form === 'stars' || base.form === 'disc' || base.form === 'sponge') {
    const lobes = base.form === 'disc' ? 3 : 5;
    segs.push({ parentIndex: -1, startM: [0, 0, 0], endM: [0, 0, heightM * 0.55], radiusStartM: widthM * 0.34, radiusEndM: widthM * 0.38 });
    for (let i = 0; i < lobes; i++) {
      const az = (2 * Math.PI * i) / lobes + 0.3 * (draw(seed, 'coral.lobe.az', i) - 0.5);
      const reach = widthM * (0.24 + 0.14 * draw(seed, 'coral.lobe.r', i));
      const topZ = heightM * (0.72 + 0.25 * draw(seed, 'coral.lobe.z', i));
      segs.push({
        parentIndex: 0,
        startM: [0, 0, heightM * 0.42],
        endM: [reach * cos(az), reach * sin(az), topZ],
        radiusStartM: widthM * 0.24,
        radiusEndM: widthM * 0.18,
      });
    }
    return segs;
  }

  if (base.form === 'kelp' || base.form === 'seagrass' || base.form === 'whip' || base.form === 'vent-chimney') {
    const stems = base.form === 'kelp' ? 4 : base.form === 'seagrass' ? 6 : 5;
    segs.push({ parentIndex: -1, startM: [0, 0, 0], endM: [0, 0, Math.min(0.08, heightM * 0.12)], radiusStartM: baseR * 1.6, radiusEndM: baseR * 1.2 });
    for (let s = 0; s < stems; s++) {
      const az = (2 * Math.PI * s) / stems + 0.35 * (draw(seed, 'stipe.az', s) - 0.5);
      const stemH = heightM * (0.72 + 0.28 * draw(seed, 'stipe.h', s));
      const links = base.form === 'kelp' ? 4 : 3;
      let parentIdx = 0;
      let prev: Vec3 = [0, 0, Math.min(0.08, heightM * 0.12)];
      for (let k = 1; k <= links; k++) {
        const u = k / links;
        const flare = widthM * 0.32 * pow(u, 1.35);
        const next: Vec3 = [flare * cos(az), flare * sin(az), stemH * u];
        const r0 = baseR * (1 - 0.45 * ((k - 1) / links));
        const r1 = Math.max(tipR, baseR * (1 - 0.55 * u));
        segs.push({ parentIndex: parentIdx, startM: prev, endM: next, radiusStartM: r0, radiusEndM: r1 });
        parentIdx = segs.length - 1;
        prev = next;
      }
    }
    return segs;
  }

  const flat = base.form === 'table' || base.form === 'plate';
  const fanPlane = base.form === 'fan';
  const trunkTopZ = flat ? heightM * 0.68 : heightM * 0.24;
  segs.push({
    parentIndex: -1,
    startM: [0, 0, 0],
    endM: [0, 0, trunkTopZ],
    radiusStartM: Math.max(baseR * 1.4, widthM * 0.08),
    radiusEndM: Math.max(baseR, widthM * 0.06),
  });

  const primaryBranches = flat ? 7 : fanPlane ? 5 : 6;
  const forkRad = (base.forkDeg * Math.PI) / 180;
  for (let i = 0; i < primaryBranches; i++) {
    const az = fanPlane
      ? -0.45 * Math.PI + (0.9 * Math.PI * i) / Math.max(1, primaryBranches - 1)
      : (2 * Math.PI * i) / primaryBranches + 0.24 * (draw(seed, 'coral.az', i) - 0.5);
    const radialM = widthM * 0.28 * (0.82 + 0.32 * draw(seed, 'coral.rad', i));
    const midZ = flat ? trunkTopZ + heightM * 0.14 : trunkTopZ + (heightM - trunkTopZ) * 0.52;
    const mid: Vec3 = [
      radialM * cos(az),
      fanPlane ? radialM * 0.12 * sin(az) : radialM * sin(az),
      midZ,
    ];
    segs.push({
      parentIndex: 0,
      startM: [0, 0, trunkTopZ],
      endM: mid,
      radiusStartM: baseR,
      radiusEndM: 0.5 * (baseR + tipR),
    });
    const pIdx = segs.length - 1;
    for (let side = -1; side <= 1; side += 2) {
      const subAz = az + side * forkRad * 0.55;
      const outM = widthM * 0.48 * (0.85 + 0.26 * draw(seed, 'coral.tip', i * 2 + (side > 0 ? 1 : 0)));
      const tipZ = flat ? heightM * (0.88 + 0.12 * draw(seed, 'coral.tz', i * 3 + side)) : heightM * (0.78 + 0.22 * draw(seed, 'coral.tz', i * 3 + side));
      const tip: Vec3 = [
        outM * cos(subAz),
        fanPlane ? outM * 0.14 * sin(subAz) : outM * sin(subAz),
        tipZ,
      ];
      segs.push({
        parentIndex: pIdx,
        startM: mid,
        endM: tip,
        radiusStartM: 0.5 * (baseR + tipR),
        radiusEndM: tipR,
      });
    }
  }
  return segs;
}
