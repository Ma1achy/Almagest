import { picturePath } from '../../../helpers/picture-path';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  arcAskForRecord,
  petrovaViewAt,
  systemRecordFromHost,
  type PetrovaSystemRecord,
  type SystemCameraFrame,
} from '../../../../../src/engine/render/star-life/record';
import { veilBlendAt } from '../../../../../src/engine/render/star-life/rows';
import { solveBodyEnvironment } from '../../../../../src/makers/cosmos/magnetism/face';
import { starLifeFaceAt } from '../../../../../src/makers/life/star-life/face';
import { farStars, makeArc, type ArcMade } from '../../../../../src/makers/life/star-life/flight/arc';
import { insideAt } from '../../../../../src/makers/life/star-life/flight/spark';
import { PETROVA_FILTER, type PetrovaEye } from '../../../../../src/makers/life/star-life/growth/filter';
import { NEIGHBOURS_NEEDED_PC, queryNearbyOrigins, spreadToStarAt } from '../../../../../src/makers/life/star-life/growth/spread';
import { KEPT, POINTS, WAY } from '../../../../../src/makers/life/star-life/growth/strand';
import { grown } from '../../../../../src/makers/life/star-life/rules';
import type { Vec3 } from '../../../../../src/makers/life/star-life/growth/surface-noise';
import { rowsFor } from '../../../../../src/makers/life/star-life/growth/veil';
import { evaluateHostSuitability, starHostFromSystem, type StarHost } from '../../../../../src/makers/life/star-life/spread/host';
import { galaxySeed } from '../../../../../src/universe/address';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { catalogueAddress } from '../../../../../src/universe/catalogue/address';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { stars } from '../../../../../src/universe/systems/record';
import { SECOND, steps, YEAR_S, type Moment } from '../../../../../src/universe/time/clock';
import { nativeAvailable, renderPetrovaNative } from './native-petrova';

const GALAXY = '10/273/448/247/0';
const ENABLED = { imagined: 1, peoples: 0 };

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function unit3(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function add3(a: Vec3, b: Vec3, scale = 1): Vec3 {
  return [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale];
}

function cameraFromVectors(
  eyeRadii: Vec3,
  fwd: Vec3,
  upIn: Vec3,
  fovYDeg: number,
  width: number,
  height: number,
  starRadiusM: number,
): SystemCameraFrame {
  const ahead = unit3(fwd);
  const right = unit3(cross3(ahead, upIn));
  const up = cross3(right, ahead);
  const focalPx = (height / 2) / Math.tan((fovYDeg * Math.PI) / 360);
  return {
    eyeM: [eyeRadii[0] * starRadiusM, eyeRadii[1] * starRadiusM, eyeRadii[2] * starRadiusM],
    rows: [right, up, ahead],
    focalPx,
    widthPx: width,
    heightPx: height,
  };
}

interface SeededBloomSystem {
  readonly systemSeed: number;
  readonly address: string;
  readonly moment: Moment;
  readonly host: StarHost;
  readonly record: PetrovaSystemRecord;
}

function buildNaturalSeededBloom(strandCount = 1500): SeededBloomSystem {
  const galaxy = catalogueAddress(GALAXY);
  if (!galaxy.ok) throw new Error('Invalid galaxy address');
  const gSeed = galaxySeed(1, galaxy.value);

  let host: StarHost | null = null;
  let fallbackHost: { host: StarHost; seed: number } | null = null;
  let chosenSeed = 0;
  for (let s = 1; s <= 500; s++) {
    const sys = makeSystem({ seed: s, mass: 1.0, age: 4.6, metals: 0.0 });
    const primary = stars(sys)[0];
    if (!primary) continue;
    const mag = solveBodyEnvironment(sys, primary.id, 0n);
    if (!mag.ok || mag.value.kind !== 'star') continue;
    const candidate = starHostFromSystem(sys, primary.id, {
      magneticDipoleG: mag.value.field.surfaceEquatorialDipoleT * 1e4,
      spotCoverShare: mag.value.activity.spotCoverShare,
    });
    if (!candidate) continue;
    const suit = evaluateHostSuitability(candidate, ENABLED);
    if (
      suit.canOriginateShelledLife &&
      suit.canHostShelledLife &&
      suit.quarryWorld &&
      suit.quarryWorld.orbitAu >= 0.65 &&
      suit.quarryWorld.orbitAu <= 0.90
    ) {
      if (!suit.hunterSurvivesOnQuarry) {
        host = candidate;
        chosenSeed = s;
        break;
      }
      if (!fallbackHost) fallbackHost = { host: candidate, seed: s };
    }
  }
  if (!host && fallbackHost) {
    host = fallbackHost.host;
    chosenSeed = fallbackHost.seed;
  }
  if (!host) throw new Error('No natural seeded star-life bloom system found');

  const baseMoment = steps(9000 * YEAR_S);
  let origin;
  for (let x = -1000; x <= 1000 && !origin; x += 50) {
    const found = queryNearbyOrigins(gSeed, [x, 0, 0], baseMoment, ENABLED);
    if (found.ok) origin = found.value.find(one => one.born < baseMoment - steps(5000 * YEAR_S));
  }
  if (!origin) throw new Error('No seeded galaxy origin found');

  const [ox, oy, oz] = origin.at;
  const starPos: Vec3 = [ox + 0.25, oy, oz];
  const cradleHost: StarHost = { ...host, starSeed: (host.starSeed ^ 0x101) >>> 0, gasPerCm3: 0.1 };
  const targetHost: StarHost = { ...host, gasPerCm3: 0.1 };
  const baseAsk = {
    galaxySeed: gSeed,
    how: ENABLED,
    starPositionPc: starPos,
    host: targetHost,
    neighbours: [{ host: cradleHost, positionPc: origin.at }],
    neighboursWithinPc: NEIGHBOURS_NEEDED_PC,
  };
  const probe = spreadToStarAt({ ...baseAsk, moment: baseMoment }, [origin]);
  if (!probe.ok || !probe.value) {
    throw new Error(`No outbreak arrival at seeded star: ${probe.ok ? 'undefined' : probe.error.kind}`);
  }
  const course = probe.value.course;
  const peakYear = course.t0 + grown(course.first, course.K, course.r, 0.97 * course.K);

  // Scan seeded outbreak timeline around analytical peak bloom year
  let bestMoment = baseMoment;
  let bestFace = null;
  let bestCover = -1;
  for (let dy = -30; dy <= 30; dy += 2) {
    const m = origin.born + steps((peakYear + dy) * YEAR_S);
    const ans = starLifeFaceAt({ ...baseAsk, moment: m }, [origin]);
    if (!ans.ok) continue;
    if (ans.value.stage === 'bloom' && ans.value.coverMean > bestCover) {
      bestCover = ans.value.coverMean;
      bestFace = ans.value;
      bestMoment = m;
    }
  }
  if (!bestFace) throw new Error(`Seeded outbreak never reached bloom stage (t0=${course.t0}, peak=${peakYear}, K=${course.K}, r=${course.r}, spent=${course.spent}, hunter=${course.hunter})`);

  const address = placeKey({ galaxy: GALAXY, star: [8, 12, 3, 0, chosenSeed], body: host.starId ?? 'A' });
  const rec = systemRecordFromHost({
    address,
    host: targetHost,
    face: bestFace,
    epoch: bestMoment,
    lineFilter: PETROVA_FILTER,
    strandCount,
  });
  if (!rec.ok) throw new Error(`systemRecordFromHost failed: ${rec.error.kind}`);
  return { systemSeed: chosenSeed, address, moment: bestMoment, host: targetHost, record: rec.value };
}

function pointOnMiddle(middle: Float32Array, targetWayFrac: number): { readonly point: Vec3; readonly tangent: Vec3 } {
  let idx = 1;
  while (idx < POINTS - 2 && WAY[idx * KEPT]! < targetWayFrac) idx++;
  const p: Vec3 = [middle[3 * idx]!, middle[3 * idx + 1]!, middle[3 * idx + 2]!];
  const prev: Vec3 = [middle[3 * (idx - 1)]!, middle[3 * (idx - 1) + 1]!, middle[3 * (idx - 1) + 2]!];
  const next: Vec3 = [middle[3 * (idx + 1)]!, middle[3 * (idx + 1) + 1]!, middle[3 * (idx + 1) + 2]!];
  return {
    point: p,
    tangent: unit3([next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]]),
  };
}

function solvePullbackEye(middle: Float32Array, anchor: Vec3, pullDir: Vec3, targetNearRadii: number): Vec3 {
  let lo = 0;
  let hi = targetNearRadii * 1.6 + 20;
  for (let it = 0; it < 36; it++) {
    const mid = 0.5 * (lo + hi);
    const eye = add3(anchor, pullDir, mid);
    const near = rowsFor(middle, eye).near;
    if (near < targetNearRadii) lo = mid;
    else hi = mid;
  }
  return add3(anchor, pullDir, 0.5 * (lo + hi));
}

export interface SeededViewSpec {
  readonly name: string;
  readonly camera: SystemCameraFrame;
  readonly veilsEnabled: boolean;
  readonly deltaS: number;
}

function seededLikeViews(record: PetrovaSystemRecord, made: ArcMade): readonly SeededViewSpec[] {
  const starR = record.star.radiusM;
  const planetPos = made.at;
  const distP = Math.hypot(planetPos[0], planetPos[1], planetPos[2]);
  const uRad = unit3(planetPos);
  const uUp: Vec3 = [0, 0, 1];
  const uTan = unit3(cross3(uUp, uRad));

  // 1. Whole line: oblique vantage inside the bend looking toward the quarry planet tip (same relative geometry as glow2.png)
  const wholeEye = add3(add3(add3([0, 0, 0], uRad, 0.43 * distP), uTan, 0.053 * distP), uUp, 0.088 * distP);
  const wholeFwd = unit3(add3(add3(add3([0, 0, 0], uRad, 0.984), uTan, -0.092), uUp, -0.152));
  const wholeFovY = (2 * Math.atan(Math.tan((22 * Math.PI) / 180) * (676 / 1280)) * 180) / Math.PI;
  const wholeCam = cameraFromVectors(wholeEye, wholeFwd, uUp, wholeFovY, 1280, 676, starR);

  // Local stream frame ~1/3 of the way from star to quarry planet
  const { point: midPt, tangent: streamTan } = pointOnMiddle(made.middle, 0.34);
  const sideOut = unit3(cross3(streamTan, uUp));
  const sidePull = unit3(add3(sideOut, uUp, 0.175));
  const sideFwd = unit3([-sidePull[0], -sidePull[1], -sidePull[2]]);

  // 2-8. Seam pullback at 13, 25, 40, 60, 80, 110, 160 radii (1068x600 = 16:9 and >= 960x600 per side)
  const seamDistances = [13, 25, 40, 60, 80, 110, 160];
  const seamSpecs: SeededViewSpec[] = seamDistances.map(dist => {
    const eye = solvePullbackEye(made.middle, midPt, sidePull, dist);
    return {
      name: `seam-${dist}`,
      camera: cameraFromVectors(eye, sideFwd, uUp, 37.35, 1068, 600, starR),
      veilsEnabled: true,
      deltaS: 0,
    };
  });

  // 9. Veils from the side (13R, 1280x720)
  const sideEye13 = solvePullbackEye(made.middle, midPt, sidePull, 13.4);
  const veilsSideCam = cameraFromVectors(sideEye13, sideFwd, uUp, 37.35, 1280, 720, starR);

  // 10. Veils from above (13.4R above/beside looking down with stream running vertically, 1280x720)
  const abovePull = unit3(add3(uUp, sideOut, 0.55));
  const aboveEye = solvePullbackEye(made.middle, midPt, abovePull, 13.4);
  const aboveFwd = unit3([-abovePull[0], -abovePull[1], -abovePull[2]]);
  const veilsAboveCam = cameraFromVectors(aboveEye, aboveFwd, streamTan, 29.4, 1280, 720, starR);

  // 11. Veils from inside / below looking up through the cathedral of sheets (3.0R, 1280x720)
  const insideVeilPull = unit3(add3(sideOut, uUp, -0.65));
  const insideVeilEye = solvePullbackEye(made.middle, midPt, insideVeilPull, 3.0);
  const insideVeilFwd = unit3(add3(add3(streamTan, uUp, 0.55), sideOut, -0.25));
  const veilsInsideCam = cameraFromVectors(insideVeilEye, insideVeilFwd, uUp, 46.7, 1280, 720, starR);

  // 12. Inside the stream with glistening sparks & faceted bokeh (1.3R, looking along the stream, 1280x720)
  const { point: sparkPt, tangent: sparkTan } = pointOnMiddle(made.middle, 0.37);
  const sparkSide = unit3(cross3(sparkTan, uUp));
  const sparkPull = unit3(add3(sparkSide, uUp, 0.25));
  const sparkEye = solvePullbackEye(made.middle, sparkPt, sparkPull, 1.25);
  const sparkFwd = unit3(add3(add3(sparkTan, sparkSide, -0.22), uUp, -0.08));
  const sparksInsideCam = cameraFromVectors(sparkEye, sparkFwd, uUp, 43.0, 1280, 720, starR);
  const sparksTimeCam = cameraFromVectors(sparkEye, sparkFwd, uUp, 43.0, 960, 600, starR);

  return [
    { name: 'whole-line', camera: wholeCam, veilsEnabled: false, deltaS: 0 },
    ...seamSpecs,
    { name: 'veils-side', camera: veilsSideCam, veilsEnabled: true, deltaS: 0 },
    { name: 'veils-above', camera: veilsAboveCam, veilsEnabled: true, deltaS: 0 },
    { name: 'veils-inside', camera: veilsInsideCam, veilsEnabled: true, deltaS: 0 },
    { name: 'sparks-inside', camera: sparksInsideCam, veilsEnabled: true, deltaS: 0 },
    { name: 'sparks-t0', camera: sparksTimeCam, veilsEnabled: true, deltaS: 0 },
    { name: 'sparks-t1', camera: sparksTimeCam, veilsEnabled: true, deltaS: 8 },
    { name: 'sparks-t2', camera: sparksTimeCam, veilsEnabled: true, deltaS: 16 },
  ];
}

describe('Own-maker seeded Petrova system and proof views', () => {
  it('builds a natural seeded peak-bloom Petrova system from our own makers with continuous veil and spark LOD transitions', () => {
    const seeded = buildNaturalSeededBloom(64);
    expect(seeded.record.face.stage).toBe('bloom');
    expect(seeded.record.face.coverMean).toBeGreaterThan(0.1);
    expect(seeded.record.face.arc.petrovaPowerOutW).toBeGreaterThan(0);
    expect(seeded.record.face.arc.petrovaPowerBackW).toBeGreaterThan(0);

    const ask = arcAskForRecord(seeded.record);
    expect(ask.ok).toBe(true);
    if (!ask.ok) return;
    const made = makeArc(ask.value);
    const views = seededLikeViews(seeded.record, made);
    expect(views).toHaveLength(15);

    const byName = new Map(views.map(v => [v.name, v]));
    const checkNear = (name: string) => {
      const spec = byName.get(name)!;
      const pv = petrovaViewAt(seeded.record, spec.camera, seeded.moment);
      const r = rowsFor(made.middle, pv.eye.eye);
      return { near: r.near, blend: veilBlendAt(r.near), inside: veilBlendAt(r.near) * insideAt(r.near, r.f) };
    };

    expect(checkNear('seam-160').blend).toBe(0);
    expect(checkNear('seam-110').blend).toBe(0);
    expect(checkNear('seam-80').blend).toBeGreaterThan(0.1);
    expect(checkNear('seam-80').blend).toBeLessThan(0.25);
    expect(checkNear('seam-60').blend).toBeCloseTo(0.5, 1);
    expect(checkNear('seam-40').blend).toBeGreaterThan(0.75);
    expect(checkNear('seam-25').blend).toBe(1);
    expect(checkNear('seam-13').blend).toBe(1);
    expect(checkNear('sparks-inside').inside).toBeGreaterThan(0.45);
    // Sanity check camera alignment: right is orthogonal to ahead
    const whole = byName.get('whole-line')!;
    expect(Math.abs(dot3(whole.camera.rows[0], whole.camera.rows[2]))).toBeLessThan(1e-6);
  }, 60000);

  it.skipIf(process.env.RENDER_SEEDED_PROOFS !== '1')('renders all 13 own-maker seeded proof views via shipped WGSL', () => {
    if (!nativeAvailable) throw new Error('Native WGSL compiler unavailable');

    const seeded = buildNaturalSeededBloom(1500);
    const ask = arcAskForRecord(seeded.record);
    if (!ask.ok) throw new Error(`arcAskForRecord failed: ${ask.error.kind}`);
    const made = makeArc(ask.value);
    const views = seededLikeViews(seeded.record, made);
    const wholeView = views[0]!;
    const starsBuf = farStars(
      {
        rows: wholeView.camera.rows,
        focal: wholeView.camera.focalPx,
        width: wholeView.camera.widthPx,
        height: wholeView.camera.heightPx,
      },
      (seeded.record.star.starSeed >>> 0) || 5,
    );

    const manifestPath = picturePath('raw-seeded/manifest.json');
    const manifest: Record<string, unknown> = manifestPath && existsSync(manifestPath)
      ? JSON.parse(readFileSync(manifestPath, 'utf8'))
      : {};
    manifest._system = {
      systemSeed: seeded.systemSeed,
      address: seeded.address,
      moment: String(seeded.moment),
      stage: seeded.record.face.stage,
      coverMean: seeded.record.face.coverMean,
      starRadiusM: seeded.record.star.radiusM,
      starTempK: seeded.record.star.kelvin,
      magneticDipoleG: seeded.record.star.magneticDipoleG,
      spotCoverShare: seeded.record.star.spotCoverShare,
      quarryId: seeded.record.quarry.id,
      quarryAu: seeded.record.quarry.orbitAu,
      yearDays: seeded.record.quarry.yearDays,
      powerOutW: seeded.record.face.arc.petrovaPowerOutW,
      powerBackW: seeded.record.face.arc.petrovaPowerBackW,
    };

    const filterOnly = process.env.SEEDED_ONLY?.split(',').filter(Boolean);
    const want = (name: string) => !filterOnly || filterOnly.includes(name);

    for (const spec of views) {
      if (!want(spec.name)) continue;
      const t0 = Date.now();
      const now = seeded.moment + BigInt(Math.round(spec.deltaS)) * SECOND;
      const pv = petrovaViewAt(seeded.record, spec.camera, now);
      const eye: PetrovaEye = pv.eye;
      const res = renderPetrovaNative({
        made,
        stars: starsBuf,
        eye,
        scene: pv.scene,
        skyAxes: pv.skyAxes,
        stillEyeRadii: pv.stillEyeRadii,
        orbitTurnRad: pv.orbitTurnRad,
        starRadiusM: seeded.record.star.radiusM,
        arcOutCellsPerS: seeded.record.face.arc.outboundCellsPerS,
        arcBackCellsPerS: seeded.record.face.arc.inboundCellsPerS,
        veilsEnabled: spec.veilsEnabled,
        now,
        epoch: seeded.record.epoch,
        stepS: 0,
        lineFilter: seeded.record.lineFilter,
      });
      const rgb = new Uint8Array(3 * res.width * res.height);
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      for (let i = 0; i < res.width * res.height; i++) {
        const r = Math.round(Math.min(1, Math.max(0, res.rgba[4 * i]!)) * 255);
        const g = Math.round(Math.min(1, Math.max(0, res.rgba[4 * i + 1]!)) * 255);
        const b = Math.round(Math.min(1, Math.max(0, res.rgba[4 * i + 2]!)) * 255);
        rgb[3 * i] = r;
        rgb[3 * i + 1] = g;
        rgb[3 * i + 2] = b;
        sumR += r;
        sumG += g;
        sumB += b;
      }
      const n = res.width * res.height;
      const path = picturePath(`raw-seeded/${spec.name}.rgb`);
      if (path) writeFileSync(path, rgb);
      manifest[spec.name] = {
        width: res.width,
        height: res.height,
        nearBlend: res.nearBlend,
        nearRadii: res.nearRadii,
        inside01: res.inside01,
        sparkCount: res.sparkCount,
        veilTris: res.veilTris,
        strandSegs: res.strandSegs,
        meanRgb: [sumR / n, sumG / n, sumB / n],
        deltaS: spec.deltaS,
        ms: Date.now() - t0,
      };
      console.log(`SEEDED ${spec.name}:`, JSON.stringify(manifest[spec.name]));
    }
    if (manifestPath) writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  }, 600000);
});
