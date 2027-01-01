import * as det from '../../../../../core/math/det';
import { bellDraw, draw } from '../../../../../core/random/chain';
import { SCENE_RD } from '../../../../../core/physics/dynamics/units';
import { risingRamp, smoothstep01 } from '../../../../../core/math/smooth';
import { unevenOfBulge } from '../../../../../universe/census/galaxy';
import type { GalaxyCausesRecord, GalaxyShapeRecord, NeighbourCause } from '../types';

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

export function tidalIndexFromNeighbours(
  discScaleKpc: number,
  neighbours: readonly NeighbourCause[],
): number {
  let sum = 0;
  for (const n of neighbours) {
    if (n.distanceKpc <= 0 || n.massRatio <= 0) continue;
    // source: Dahari 1984 AJ 89 966 dimensionless tidal parameter ~ (M_comp / M_host) * (R_disc / D)^3
    const ratio = (2.5 * discScaleKpc) / Math.max(n.distanceKpc, 0.5 * discScaleKpc);
    sum += n.massRatio * ratio * ratio * ratio;
  }
  return Math.min(2, sum);
}

export function meetingDisturbance(causes: GalaxyCausesRecord): number {
  const scaleFactor = 1 / (1 + Math.max(0, causes.redshiftZ));
  const shaken = (timeOffsetGyr: number, massRatio: number, spanGyr: number) => {
    if (massRatio <= 0.03) return 0;
    const scaled = (Math.abs(timeOffsetGyr) / Math.max(0.15, det.pow(scaleFactor, 0.9))) / spanGyr;
    return Math.min(1, 2.2 * det.pow(massRatio, 0.6)) * det.exp(-(scaled * scaled));
  };
  const last = causes.lastMeeting
    ? shaken(causes.lastMeeting.timeOffsetGyr, causes.lastMeeting.massRatio, 0.65)
    : 0;
  const next = causes.nextMeeting
    ? shaken(causes.nextMeeting.timeOffsetGyr, causes.nextMeeting.massRatio, 0.45)
    : 0;
  return Math.max(last, next);
}

// source: Hubble (1926) sequence, a disc without arms is a lenticular once its star formation has ended
export function discKind(ended: boolean, { armCount, flocculence, barStrength }: Pick<GalaxyShapeRecord, 'armCount' | 'flocculence' | 'barStrength'>): GalaxyShapeRecord['kind'] {
  if (armCount === 0) return ended ? 'lenticular' : 'irregular';
  if (flocculence > 0.68 && barStrength === 0) return 'flocculent';
  return barStrength > 0.2 ? 'barred-spiral' : 'spiral';
}

export function shapeFromCauses(
  causes: GalaxyCausesRecord,
  seed: number,
  options: { readonly unevenOverride?: number } = {},
): GalaxyShapeRecord {
  const stellarMass = Math.max(1e6, causes.stellarMassMsun);
  const logStars = det.log10(stellarMass);
  const haloMass = Math.max(stellarMass * 2, causes.haloMassMsun);
  const gasMass = Math.max(0, causes.hiMassMsun + causes.h2MassMsun);
  const gasFraction = gasMass / (gasMass + stellarMass);
  const h2ShareOfBaryons = causes.h2MassMsun / Math.max(1, stellarMass + causes.h2MassMsun);
  const bulgeShare = clamp(causes.bulgeShare, 0.01, 0.99);
  const settled = clamp(causes.settled, 0.05, 0.99);
  const spinLambda = clamp(causes.spinLambda, 0.005, 0.2);

  // source: Kravtsov 2013 ApJL 764 L31 & Mo, Mao & White 1998 MNRAS 295 319 — R_d ~ (lambda / 0.035) * 0.015 * R_200
  const r200Kpc = 206 * det.cbrt(haloMass / 1e12) / (1 + 0.65 * Math.max(0, causes.redshiftZ));
  const discScaleKpc = clamp(
    0.0135 * r200Kpc * det.pow((spinLambda / 0.035), 0.85) * (1 - 0.18 * risingRamp(9.4, 8.0, logStars)),
    0.25,
    18,
  );
  const tidalIndex = tidalIndexFromNeighbours(discScaleKpc, causes.neighbours);
  const disturbed = Math.max(meetingDisturbance(causes), Math.min(0.85, 1.8 * tidalIndex));

  // source: Yu et al. 2026 edge-on disc thickness h_z / R_d vs V/sigma order and minor-merger heating
  const heightOverScale = clamp(
    (0.11 + 0.26 * (1 - settled) + 0.08 * risingRamp(10, 8.4, logStars) + 0.12 * disturbed) *
      det.pow10((0.06 * clamp(bellDraw(seed, 'shape.thick'), -2.5, 2.5))),
    0.08,
    0.58,
  );
  const discHeightKpc = discScaleKpc * heightOverScale;

  const bulgeRadiusKpc = clamp(
    discScaleKpc * (0.18 + 1.45 * det.pow(bulgeShare, 1.35)) * det.pow10((0.05 * clamp(bellDraw(seed, 'shape.bulge-r'), -2, 2))),
    0.08,
    0.06 * r200Kpc,
  );
  const isSpheroid = bulgeShare >= 0.7;
  const bulgeAxisRatio = isSpheroid
    ? clamp(0.72 + 0.08 * smoothstep01(11, 11.6, logStars) + 0.1 * clamp(bellDraw(seed, 'shape.axis'), -2, 2), 0.38, 0.96)
    : clamp(0.6 + 0.32 * draw(seed, 'shape.bulge-flat'), 0.45, 0.95);
  const sersicN = isSpheroid
    ? clamp(3.6 + 1.2 * (logStars - 10.8), 1.5, 6)
    : clamp(1.05 + 2.6 * bulgeShare, 1, 4);

  const winding: 1 | -1 = draw(seed, 'shape.winding') < 0.5 ? -1 : 1;

  const mainSeqSfr = det.pow10(((4.722 - 0.034 * causes.cosmicTimeGyr) * clamp(logStars, 8.5, 11.5) -
      0.1925 * det.whole(clamp(logStars, 8.5, 11.5), 2) -
      26.134 +
      0.2 * causes.cosmicTimeGyr +
      (logStars < 8.5 ? logStars - 8.5 : 0)));
  const msOffsetDex = det.log10(Math.max(1e-6, causes.sfrMsunPerYr)) - det.log10(Math.max(1e-6, mainSeqSfr));
  const quenched = risingRamp(-0.7, -1.4, msOffsetDex);
  const clumpy = (1 - quenched) * (1 - 0.5 * settled) * Math.min(1, 1.5 * h2ShareOfBaryons);

  // source: Erwin 2018 MNRAS 474 5372 & Lokas et al. 2016 — bar fraction peaks in massive settled discs and moderate prograde tides, destroyed by violent mergers
  const tidalBarTrigger = tidalIndex > 0.002 && tidalIndex < 0.12 ? 0.18 * smoothstep01(0.002, 0.03, tidalIndex) : 0;
  const barChance = clamp(
    (0.62 * settled * det.pow(smoothstep01(8.6, 10.5, logStars), 0.7) * (1 - 0.55 * h2ShareOfBaryons) * (1 - 0.6 * bulgeShare) + tidalBarTrigger) *
      (1 - 0.8 * smoothstep01(0.35, 0.85, disturbed)),
    0,
    0.92,
  );
  const uBar = draw(seed, 'shape.bar');
  const barStrength = !isSpheroid && uBar < barChance
    ? clamp((0.35 + 0.6 * (1 - uBar / Math.max(1e-6, barChance))) * (0.3 + 0.7 * smoothstep01(8.8, 10.0, logStars)) * (1 - 0.7 * clumpy), 0, 0.98)
    : 0;
  const barLengthKpc = barStrength > 0
    ? discScaleKpc * (0.9 + 0.7 * draw(seed, 'shape.bar-len') + 0.25 * barStrength)
    : 0;
  const barAngleDeg = 180 * draw(seed, 'shape.bar-angle');

  // source: Toomre & Toomre 1972 ApJ 178 623; Elmegreen & Elmegreen 1987 — companion tides and minor passages excite m=2 grand-design arms
  const grandTide = smoothstep01(0.008, 0.06, tidalIndex + 0.12 * disturbed);
  const canArm = !isSpheroid && quenched < 0.65 && settled > 0.35 && logStars > 8.7 && gasFraction > 0.012;
  const armChance = smoothstep01(8.7, 10.0, logStars) * smoothstep01(0.32, 0.72, settled) * Math.max(0.18, 1 - 1.15 * clumpy);
  const armed = canArm && (grandTide > 0.35 || draw(seed, 'shape.armed') < armChance);
  const uArms = draw(seed, 'shape.arm-count');
  const twoArmShare = clamp(0.58 + 0.34 * grandTide + 0.12 * barStrength, 0.5, 0.96);
  const armCount = !armed ? 0 : uArms < twoArmShare ? 2 : uArms < 0.82 ? 3 : uArms < 0.93 ? 4 : uArms < 0.97 ? 1 : 5;
  const armStrength = armed
    ? clamp(0.42 + 0.38 * draw(seed, 'shape.arm-amp') + 0.24 * grandTide - 0.18 * quenched, 0.15, 0.98)
    : 0;
  // source: Kennicutt 1981 AJ 86 1847 & Yu & Ho 2019 ApJ 871 194 — spiral pitch rises with gas richness and lower bulge shear
  const pitchDeg = clamp(8 + 11 * gasFraction + 8 * draw(seed, 'shape.pitch') + 3.5 * (1 - bulgeShare) + 2.5 * grandTide, 6, 34);
  const flocculence = clamp((0.12 + 0.58 * gasFraction + 0.28 * draw(seed, 'shape.flocc')) * (1 - 0.55 * grandTide), 0.06, 0.94);

  // source: Rix & Zaritsky 1995 ApJ 447 82; Zaritsky et al. 2013 ApJ 772 135 — m=1 lopsidedness from asymmetric infall and tidal encounters
  const baseLopsided = 0.055 * det.exp(0.65 * clamp(bellDraw(seed, 'shape.m1'), -2.2, 2.2));
  const lopsidedM1 = isSpheroid
    ? 0
    : clamp(baseLopsided + 0.26 * (1 - settled) * draw(seed, 'shape.m1-unsettled') + 0.36 * disturbed + 0.45 * Math.min(0.4, tidalIndex), 0, 0.6);
  const lopsidedPhaseRad = causes.neighbours.length > 0
    ? det.atan2(causes.neighbours[0]!.direction[1], causes.neighbours[0]!.direction[0])
    : 2 * Math.PI * draw(seed, 'shape.m1-phase');

  // source: Kruk et al. 2017 MNRAS 469 3363 — off-centre bars in lower-mass lopsided late-type discs
  const lightLateDisc = 1 - smoothstep01(9.6, 10.5, logStars);
  const barOffsetKpc = barStrength > 0
    ? clamp((0.22 * det.exp(0.45 * clamp(bellDraw(seed, 'shape.bar-off'), -2, 2)) * lightLateDisc + 0.35 * lopsidedM1) * discScaleKpc * 0.4, 0, 1.5)
    : 0;

  // source: Garcia-Ruiz, Sancisi & Kuijken 2002 A&A 394 769 — >50% of HI discs warp, amplified by companion torques
  const warpChance = clamp(0.52 + 0.42 * smoothstep01(0.003, 0.05, tidalIndex + 0.08 * disturbed), 0.5, 0.98);
  const hasWarp = !isSpheroid && draw(seed, 'shape.warped') < warpChance;
  const warpAngleDeg = hasWarp
    ? clamp(1.2 + 4.8 * draw(seed, 'shape.warp-deg') + 9.5 * smoothstep01(0.005, 0.12, tidalIndex) + 5.0 * disturbed, 0, 22)
    : 0;
  const warpStrength = warpAngleDeg > 0 ? det.tan((warpAngleDeg * Math.PI) / 180) / (2 * SCENE_RD) : 0;
  const warpLineOfNodesDeg = causes.neighbours.length > 0
    ? ((det.atan2(causes.neighbours[0]!.direction[1], causes.neighbours[0]!.direction[0]) * 180) / Math.PI + 90 + 360) % 360
    : 360 * draw(seed, 'shape.warp-node');
  const warpOnsetKpc = discScaleKpc * (3.1 - 0.5 * smoothstep01(0.01, 0.1, tidalIndex));

  // source: Buta & Combes 1996 Fund. Cosmic Phys. 17 95 — bar ILR nuclear, corotation inner, and OLR outer resonance rings
  const innerRingStrength = settled > 0.58 && draw(seed, 'shape.ring-in') < 0.1 + 0.36 * (barStrength > 0 ? 1 : 0) * smoothstep01(9.6, 10.6, logStars)
    ? 0.4 + 0.5 * draw(seed, 'shape.ring-in-amp')
    : 0;
  const innerRingRadiusKpc = barStrength > 0 ? 1.1 * barLengthKpc : discScaleKpc * (1.3 + 0.8 * draw(seed, 'shape.ring-r'));
  const outerRingStrength = settled > 0.6 && logStars > 9.7 && draw(seed, 'shape.ring-out') < 0.05 + 0.12 * (barStrength > 0 ? 1 : 0)
    ? 0.38 + 0.5 * draw(seed, 'shape.ring-out-amp')
    : 0;
  const nuclearRingStrength = barStrength > 0.35 && gasFraction > 0.04 && logStars > 9.8
    ? clamp(0.65 * barStrength * smoothstep01(0.03, 0.14, gasFraction), 0, 0.85)
    : 0;

  // source: Appleton & Struck-Marcell 1996 Fund. Cosmic Phys. 16 111 — head-on compact plunge excites expanding collisional ring
  const last = causes.lastMeeting;
  const collisionalRingStrength =
    !isSpheroid &&
    last !== undefined &&
    Math.abs(last.timeOffsetGyr) < 0.35 &&
    last.massRatio >= 0.08 &&
    last.massRatio <= 0.48 &&
    last.radiality >= 0.72
      ? clamp((1 - Math.abs(last.timeOffsetGyr) / 0.35) * smoothstep01(0.7, 0.92, last.radiality), 0, 1)
      : 0;

  const polarRingStrength =
    last !== undefined &&
    Math.abs(last.timeOffsetGyr) < 1.5 &&
    last.massRatio >= 0.03 &&
    last.massRatio <= 0.28 &&
    last.gasShare >= 0.25 &&
    Math.abs(last.tiltDeg - 90) <= 24
      ? clamp(0.85 * (1 - Math.abs(last.tiltDeg - 90) / 24), 0, 0.9)
      : 0;

  const unevenStrength = options.unevenOverride !== undefined
    ? clamp(options.unevenOverride, 0, 3)
    : unevenOfBulge(bulgeShare);

  const kind: GalaxyShapeRecord['kind'] =
    disturbed > 0.58 ? 'merger'
    : collisionalRingStrength > 0.35 || polarRingStrength > 0.35 ? 'ring'
    : isSpheroid ? 'elliptical'
    : discKind(quenched > 0.55, { armCount, flocculence, barStrength });

  return {
    kind,
    discScaleKpc,
    discHeightKpc,
    bulgeRadiusKpc,
    bulgeAxisRatio,
    sersicN,
    winding,
    armCount,
    armStrength,
    pitchDeg,
    flocculence,
    barStrength,
    barLengthKpc,
    barAngleDeg,
    barOffsetKpc,
    warpAngleDeg,
    warpStrength,
    warpLineOfNodesDeg,
    warpOnsetKpc,
    innerRingStrength,
    innerRingRadiusKpc,
    outerRingStrength,
    nuclearRingStrength,
    collisionalRingStrength,
    polarRingStrength,
    lopsidedM1,
    lopsidedPhaseRad,
    unevenStrength,
    tidalIndex,
  };
}
