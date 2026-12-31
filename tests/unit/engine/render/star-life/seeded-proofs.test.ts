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
import { cross3, petrovaEyes, unit3, type PetrovaEyeName } from '../../../../../src/engine/render/star-life/eyes';
import { veilBlendAt } from '../../../../../src/engine/render/star-life/rows';
import { solveBodyEnvironment } from '../../../../../src/makers/cosmos/magnetism/face';
import { starLifeFaceAt } from '../../../../../src/makers/life/star-life/face';
import { farStars, makeArc, type ArcMade } from '../../../../../src/makers/life/star-life/flight/arc';
import { insideAt } from '../../../../../src/makers/life/star-life/flight/spark';
import { PETROVA_FILTER, type PetrovaEye } from '../../../../../src/makers/life/star-life/growth/filter';
import { NEIGHBOURS_NEEDED_PC, queryNearbyOrigins, spreadToStarAt } from '../../../../../src/makers/life/star-life/growth/spread';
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

export interface SeededViewSpec {
  readonly name: string;
  readonly camera: SystemCameraFrame;
  readonly veilsEnabled: boolean;
  readonly deltaS: number;
}

function seededLikeViews(record: PetrovaSystemRecord, made: ArcMade): readonly SeededViewSpec[] {
  const starR = record.star.radiusM;
  const eyes = petrovaEyes(made);
  const camera = (name: PetrovaEyeName, width: number, height: number) => { const { eyeRadii, fwd, up, fovYDeg } = eyes[name]; return cameraFromVectors(eyeRadii, fwd, up, fovYDeg, width, height, starR); };
  const seamSpecs: SeededViewSpec[] = ([13, 25, 40, 60, 80, 110, 160] as const).map(dist => ({ name: `seam-${dist}`, camera: camera(`seam-${dist}`, 1068, 600), veilsEnabled: true, deltaS: 0 }));
  const sparksTimeCam = camera('sparks-inside', 960, 600);

  return [
    { name: 'whole-line', camera: camera('whole-line', 1280, 676), veilsEnabled: false, deltaS: 0 },
    ...seamSpecs,
    { name: 'veils-side', camera: camera('veils-side', 1280, 720), veilsEnabled: true, deltaS: 0 },
    { name: 'veils-above', camera: camera('veils-above', 1280, 720), veilsEnabled: true, deltaS: 0 },
    { name: 'veils-inside', camera: camera('veils-inside', 1280, 720), veilsEnabled: true, deltaS: 0 },
    { name: 'sparks-inside', camera: camera('sparks-inside', 1280, 720), veilsEnabled: true, deltaS: 0 },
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
