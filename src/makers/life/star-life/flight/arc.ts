import { atOnce } from '../../../cosmos/galaxy/slices';
import { PHYSICS, cellShadowM2, driveLobePerSr, FIRST_PASS_CELL } from '../constants';
import { PcgGenerator, clampRange, linearInterp, smoothStep } from '../random';
import { KEPT, PLACES, POINTS, WAY, type Strand } from '../growth/strand';
import type { ArcMagneticField, Vec3 } from '../growth/surface-noise';
import { makeClothsSteps, type Cloths } from '../growth/veil';
import { Lines, addScaled3, cross3, dot3, length3, makeList, unit3 } from './field-lines';

export interface ArcAsk {
  readonly field: ArcMagneticField;
  readonly radiusM: number;
  readonly seed: number;
  readonly strands: number;
  readonly planet: number;
  readonly au: number;
  readonly planetM: number;
  readonly yearDays: number;
  readonly out: number;
  readonly back: number;
  readonly flight: number;
  readonly powerOut: number;
  readonly powerBack: number;
  readonly wide?: number;
}

// source: cloud/star-life arc.py, three traveling density wave periods in days.
export const SHADOW = cellShadowM2(FIRST_PASS_CELL);
export const LUMPS = [[1.9, 0.55], [0.47, 0.45], [0.16, 0.30]] as const;
export const LUMP_MEAN = -0.3;

export interface ArcMade {
  readonly points: Float32Array<ArrayBuffer>;
  readonly strands: Float32Array<ArrayBuffer>;
  readonly at: Vec3;
  readonly shine: Float32Array<ArrayBuffer>;
  readonly paths: Cloths['paths'];
  readonly cloths: Cloths['rows'];
  readonly middle: Cloths['middle'];
}

export const hourAt = (wayFraction: number): number =>
  wayFraction < 0.5 ? 0.5 * Math.sqrt(2 * wayFraction) : 1 - 0.5 * Math.sqrt(2 - 2 * wayFraction);

const HARMONICS = makeList(9, mode => ({
  cos: WAY.map(x => Math.cos(Math.PI * (mode + 1) * x)),
  sin: WAY.map(x => Math.sin(Math.PI * (mode + 1) * x)),
}));

function* randomWavesSteps(gen: PcgGenerator, count: number, modes: number, falloff = 0.8): Generator<void, Float64Array[]> {
  const curves = makeList(count, () => new Float64Array(PLACES));
  let varianceSum = 0;
  for (let mode = 1; mode <= modes; mode++) {
    yield;
    const amp = mode ** -falloff;
    varianceSum += amp * amp;
    const cosWeights = makeList(count, () => gen.gauss());
    const sinWeights = makeList(count, () => gen.gauss());
    const basis = HARMONICS[mode - 1]!;
    curves.forEach((curve, idx) => {
      for (let step = 0; step < PLACES; step++) {
        curve[step]! += amp * (cosWeights[idx]! * basis.cos[step]! + sinWeights[idx]! * basis.sin[step]!);
      }
    });
  }
  const norm = Math.sqrt(varianceSum);
  for (const curve of curves) {
    for (let step = 0; step < PLACES; step++) curve[step]! /= norm;
  }
  return curves;
}

const strandTangents = (points: readonly Vec3[]): Vec3[] =>
  points.map((_, idx) => {
    const prev = points[Math.max(idx - 1, 0)]!;
    const next = points[Math.min(idx + 1, points.length - 1)]!;
    return unit3(addScaled3(next, -1, prev));
  });

export const strands = (ask: ArcAsk, outbound: boolean): Strand[] => atOnce(strandsSteps(ask, outbound));

export function* strandsSteps(ask: ArcAsk, outbound: boolean): Generator<void, Strand[]> {
  const strandCount = outbound ? ask.strands : Math.floor(ask.strands / 2);
  const gen = new PcgGenerator([ask.seed, outbound ? 1 : 0]);
  const tracer = new Lines(ask.field);
  const starRadiusM = ask.radiusM;
  const distRadii = ask.au * PHYSICS.astronomicalUnitM / starRadiusM;
  const planetRadii = ask.planetM / starRadiusM;
  const orbitOmega = 2 * Math.PI / (ask.yearDays * PHYSICS.dayS);
  const flightS = ask.flight;
  const midHalfWidth = ask.wide ?? 2.3;
  const cellRatePerS = outbound ? ask.out : ask.back;
  const drawNormal = (mean: number, std: number): number => mean + std * gen.gauss();

  const tuftCount = Math.max(Math.floor(strandCount / 34), 3);
  const tuftOwner = makeList(strandCount, () => gen.integer(tuftCount));
  const tuftSpread = makeList(tuftCount, () => Math.exp(drawNormal(0, 0.5)));
  let roots: Vec3[] = [];
  if (outbound) {
    while (roots.length < tuftCount) {
      const trials = makeList(300, (): Vec3 => unit3([gen.gauss() * 0.34, gen.gauss() * 0.34, gen.gauss() * 0.05 + 1]));
      for (const dir of trials) {
        yield;
        const traced = tracer.line(addScaled3([0, 0, 0], 1.0005, dir), 40);
        if (traced.open && length3(traced.at[39]!) > 2) roots.push(dir);
      }
    }
  } else {
    const latitudes = makeList(tuftCount, () => drawNormal(0, 0.40));
    const longitudes = makeList(tuftCount, () => ask.planet + drawNormal(0.1, 0.55));
    roots = latitudes.map((lat, idx): Vec3 => [
      Math.cos(lat) * Math.cos(longitudes[idx]!),
      Math.cos(lat) * Math.sin(longitudes[idx]!),
      Math.sin(lat),
    ]);
  }
  roots = roots.slice(0, tuftCount);

  const footDirs = tuftOwner.map((owner): Vec3 => {
    const jitter: Vec3 = [drawNormal(0, 0.034), drawNormal(0, 0.034), drawNormal(0, 0.034)];
    return unit3(addScaled3(roots[owner]!, tuftSpread[owner]!, jitter));
  });
  const footLines: Vec3[][] = [];
  for (const foot of footDirs) {
    yield;
    const traced = tracer.line(addScaled3([0, 0, 0], 1.0005, foot), 40);
    footLines.push(traced.open && length3(traced.at[0]!) < 1.05 && length3(traced.at[39]!) > 2
      ? traced.at
      : makeList(40, step => addScaled3([0, 0, 0], 1 + 1.4 * step / 39, foot)));
  }

  const sign = outbound ? 1 : -1;
  const poleAxis: Vec3 = [0, 0, 1];
  const planetPos: Vec3 = [distRadii * Math.cos(ask.planet), distRadii * Math.sin(ask.planet), 0];
  const radialToPlanet = unit3(planetPos);
  const tangentOrbit = cross3(poleAxis, radialToPlanet);

  const guideCurves: { readonly W: Vec3[]; readonly long: number }[] = [];
  for (const startChain of footLines) {
    yield;
    const offOrbit = gen.gauss() * planetRadii * 0.42;
    const offPole = gen.gauss() * planetRadii * 0.42;
    const endPos = addScaled3(addScaled3(planetPos, offOrbit, tangentOrbit), offPole, poleAxis);
    const leavePos = startChain[39]!;
    const leaveTangent = unit3(addScaled3(startChain[39]!, -1, startChain[38]!)).map(
      c => c * distRadii * (outbound ? 0.32 : 0.22),
    ) as Vec3;
    const arriveTangent = addScaled3(
      addScaled3(addScaled3([0, 0, 0], distRadii * 0.85, radialToPlanet), -sign * distRadii * 0.16, tangentOrbit),
      -distRadii * (outbound ? 0.10 : 0.02),
      poleAxis,
    );
    const poly: Vec3[] = [...startChain];
    for (let step = 1; step < 260; step++) {
      const t = step / 259;
      const t2 = t * t;
      const t3 = t2 * t;
      poly.push(
        addScaled3(
          addScaled3(
            addScaled3(addScaled3([0, 0, 0], 2 * t3 - 3 * t2 + 1, leavePos), t3 - 2 * t2 + t, leaveTangent),
            3 * t2 - 2 * t3,
            endPos,
          ),
          t3 - t2,
          arriveTangent,
        ),
      );
    }
    const cumLen = new Float64Array(poly.length);
    for (let i = 1; i < poly.length; i++) cumLen[i] = cumLen[i - 1]! + length3(addScaled3(poly[i]!, -1, poly[i - 1]!));
    const totalLen = cumLen[poly.length - 1]!;
    const coords = [0, 1, 2].map(axis => Float64Array.from(poly, pt => pt[axis]!));
    guideCurves.push({
      long: totalLen,
      W: Array.from(WAY, (frac): Vec3 => [
        linearInterp(frac * totalLen, cumLen, coords[0]!),
        linearInterp(frac * totalLen, cumLen, coords[1]!),
        linearInterp(frac * totalLen, cumLen, coords[2]!),
      ]),
    });
  }

  const envelope = WAY.map(frac => midHalfWidth * (4 * frac * (1 - frac)) ** 0.85);
  const subGens = makeList(4, idx => new PcgGenerator([gen.integer(1 << 30), idx]));
  const braidWaves = [yield* randomWavesSteps(subGens[0]!, tuftCount, 5), yield* randomWavesSteps(subGens[1]!, tuftCount, 5)];
  const soloWaves = [yield* randomWavesSteps(subGens[2]!, strandCount, 9), yield* randomWavesSteps(subGens[3]!, strandCount, 9)];
  const lumpPhase1 = makeList(tuftCount, () => 6.28 * gen.random());
  const lumpPhase2 = makeList(tuftCount, () => 6.28 * gen.random());
  const lumpPhase2Jitter = makeList(strandCount, () => drawNormal(0, 0.5));
  const lumpPhase3 = makeList(strandCount, () => 6.28 * gen.random());
  const thickness = makeList(strandCount, () => Math.exp(drawNormal(0, 0.55)));
  const rawShares = makeList(strandCount, () => Math.exp(drawNormal(0, 1.1)));
  const shareSum = rawShares.reduce((acc, val) => acc + val, 0);
  const turnPoint = makeList(strandCount, () => 0.5 + drawNormal(0, 0.022));

  const out: Strand[] = [];
  for (let idx = 0; idx < guideCurves.length; idx++) {
    yield;
    const { W: baseCurve, long } = guideCurves[idx]!;
    const baseTan = strandTangents(baseCurve);
    const displaced = baseCurve.map((pt, step): Vec3 => {
      const sideA = unit3(cross3(baseTan[step]!, poleAxis));
      const sideB = cross3(baseTan[step]!, sideA);
      const lateralOffset = (axis: 0 | 1): number =>
        envelope[step]! *
        (0.62 * braidWaves[axis]![tuftOwner[idx]!]![step]! + 0.26 * soloWaves[axis]![idx]![step]!) *
        (axis ? 0.7 : 1);
      const flightHour = hourAt(WAY[step]!);
      const bowed = addScaled3(
        addScaled3(addScaled3(pt, lateralOffset(0), sideA), lateralOffset(1), sideB),
        sign * orbitOmega * flightS * distRadii * flightHour * (1 - flightHour) ** 2,
        tangentOrbit,
      );
      const radius = length3(bowed);
      return addScaled3([0, 0, 0], Math.max(radius, 1.0005) / radius, bowed);
    });
    const tangents = strandTangents(displaced);
    const lengthM = long * starRadiusM;
    const wide = new Float64Array(PLACES);
    const dens = new Float64Array(PLACES);
    const push = new Float64Array(PLACES);
    for (let step = 0; step < PLACES; step++) {
      const frac = WAY[step]!;
      const altitude = length3(displaced[step]!) - 1;
      const halfWay = frac < 0.5 ? frac : 1 - frac;
      const speedMps = Math.sqrt((2 * lengthM / flightS * Math.sqrt(2 * halfWay)) ** 2 + 1.2e4 ** 2);
      wide[step] = ((0.0016 + 0.0042 * clampRange(altitude, 0, 4)) * (1 - 0.93 * frac ** 40) + 0.024 * envelope[step]!) * thickness[idx]!;
      dens[step] = cellRatePerS * rawShares[idx]! / shareSum / (Math.PI * (wide[step]! * starRadiusM) ** 2 * speedMps);
      push[step] = smoothStep(0, 0.035, Math.abs(frac - turnPoint[idx]!));
    }
    out.push({
      W: displaced,
      wide,
      dens,
      face: tangents.map((tan, step): Vec3 => (WAY[step]! < turnPoint[idx]! ? [-tan[0], -tan[1], -tan[2]] : tan)),
      push,
      phase: [lumpPhase1[tuftOwner[idx]!]!, lumpPhase2[tuftOwner[idx]!]! + lumpPhase2Jitter[idx]!, lumpPhase3[idx]!],
      own: tuftOwner[idx]!,
      share: rawShares[idx]! / shareSum,
    });
  }
  return out;
}

export function lumpAt(
  wayFraction: number,
  outbound: boolean,
  flightS: number,
  elapsedDays: number,
  phases: readonly number[],
): number {
  const flightShare = hourAt(wayFraction);
  const waveDay = (outbound ? flightShare : 1 - flightShare) * flightS / PHYSICS.dayS - elapsedDays;
  const exponent = LUMPS.reduce(
    (sum, [periodDays, amplitude], idx) => sum + amplitude * Math.sin(2 * Math.PI * waveDay / periodDays + phases[idx]!),
    LUMP_MEAN,
  );
  return Math.exp(exponent);
}

export function farStars(
  view: { readonly rows: readonly [Vec3, Vec3, Vec3]; readonly focal: number; readonly width: number; readonly height: number },
  seed = 5,
  count = 1200,
  topBrightness = 0.15,
  leastBrightness = 0.004,
): Float32Array<ArrayBuffer> {
  const gen = new PcgGenerator(seed);
  const candidates = makeList(60 * count, (): Vec3 => unit3([gen.gauss(), gen.gauss(), gen.gauss()]));
  const [right, up, forward] = view.rows;
  const packed: number[] = [];
  const inFrame = candidates.map(dir => {
    const depth = dot3(dir, forward);
    const px = dot3(dir, right) / depth * view.focal + view.width / 2;
    const py = view.height / 2 - dot3(dir, up) / depth * view.focal;
    return depth > 0.2 && px > 1 && py > 1 && px < view.width - 2 && py < view.height - 2;
  });
  for (const visibleFirst of [true, false]) {
    candidates.forEach((dir, idx) => {
      if (inFrame[idx] !== visibleFirst) return;
      const brightness = Math.min(topBrightness * 0.006 / gen.random(), topBrightness * 3);
      if (brightness >= leastBrightness) packed.push(...dir, brightness);
    });
  }
  return Float32Array.from(packed);
}

export function lineLight(opticalDepthPerRadius: number, shinePerShadowWm2: number, driveFace: Vec3, toObserver: Vec3): number {
  const driveMag = length3(driveFace);
  return driveMag > 0 ? opticalDepthPerRadius * shinePerShadowWm2 * driveMag * driveLobePerSr(dot3(driveFace, toObserver) / driveMag) : 0;
}

export const makeArc = (ask: ArcAsk): ArcMade => atOnce(arcSteps(ask));

export function* arcSteps(ask: ArcAsk): Generator<void, ArcMade> {
  const waySets = [yield* strandsSteps(ask, true), yield* strandsSteps(ask, false)] as const;
  const totalStrands = waySets[0].length + waySets[1].length;
  const points = new Float32Array(totalStrands * POINTS * 8);
  const strandRows = new Float32Array(totalStrands * 4);
  const distRadii = ask.au * PHYSICS.astronomicalUnitM / ask.radiusM;
  let strandIdx = 0;
  for (let isInbound = 0; isInbound < waySets.length; isInbound++) {
    for (const strand of waySets[isInbound]!) {
      if ((strandIdx & 63) === 0) yield;
      for (let ptIdx = 0; ptIdx < POINTS; ptIdx++) {
        const sampleIdx = ptIdx * KEPT;
        const pos = strand.W[sampleIdx]!;
        const face = strand.face[sampleIdx]!;
        const drive = strand.push[sampleIdx]!;
        points.set(
          [
            pos[0],
            pos[1],
            pos[2],
            strand.wide[sampleIdx]!,
            face[0] * drive,
            face[1] * drive,
            face[2] * drive,
            strand.dens[sampleIdx]! * SHADOW * ask.radiusM,
          ],
          (strandIdx * POINTS + ptIdx) * 8,
        );
      }
      strandRows.set([...strand.phase, isInbound ? 0 : 1], 4 * strandIdx++);
    }
  }
  const { paths, rows: cloths, middle } = yield* makeClothsSteps(waySets);
  return {
    paths,
    cloths,
    middle,
    points,
    strands: strandRows,
    at: [distRadii * Math.cos(ask.planet), distRadii * Math.sin(ask.planet), 0],
    shine: Float32Array.of(
      ask.powerOut / Math.max(ask.out, 1e-30) / ask.flight / SHADOW,
      ask.powerBack / Math.max(ask.back, 1e-30) / ask.flight / SHADOW,
    ),
  };
}
