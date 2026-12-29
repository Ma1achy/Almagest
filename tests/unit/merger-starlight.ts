import { SCENE_RD } from '../../src/photometric/physics/units';
import { f16BitsToF32 } from '../../src/photometric/procedural';
import { stellarPattern } from '../../src/photometric/stellar-volume';
import { evalDiscWarpZ, type GalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { metaArchetype, metaComponent, RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatComponent, VolumeKind, Word } from '../../src/photometric/types';
import { vtLocal, type VtPlace } from '../../src/photometric/volume/placement';
import { VtTwin, type V3 } from '../../src/photometric/volume/sample-twin';
import { youngClass } from '../../src/photometric/volume/young-map';

export const softplus = (x: number) => (x > 20 ? x : Math.log1p(Math.exp(x)));

export function populationSpectraR(splats: Float32Array, count: number, galaxies: { ctx: GalaxyStructureContext; place: VtPlace }[]): number[][] {
  const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
  const patterns = galaxies.map(g => stellarPattern(g.ctx, 8));
  const out = Array.from({ length: galaxies.length }, () => new Array<number>(8).fill(0));
  for (let i = 0; i < count; i++) {
    const o = i * STRIDE;
    const amp = splats[o + Word.log_amp]!;
    if (amp < -16) continue;
    const meta = words[o + Word.meta]!;
    const arch = metaArchetype(meta);
    const comp = metaComponent(meta);
    const seed = words[o + Word.seed_id]!;
    const id = seed & 0xffffff;
    const sys = Math.min(seed >>> 24, galaxies.length - 1);
    let pop = 8;
    if (arch === VolumeKind.CLUSTER && comp === SplatComponent.CLUMP) pop = 5;
    else if (arch === VolumeKind.STELLAR && id < 500000) {
      if (comp === SplatComponent.BULGE) pop = 0;
      else if (comp === SplatComponent.HALO) pop = 1;
      else if (comp === SplatComponent.BAR) pop = 2;
      else if (comp === SplatComponent.DISC || comp === SplatComponent.TIDAL) pop = id % 5 === 0 ? 4 : 3;
    }
    if (pop >= 8) continue;
    const pat = patterns[sys]!;
    const discY = pat[9]!;
    const lr = softplus(amp);
    const age = f16BitsToF32(words[o + Word.spec01]! & 0xffff);
    if (discY > 0) {
      const placed = discY >= 8;
      const pAged = placed && pop === 5 ? youngClass(pop, id, age) : pop;
      if (pAged === 3 || (pAged === 5 && !placed)) {
        const pl = vtLocal(galaxies[sys]!.place, splats[o]!, splats[o + 1]!, splats[o + 2]!);
        const r = Math.hypot(pl[0], pl[1]);
        const t = Math.min(1, Math.max(0, (r - 0.33) / (0.73 - 0.33)));
        const inner = 1 - t * t * (3 - 2 * t);
        out[sys]![pAged]! += (1 - inner) * lr;
        out[sys]![pAged === 3 ? 6 : 7]! += inner * lr;
      } else if (pAged < 8) {
        out[sys]![pAged]! += lr;
      }
    } else {
      const pAged = youngClass(pop, id, age);
      if (pAged < 8) out[sys]![pAged]! += lr;
    }
  }
  return out;
}

export function sampleUnresolvedStarlight3D(
  twin: VtTwin,
  gals: { ctx: GalaxyStructureContext; place: VtPlace }[],
  patterns: Float32Array[],
  spectra: number[][],
  sys: number,
  worldP: V3,
  dz = 0.008,
): number {
  const g = gals[sys]!;
  const pat = patterns[sys]!;
  if (pat[19]! > 0) return 0;
  const p = vtLocal(g.place, ...worldP);
  const lw = 1 / g.place.scale;
  const spec = spectra[sys]!;

  const sheet = (z: number, h: number, step = dz) => {
    const hh = Math.max(h, 1e-5), d = Math.max(step, 1e-6);
    return (VtTwin.sech2CdfDiff(z - 0.5 * d, z + 0.5 * d, hh)) / d;
  };
  const spheroid = (q: V3, re: number, flat: number, sersicN: number, fit: readonly [number, number, number], floor: number) => {
    const rEff = Math.max(0.025, re), fl = Math.max(0.2, flat);
    const rb = Math.max(0.35 * dz, Math.hypot(q[0], q[1], q[2] / fl)) / rEff;
    const lrb = Math.log2(rb);
    const d = Math.max(fit[2] * 2 ** (-1.44269504089 * fit[0] * 2 ** (lrb / sersicN) - fit[1] * lrb) - floor, 0);
    return d / (fl * rEff ** 3);
  };

  const bulgeRe = pat[4]!, bulgeFlat = pat[5]!, bulgeN = pat[6]!, bulgeBoxy = pat[7]!;
  const haloBase = 20 + 256 * 12;
  const haloRe = pat[haloBase]!, haloFlat = pat[haloBase + 1]!, haloN = pat[haloBase + 2]!, bulgeFloor = pat[haloBase + 3]!;
  const bulgeSph = spheroid(p, bulgeRe, bulgeFlat, bulgeN, [pat[16]!, pat[17]!, pat[18]!], bulgeFloor);
  let bulgeD = (1 - bulgeBoxy) * bulgeSph;
  if (bulgeBoxy > 0) {
    const s = Math.max(0.015, bulgeRe / 1.678);
    const bx = p[0] * pat[0]! + p[1] * pat[1]!, by = -p[0] * pat[1]! + p[1] * pat[0]!;
    const elong = 1 + 0.26 * bulgeBoxy;
    const vx = bx / elong / s, vy = (by * elong) / s;
    const box = (1 - bulgeBoxy) * Math.hypot(vx, vy) + bulgeBoxy * Math.sqrt(vx ** 4 + vy ** 4);
    const hB = Math.max(0.005, 2 * s * bulgeFlat * (1 - 0.25 * bulgeBoxy));
    const split = bulgeBoxy * 1.85 * s * Math.tanh(Math.min(10, vx * vx + vy * vy)) * Math.exp(-0.012 * box * box);
    bulgeD += bulgeBoxy * Math.exp(-box) * sheet(p[2], hB + 0.5 * split) / ((6.283185 + (7.4163 - 6.283185) * bulgeBoxy) * s * s);
  }
  const haloD = spheroid(p, haloRe, haloFlat, haloN, [pat[haloBase + 4]!, pat[haloBase + 5]!, pat[haloBase + 6]!], pat[haloBase + 7]!);

  const discStars = (q: V3) => {
    const r = Math.hypot(q[0], q[1]), phi = Math.atan2(q[1], q[0]);
    const zWarp = evalDiscWarpZ(g.ctx, r, phi);
    const h = Math.max(0.01, pat[11]!);
    const z = q[2] - zWarp;
    const thickR = 0.423;
    const thickD = (Math.exp(-r / thickR) * sheet(z, 2.15 * h)) / (2 * Math.PI * thickR * thickR);

    const nArms = pat[8]!, discY = pat[9]!, armW = Math.max(pat[10]!, 0.06);
    let armFactor = 1;
    if (nArms > 0 && discY > 0) {
      const u = Math.min(254.999, r * 64), ui = Math.floor(u), uf = u - ui;
      const aw = 1.6 / armW;
      let ridge = 0;
      for (let a = 0; a < Math.ceil(nArms); a++) {
        const ph0 = pat[20 + 12 * ui + a]!, ph1 = pat[20 + 12 * (ui + 1) + a]!;
        const ph = ph0 + uf * (ph1 - ph0);
        const frac = (ph - phi) / (2 * Math.PI) + 0.5;
        const x = Math.abs(frac - Math.floor(frac) - 0.5) * 2;
        const gate = Math.min(1, Math.max(0, nArms - a));
        ridge = Math.max(ridge, Math.max(0, 1 - x) ** aw * gate * gate * (3 - 2 * gate));
      }
      const m = Math.max(nArms, 1);
      const mean = (m * (1 - (1 - 1 / m) ** (aw + 1))) / (aw + 1);
      const mark = discY >= 16 ? 16 : discY >= 8 ? 8 : 1;
      const start = 0.12 + pat[12]! * (pat[2]! - 0.12);
      const sGate = Math.min(1, Math.max(0, (r - 0.7 * start) / (0.3 * start + 0.22)));
      const strength = Math.min(1, nArms) * (discY - mark) * sGate * sGate * (3 - 2 * sGate);
      armFactor = 1 + strength * 0.9 * (ridge / mean - 1);
    }
    const surf = (Math.exp(-r / SCENE_RD) * armFactor) / (2 * Math.PI * SCENE_RD * SCENE_RD);
    const inner = Math.exp(-r / SCENE_RD);
    const field = surf * sheet(z, 0.68 * h);
    const outerD = (field * (1 - inner)) / 0.75;
    const innerD = 4 * field * inner;
    const youngSurf = surf;
    const youngV = sheet(z, 0.25 * h);
    const young5 = (youngSurf * youngV * (1 - inner)) / 0.75;
    const young7 = 4 * youngSurf * youngV * inner;

    const major = Math.max(0.04, pat[2]!), minor = Math.max(0.025, pat[3]!);
    const bx = q[0] * pat[0]! + q[1] * pat[1]!, by = -q[0] * pat[1]! + q[1] * pat[0]!;
    const uBar = Math.abs(bx) / major;
    let barD = 0;
    if (uBar < 1) {
      const s = Math.max(0.015, bulgeRe / 1.678);
      const hz = (0.72 + (0.4 - 0.72) * bulgeBoxy) * h;
      const lobe = 0.25 * major * bulgeBoxy * Math.tanh(Math.min(10, (q[0] * q[0] + q[1] * q[1]) / (s * s))) * Math.exp(-4 * uBar * uBar);
      barD = ((1 - uBar * uBar) * Math.exp(-Math.abs(by) / minor) * sheet(z, hz + 0.5 * lobe)) / (2.666667 * major * minor);
    }
    return {
      old: spec[4]! * thickD + spec[3]! * outerD + spec[6]! * innerD + spec[2]! * barD,
      young: spec[5]! * young5 + spec[7]! * young7,
    };
  };

  let j = spec[0]! * bulgeD + spec[1]! * haloD;
  if (!twin.cgHas(sys)) {
    const d = discStars(p);
    return (j + d.old + d.young) * lw ** 3;
  }
  const c = twin.cgRead(sys, p);
  const f = twin.tree.carried?.[sys]!;
  const gasKey = (f.starsStay ? -1 : 1) / Math.max(f.given, 1e-30);
  if (c.gas > 0) j += (spec[5]! + spec[7]!) * (c.gas * Math.abs(gasKey));
  if (gasKey < 0) {
    j += discStars(p).old;
    if (c.one > 0) j += discStars(c.at).young * (c.one * c.thin);
    return j * lw ** 3;
  }
  if (c.stars > 0) j += (spec[2]! + spec[3]! + spec[4]! + spec[6]!) * c.stars;
  if (c.one > 0) {
    const s = discStars(c.at);
    const births = f.born ? 1 : Math.min(8, Math.max(0.02, c.thin)) ** 0.4;
    j += (s.old * c.still + s.young * births * c.one) * c.thin;
  }
  return j * lw ** 3;
}
