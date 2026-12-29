import { BAR_Q, barShape } from '../physics/stellar-bar';
import { LOCAL_DUST_RD_RATIO, SCENE_RD } from '../physics/units';
import type { Vec3 } from '../scene/deformation';
import { vtLocal } from '../volume/placement';
import { carriedAt } from '../volume/sample-carried';
import type { VtGalaxy } from '../volume/scene';
import { evalBarSweptGap, evalDiscWarpZ, evalSpiralResponse, smoothstep01, type GalaxyStructureContext } from './galaxy-field';

interface StarDensity {
  totalDens: number;
  bulgeDens?: number;
  sfFrac: number;
  system?: number;
  at?: Vec3;
}

function localDensity(ctx: GalaxyStructureContext, x: number, y: number, z: number): StarDensity {
  const p = ctx.params;
  if (p.subjectMode === 'star' || p.subjectMode === 'artefact') {
    return { totalDens: 0, sfFrac: 0 };
  }

  const rCyl = Math.hypot(x, y);
  const phi = Math.atan2(y, x);
  const zWarp = evalDiscWarpZ(ctx, rCyl, phi);
  const dz = z - zWarp;

  const rEff = Math.max(p.bulgeSize * (1.0 + 0.45 * ctx.wEllip), 0.06);
  const qFlat = Math.min(Math.max(p.bulgeFlat, 0.22), 1.0);
  const cB = Math.cos(ctx.barAngleRad);
  const sB = Math.sin(ctx.barAngleRad);
  const lx = cB * x + sB * y;
  const ly = -sB * x + cB * y;
  const rSph = p.prolate
    ? Math.hypot(lx, ly / qFlat, z / (qFlat * 0.96))
    : Math.hypot(lx, ly / 0.93, z / qFlat);
  const bulgeD =
    p.bulge *
    2.35 *
    Math.exp(-2.05 * Math.pow(rSph / rEff, 1.0 / Math.max(Math.min(p.sersicN, 4.5) * 0.55, 0.85)));

  let discD = 0;
  let sfFrac = 0;
  const qRad = p.quenchRadius ?? 0;
  const qAct = smoothstep01(0.0, 0.22, qRad);
  const qGate = 1.0 - qAct * (1.0 - 1.0 / (1.0 + Math.exp(-(rCyl - qRad) / 0.16)));
  const knotsCont = Math.min(Math.max(p.knots, 0.0), 1.2);

  if (ctx.wEllip < 0.98 && rCyl < 5.2) {
    const hz = Math.max(p.thick * 0.68, 0.015);
    const vert = Math.exp(-Math.abs(dz) / hz);
    const dustRadial = ctx.gas ? 0 : Math.exp(-rCyl / (LOCAL_DUST_RD_RATIO * SCENE_RD));
    const radial = ctx.potential || ctx.gas ? Math.exp(-rCyl / SCENE_RD) : dustRadial;
    const sp = evalSpiralResponse(ctx, rCyl, phi, 0);
    const barGap = evalBarSweptGap(ctx, x, y);
    const armMod =
      1.0 - 0.55 * p.armStrength + p.armStrength * (2.6 * sp.ridge + 0.85 * sp.spurRidge);
    discD = (1.0 - p.bulge) * (1.0 - ctx.wEllip) * radial * vert * Math.max(armMod, 0.18) * barGap;

    const bLen = Math.max(p.barLen, 0.25);
    const aX2 = ctx.rings?.x2 ?? 0.17 * bLen;
    const halfWidth = ctx.rings ? Math.max(bLen, 1.7 * aX2) : bLen;
    if (p.bar > 1e-3 && Math.abs(lx) < bLen * 1.08 && Math.abs(ly) < halfWidth) {
      const barEnv =
        p.bar *
        0.95 *
        barShape(lx / bLen, ly / bLen, p.barWidth ?? BAR_Q) *
        Math.exp(-Math.abs(dz) / (hz * 1.25));
      discD += barEnv * (1.0 - p.bulge);

      const bX2 = 0.76 * aX2;
      const rX2 = Math.hypot(lx / Math.max(bX2, 0.02), ly / Math.max(aX2, 0.02));
      const dNuc = p.bar * Math.exp(-Math.pow((rX2 - 1.0) / 0.22, 2)) * Math.exp(-Math.abs(dz) / (hz * 0.7));
      discD += 1.35 * dNuc;
      sfFrac = Math.max(sfFrac, Math.min(1.0, 0.85 * dNuc * knotsCont * qGate));
    }

    sfFrac = Math.max(
      sfFrac,
      Math.min(1.0, (0.14 + 0.86 * Math.max(sp.ridge, sp.spurRidge * 0.72)) * knotsCont * qGate * barGap),
    );
  }

  if (ctx.wEllip > 0.02 && p.dust > 1e-3) {
    const laneTilt = p.prolate ? 1.34 : 1.24 + 0.18 * Math.min(p.warpStrength ?? 0.35, 1.0);
    const ct = Math.cos(laneTilt);
    const st = Math.sin(laneTilt);
    const lyL = ct * y + st * z;
    const lzL = -st * y + ct * z;
    const rL = Math.hypot(x, lyL);
    const phiL = Math.atan2(lyL, x);
    if (rL < 1.75 * rEff) {
      const wAmp = 0.18 + 0.42 * (p.warpStrength ?? 0.35);
      const warpZ = wAmp * Math.pow(rL / rEff, 1.38) * rEff * Math.sin(phiL - 0.42);
      const dLane =
        ctx.wEllip *
        Math.exp(-Math.abs(lzL - warpZ) / Math.max(0.032 * rEff, 0.008)) *
        Math.exp(-Math.pow((rL / rEff - 0.88) / 0.55, 2));
      sfFrac = Math.max(sfFrac, Math.min(1.0, 0.75 * dLane * knotsCont * qGate));
    }
  }

  const coll = p.collisionalRing ?? 0;
  if (coll > 1e-3) {
    const dRim = Math.exp(-Math.pow((rCyl - 2.38) / 0.16, 2)) * Math.exp(-Math.abs(z) / 0.06);
    discD += dRim * 1.6 * coll;
    sfFrac = Math.max(sfFrac, dRim * 0.9 * coll);
  }
  const polar = p.polarRing ?? 0;
  if (polar > 1e-3) {
    const tilt = ((p.polarTiltDeg ?? 84) * Math.PI) / 180;
    const lyP = Math.cos(tilt) * y + Math.sin(tilt) * z;
    const lzP = -Math.sin(tilt) * y + Math.cos(tilt) * z;
    const rP = Math.hypot(x, lyP);
    if (rP > 1.25 && rP < 2.6 && Math.abs(lzP) < 0.18) {
      const wP = polar * Math.exp(-Math.abs(lzP) / 0.055);
      discD += 0.95 * wP;
      sfFrac = Math.max(sfFrac, 0.65 * wP * Math.max(knotsCont, 0.35));
    }
  }
  const sep = p.mergerSep ?? 0;
  if (sep > 1e-3) {
    const sepGate = smoothstep01(0.0, 0.45, sep);
    const mAng = ((p.mergerAngleDeg ?? 38) * Math.PI) / 180;
    const cx = sep * Math.cos(mAng);
    const cy = sep * Math.sin(mAng);
    const cz = sep * 0.16 * Math.sin(mAng * 1.5);
    const dComp = Math.hypot(x - cx, y - cy, (z - cz) * 2.2);
    if (dComp < 2.2) {
      discD += 1.15 * sepGate * Math.exp(-dComp / 0.75);
      sfFrac = Math.max(sfFrac, 0.65 * sepGate * Math.exp(-dComp / 0.9));
    }
  }
  const ram = p.ramPressure ?? 0;
  if (ram > 1e-3) {
    const cRam = Math.cos(ctx.ramAngleRad);
    const sRam = Math.sin(ctx.ramAngleRad);
    const along = x * cRam + y * sRam;
    const lat = Math.abs(-x * sRam + y * cRam);
    if (along > 0.4 && along < 4.5 && lat < 1.25 && Math.abs(z + 0.14 * along) < 0.25) {
      const wWake = ram * Math.exp(-0.35 * along) * Math.exp(-lat * 1.2);
      discD += 0.55 * wWake;
      sfFrac = Math.max(sfFrac, 0.88 * wWake);
    }
  }

  return {
    totalDens: Math.min(bulgeD + discD, 4.2),
    bulgeDens: bulgeD * (4.2 / Math.max(4.2, bulgeD + discD)),
    sfFrac: Math.min(Math.max(sfFrac, 0), 1),
  };
}

export function placedStarDensity(galaxy: VtGalaxy, x: number, y: number, z: number) {
  const { ctx, place, carried } = galaxy;
  const local = vtLocal(place, x, y, z);
  const core = localDensity(ctx, ...local);
  const volume = place.scale ** 3;
  if (!carried || carried.starsStay) return { ...core, totalDens: core.totalDens / volume, at: local };
  const sample = carriedAt(carried, local);
  const bulge = core.bulgeDens ?? 0;
  const at = sample?.at ?? local;
  const sheet = sample?.still ? localDensity(ctx, ...at) : undefined;
  const disc = sheet ? (sheet.totalDens - (sheet.bulgeDens ?? 0)) * sample!.still * sample!.thin : 0;
  // source: integral of exp(-r/Rd - |z|/hz), the localDensity disc. Carried stars have unit integral.
  const height = Math.max(ctx.params.thick * .68, .015);
  const norm = (1 - ctx.params.bulge) * (1 - ctx.wEllip) * 4 * Math.PI * SCENE_RD ** 2 * height;
  const loose = (sample?.stars ?? 0) * norm;
  return { totalDens: (bulge + disc + loose) / volume, sfFrac: sheet?.sfFrac ?? 0, at };
}

export function evalLocalGalaxyDensity3D(ctx: GalaxyStructureContext, x: number, y: number, z: number, draw?: number): StarDensity {
  if (!ctx.galaxies) return localDensity(ctx, x, y, z);
  const samples = ctx.galaxies.map(g => placedStarDensity(g, x, y, z));
  const totalDens = samples.reduce((sum, s) => sum + s.totalDens, 0);
  if (draw === undefined) {
    const system = samples.reduce((best, sample, i) => sample.totalDens > samples[best]!.totalDens ? i : best, 0);
    const births = samples.reduce((sum, s) => sum + s.totalDens * s.sfFrac, 0);
    return { totalDens, system, sfFrac: totalDens ? births / totalDens : 0, at: samples[system]!.at };
  }
  let target = totalDens * draw;
  for (const [system, sample] of samples.entries()) {
    target -= sample.totalDens;
    if (target < 0) return { totalDens, system, sfFrac: sample.sfFrac, at: sample.at };
  }
  return { totalDens, sfFrac: 0 };
}
