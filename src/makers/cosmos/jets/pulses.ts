import { astronomicalUnitM, solarLuminosityW } from '../../../core/physics/constants';
import { across, cross, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { bellDraw, childOf, draw } from '../../../core/random/chain';
import { seconds, YEAR_S, type Moment } from '../../../universe/time/clock';
import { fbmNoise3, gradNoiseValue3x3Into } from './noise';
import {
  buildSphericalOpticalTable,
  lookupSphericalOpticalTable,
  type SphericalOpticalTable,
} from './optical-depth';
import type { FlowShock, JetPointPacket, JetSystemRecord, OutflowCavityRecord, StoredFlowPlacement } from './record';
import { buildFlowTube } from './tube';

// source: 1 au / yr = 4.74047 km/s.
const KM_S_PER_AU_YR = astronomicalUnitM / (YEAR_S * 1000);

export interface MergedPulse {
  readonly positionAu: number;
  readonly speedKmS: number;
  readonly massShare: number;
  readonly ageYears: number;
}

export interface YoungStarJetInput {
  readonly address: string;
  readonly seed: number;
  readonly moment: Moment;
  readonly axis?: Vec3;
  readonly ageMyr: number;
  readonly launchSpeedKmS: number;
  readonly lengthAu: number;
  readonly halfAngleRad: number;
  readonly lineLuminositySuns: number;
  readonly starLuminosityW: number;
  readonly starTemperatureK: number;
  readonly discScaleAu: number;
  readonly envelopeActive: boolean;
  readonly cavityHalfAngleRad: number;
  readonly molecularDominated: boolean;
  readonly redshiftZ?: number;
}

// source: jets-2/closed.py pulses, exact momentum-conserving mergers of overtaking ballistic ejections.
export function mergePulses(
  timeYears: number,
  seed: number,
  options: {
    readonly meanSpeedKmS?: number;
    readonly speedSpread?: number;
    readonly cadenceYears?: number;
    readonly count?: number;
  } = {},
): readonly MergedPulse[] {
  const meanSpeed = options.meanSpeedKmS ?? 300;
  const spread = options.speedSpread ?? 0.19;
  const cadence = options.cadenceYears ?? 22;
  const count = options.count ?? 48;
  const launchWindowYears = count * cadence;
  const baseTime = timeYears - launchWindowYears;
  interface Lump {
    x0Au: number;
    t0Yr: number;
    vAuYr: number;
    mass: number;
    bornYr: number;
    hitYr: number;
  }
  const lumps: Lump[] = [];
  let cursor = baseTime;
  const firstSlot = Math.floor(baseTime / cadence);
  for (let i = 0; i < count; i++) {
    const slot = firstSlot + i;
    const slotSeed = childOf(seed, 'part', slot & 0x7fffffff);
    cursor += cadence * (0.5 + draw(slotSeed, 'yso.pulse.dt'));
    if (cursor >= timeYears) break;
    const dv = Math.max(0.45, Math.min(1.6, 1 + spread * bellDraw(slotSeed, 'yso.pulse.dv')));
    const vAuYr = (meanSpeed * dv) / KM_S_PER_AU_YR;
    const mass = Math.exp(0.6 * bellDraw(slotSeed, 'yso.pulse.m'));
    lumps.push({ x0Au: 0, t0Yr: cursor, vAuYr, mass, bornYr: cursor, hitYr: cursor });
  }
  while (lumps.length > 1) {
    let bestTime = Infinity;
    let bestIndex = -1;
    for (let i = 0; i < lumps.length - 1; i++) {
      const ahead = lumps[i]!;
      const behind = lumps[i + 1]!;
      if (behind.vAuYr > ahead.vAuYr) {
        const tc = (ahead.x0Au - behind.x0Au - ahead.vAuYr * ahead.t0Yr + behind.vAuYr * behind.t0Yr) / (behind.vAuYr - ahead.vAuYr);
        if (tc < timeYears && tc >= Math.max(ahead.t0Yr, behind.t0Yr) && tc < bestTime) {
          bestTime = tc;
          bestIndex = i;
        }
      }
    }
    if (bestIndex < 0) break;
    const ahead = lumps[bestIndex]!;
    const behind = lumps[bestIndex + 1]!;
    const xMerge = ahead.x0Au + ahead.vAuYr * (bestTime - ahead.t0Yr);
    const totalMass = ahead.mass + behind.mass;
    const vMerge = (ahead.mass * ahead.vAuYr + behind.mass * behind.vAuYr) / totalMass;
    lumps.splice(bestIndex, 2, {
      x0Au: xMerge,
      t0Yr: bestTime,
      vAuYr: vMerge,
      mass: totalMass,
      bornYr: ahead.bornYr,
      hitYr: bestTime,
    });
  }
  return lumps.map(p => ({
    positionAu: p.x0Au + p.vAuYr * (timeYears - p.t0Yr),
    speedKmS: p.vAuYr * KM_S_PER_AU_YR,
    massShare: p.mass,
    ageYears: Math.max(0, timeYears - p.hitYr),
  }));
}

const CAVITY_NOISE = new Float64Array(3);

// source: jets-nuclei/yso.py cloud, zero-allocation cavity + flared disc dust density (tau_V per au) along pre-unit axis.
export function outflowCavityDustTauFast(
  xAu: number,
  yAu: number,
  zAu: number,
  axX: number,
  axY: number,
  axZ: number,
  cavity: OutflowCavityRecord,
): number {
  const along = xAu * axX + yAu * axY + zAu * axZ;
  const r2 = xAu * xAu + yAu * yAu + zAu * zAu;
  const r = Math.sqrt(r2);
  const rh = Math.sqrt(Math.max(0, r2 - along * along));
  const core = Math.max(cavity.coreRadiusUnit, 400);
  gradNoiseValue3x3Into(xAu / 2600, yAu / 2600, zAu / 2600 + 5, cavity.seed, CAVITY_NOISE);
  const c0 = CAVITY_NOISE[0]!, c1 = CAVITY_NOISE[1]!, c2 = CAVITY_NOISE[2]!;
  const octaves = r < 1.3 * core ? 3 : r < 2.8 * core ? 2 : 1;
  const n = fbmNoise3(xAu / 1500 + c0, yAu / 1500 + c1, zAu / 1500 + c2, cavity.seed + 5, octaves, 0.7);
  const widthScale = Math.max(cavity.widthUnit / 3000, 0.35);
  const rCav = 150 * (1 + 0.25 * c1) + 6.2 * widthScale * Math.pow(Math.max(Math.abs(along), 1), 0.70) * (1 + 0.28 * c0 + 0.16 * n);
  const cavityWall = 1 / (1 + Math.exp(-(rh - rCav) / (0.10 * rCav + 22)));
  const env = (cavity.envelopeOpticalDepthV / 6000) * Math.pow(1 + (r / core) ** 2, -0.85) * Math.exp(2.2 * n - 0.5) * (cavityWall * 0.985 + 0.015);
  // source: jets-nuclei/yso.py cloud, compact flared disc (hd = 9 * (rh/100)^1.25, r_out ~ 260 au) casting a realistic dark waist.
  const discOut = Math.min(Math.max(cavity.discScaleUnit * 2.1, 180), 300);
  let disc = 0;
  if (rh < discOut * 1.55 && Math.abs(along) < discOut * 0.65) {
    const hDisc = 9.0 * Math.pow(Math.max(rh, 1) / 100, 1.25);
    disc = (cavity.discOpticalDepthV / 60) * Math.pow(60 / Math.max(rh, 12), 1.4) * Math.exp(-0.5 * (along / hDisc) ** 2) / (1 + Math.exp((rh - discOut * (1 + 0.28 * n)) / (0.10 * discOut)));
  }
  return env + disc;
}

// source: jets-nuclei/yso.py cloud, protostellar birth core with parabolic outflow cavity and flared dust disc along cavity.axis (tau_V per au).
export function outflowCavityDustTauPerAu(xAu: number, yAu: number, zAu: number, cavity: OutflowCavityRecord): number {
  const ax = unit(cavity.axis);
  return outflowCavityDustTauFast(xAu, yAu, zAu, ax[0], ax[1], ax[2], cavity);
}

export type CavityOpticalTable = SphericalOpticalTable;

export function buildCavityOpticalDepthTable(
  cavity: OutflowCavityRecord,
  rMaxAu: number,
  grid: readonly [nPhi: number, nTheta: number, nR: number] = [32, 44, 32],
): CavityOpticalTable {
  return buildSphericalOpticalTable(
    12,
    rMaxAu,
    cavity.axis,
    (x, y, z) => outflowCavityDustTauPerAu(x, y, z, cavity),
    grid,
  );
}

export function lookupCavityOpticalDepth(table: CavityOpticalTable, xAu: number, yAu: number, zAu: number): number {
  return lookupSphericalOpticalTable(table, xAu, yAu, zAu);
}

export function youngStarFlow({ seed, axis, lengthAu, lineLuminositySuns, starLuminosityW, starTemperatureK, envelopeActive }: Pick<YoungStarJetInput, 'seed' | 'lengthAu' | 'lineLuminositySuns' | 'starLuminosityW' | 'starTemperatureK' | 'envelopeActive'> & { readonly axis: Vec3 }): StoredFlowPlacement {
  return {
    piece: 'young-star', spectrum: 'shock', seed, centreUnit: [0, 0, 0], axis, lengthUnit: 2 * Math.max(600, lengthAu), lineLuminosityW: Math.max(lineLuminositySuns, 1e-6) * solarLuminosityW,
    dustScale: envelopeActive ? 1 : 0.4, starLuminosityW, starTemperatureK,
  };
}

// source: tools/studies/birth/pack-root.py, the half-length of the solved jet and the share of its light that comes from within 300 au of the star
const ROOT = { halfAu: 600, within300Au: .822 } as const;
// source: ESTIMATE, a quarter of the light in the lines of a flow comes from within 300 au of its star. Were it less, the flow of the record `young` would tell of more gas falling in than that star has light for
export const WITHIN_300_AU = .25;
export function rooted<F extends Pick<StoredFlowPlacement, 'lineLuminosityW'> & { readonly unitM: number }>(flow: F, halfAu: number = ROOT.halfAu): F & { readonly root: Pick<StoredFlowPlacement, 'piece' | 'lengthUnit' | 'lineLuminosityW'> } {
  const share = WITHIN_300_AU / ROOT.within300Au;
  return { ...flow, lineLuminosityW: (1 - share) * flow.lineLuminosityW, root: { piece: 'young-star-root', lengthUnit: 2 * halfAu * astronomicalUnitM / flow.unitM, lineLuminosityW: share * flow.lineLuminosityW } };
}

export const envelopeTauV = (isActive: boolean) => isActive ? 3.8 : 0.9;

export function buildYoungStarJet(input: YoungStarJetInput): JetSystemRecord {
  const axis = unit(input.axis ?? [0, 0, 1]);
  const basisU = across(axis);
  const basisV = cross(axis, basisU);
  const lengthAu = Math.max(600, input.lengthAu);
  const totalTimeYr = input.ageMyr * 1e6 + seconds(input.moment) / YEAR_S;
  const wiggleRad = 0.032 + 0.035 * draw(input.seed, 'yso.wiggle');
  const lineWatts = Math.max(input.lineLuminositySuns, 1e-6) * solarLuminosityW;

  const tubes = [];
  const points: JetPointPacket[] = [];
  const crossingYears = lengthAu / Math.max(input.launchSpeedKmS / KM_S_PER_AU_YR, 10);
  const pulses = mergePulses(totalTimeYr, input.seed, {
    meanSpeedKmS: input.launchSpeedKmS,
    speedSpread: 0.20,
    cadenceYears: Math.max(4, crossingYears / 56),
    count: 64,
  });

  for (const lobeSign of [1, -1] as const) {
    const lobeSeed = childOf(input.seed, 'part', lobeSign > 0 ? 11 : 23);
    const lobeLen = lengthAu * (lobeSign > 0 ? 1.02 : 0.99);
    const nodeCount = 72;
    const pts: Vec3[] = [];
    const radii: number[] = [];
    const phaseOff = draw(lobeSeed, 'yso.phase') * 2 * Math.PI;
    for (let i = 0; i < nodeCount; i++) {
      const z = 12 + (lobeLen - 12) * (i / (nodeCount - 1));
      const ph = (z / (lobeLen / 2.3)) + phaseOff;
      const dx = z * wiggleRad * Math.sin(ph + 0.4) * 0.8;
      const dy = z * wiggleRad * Math.cos(ph) * 0.5;
      pts.push([
        lobeSign * z * axis[0] + dx * basisU[0] + dy * basisV[0],
        lobeSign * z * axis[1] + dx * basisU[1] + dy * basisV[1],
        lobeSign * z * axis[2] + dx * basisU[2] + dy * basisV[2],
      ]);
      radii.push(24 + z * Math.min(Math.tan(Math.max(input.halfAngleRad, 0.015)), 0.025));
    }
    const shocks: FlowShock[] = [];
    const scaleLobe = lobeSign > 0 ? 1 : 0.82;
    const pulseStride = Math.max(1, Math.ceil(pulses.length / 18));
    for (let i = 0; i < pulses.length; i += pulseStride) {
      const p = pulses[i]!;
      const pos = p.positionAu * (lobeSign > 0 ? 1 : 0.88);
      if (pos < 120 || pos > 0.89 * lobeLen) continue;
      const localR = 28 + 0.024 * pos;
      const width = localR * (1.35 + 0.45 * Math.min(p.massShare, 2.2));
      const strength = scaleLobe * (1.3 + 1.0 * Math.min(p.massShare, 2.5)) * Math.exp(-pos / (0.95 * lobeLen));
      shocks.push({
        arcLength: pos,
        strength,
        coneSlope: width * (1.2 + 0.45 * draw(lobeSeed, 'yso.wing', i)),
        decayUp: 0.09,
        decayDown: 0.48,
        innerRadiusShare: width,
        wobble: 0.28,
        coolingSkinShare: 0.08,
        coolingLayerShare: 0.45,
        lateralOffset: [
          bellDraw(lobeSeed, 'yso.ox', i) * 0.25 * localR,
          bellDraw(lobeSeed, 'yso.oy', i) * 0.25 * localR,
        ],
      });
    }
    const headWidth = 0.072 * lobeLen;
    shocks.push(
      {
        arcLength: 0.985 * lobeLen,
        strength: 2.3 * scaleLobe,
        coneSlope: headWidth * 1.35,
        decayUp: 0.045,
        decayDown: 0.18,
        innerRadiusShare: headWidth,
        wobble: 0.25,
        coolingSkinShare: 0.045,
        coolingLayerShare: 0.18,
        lateralOffset: [0, 0],
      },
      {
        arcLength: 0.91 * lobeLen,
        strength: 1.9 * scaleLobe,
        coneSlope: headWidth * 0.78,
        decayUp: 0.05,
        decayDown: 0.22,
        innerRadiusShare: 0.56 * headWidth,
        wobble: 0.28,
        coolingSkinShare: 0.05,
        coolingLayerShare: 0.22,
        lateralOffset: [0.22 * headWidth, -0.10 * headWidth],
      },
      {
        arcLength: 0.82 * lobeLen,
        strength: 1.35 * scaleLobe,
        coneSlope: headWidth * 0.58,
        decayUp: 0.06,
        decayDown: 0.28,
        innerRadiusShare: 0.42 * headWidth,
        wobble: 0.28,
        coolingSkinShare: 0.06,
        coolingLayerShare: 0.28,
        lateralOffset: [-0.24 * headWidth, 0.10 * headWidth],
      },
    );
    tubes.push(buildFlowTube({
      label: lobeSign > 0 ? 'young-star-lobe-north' : 'young-star-lobe-south',
      radiation: 'shock-lines',
      seed: lobeSeed,
      points: pts,
      radius: radii,
      amplitude: 1,
      shocks,
      stepFraction: 0.18,
    }));

    const keptShocks = shocks.slice(-16);
    const weightSum = keptShocks.reduce((s, sh) => s + sh.strength, 0) || 1;
    const lobeWatts = 0.5 * lineWatts;
    const haShare = input.molecularDominated ? 0.25 : 0.56;
    const s2Share = input.molecularDominated ? 0.55 : 0.30;
    const o3Share = input.molecularDominated ? 0.20 : 0.14;
    for (const sh of keptShocks) {
      const frac = sh.arcLength / lobeLen;
      const idx = Math.min(pts.length - 1, Math.max(0, Math.round(frac * (pts.length - 1))));
      points.push({
        positionUnit: pts[idx]!,
        radiation: 'shock-lines',
        shares: [haShare, s2Share, o3Share],
        totalWatts: lobeWatts * (sh.strength / weightSum),
        magneticMicroG: 0,
        breakGHz: 0,
        spectralIndex: 0,
      });
    }
  }

  const cavity: OutflowCavityRecord = {
    kind: 'protostellar-bowl',
    seed: childOf(input.seed, 'part', 77),
    axis,
    lengthUnit: lengthAu,
    widthUnit: Math.max(1200, lengthAu * Math.tan(Math.min(input.cavityHalfAngleRad, 1.1)) * 0.35),
    discScaleUnit: Math.max(40, input.discScaleAu),
    discOpticalDepthV: input.envelopeActive ? 72 : 24,
    envelopeOpticalDepthV: envelopeTauV(input.envelopeActive),
    coreRadiusUnit: Math.max(2200, lengthAu * 0.24),
    starLuminosityW: input.starLuminosityW,
    starTemperatureK: input.starTemperatureK,
    shockDensityJump: 1,
    ambientHydrogenCm3: input.envelopeActive ? 1e4 : 1e3,
    ambientTemperatureK: 30,
  };

  return {
    address: input.address,
    seed: input.seed,
    moment: input.moment,
    domain: 'young-star',
    unitName: 'au',
    unitMetres: astronomicalUnitM,
    axis,
    reachUnit: lengthAu * 1.15,
    totalPowerW: lineWatts,
    tubes,
    storedFlow: youngStarFlow({ ...input, axis }),
    cavity,
    points,
    causes: {
      sourceKind: input.molecularDominated ? 'protostellar-class-0-jet' : 'protostellar-herbig-haro-jet',
      powerW: lineWatts / 0.04,
      luminosityW: lineWatts,
      speedKmS: input.launchSpeedKmS,
      ageMyr: input.ageMyr,
      redshiftZ: input.redshiftZ ?? 0,
      magneticMicroG: 0,
      breakHeadGHz: 0,
      breakCoreGHz: 0,
      ramPressurePa: 0,
      bendRadiusKpc: Infinity,
      ambientVelocityKmS: [0, 0, 0],
      fanaroffRileyIndex: 0,
      restarted: false,
      notes: [
        'Ballistic launch pulses overtake and merge with momentum conserved.',
        'Thin leading H-alpha and [O III] shock skins precede wider [S II], [O I] and [Fe II] cooling zones.',
        'Flared circumstellar disc and outflow cavity wall scatter starlight and absorb visible light while infrared pierces the equatorial waist.',
      ],
    },
  };
}
