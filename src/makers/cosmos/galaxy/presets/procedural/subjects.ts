import { VolumeKind } from '../../types';
import { metaArchetype, metaComponent } from '../../types';
import { DUST_RD_RATIO, SCENE_RD } from '../../../../../core/physics/dynamics/units';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_FGSTARS } from '../../../../../universe/stream/names';
import { unevenAt } from '../../physics/gas/flow/uneven';
import { type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { type ObRootDonorCapture } from '../../subsystems/stars/star-clusters';
import { SplatBufferWriter } from '../../subsystems/writer';
import { Word, RADIATIVE_SPLAT_3D_FLOATS, SPLAT_RESIDUAL_FLOATS, SplatArchetype, SplatComponent, type ProceduralGalaxyParams } from '../../types';
import { type GeneratedSplatBuffers, type GalaxyEmitOverrides } from './index';
import { withLight } from './light';

export function unevenPoints(ctx: GalaxyStructureContext, writer: SplatBufferWriter): void {
  const t = ctx.uneven!, place = (c: { x: number; y: number; z: number }) => { const u = unevenAt(t, c.x, c.y); return { ...u, x: c.x + u.shift[0], y: c.y + u.shift[1], z: c.z + u.height }; };
  const before = new Map<number, [number, number]>(), moved: [number, number, number][] = [];
  for (let i = 0; i < writer.count; i++) {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS, meta = writer.words[o + Word.meta]!, part = metaComponent(meta), kind = metaArchetype(meta);
    if (part === SplatComponent.BULGE || part === SplatComponent.HALO || part === SplatComponent.FOREGROUND_STAR) continue;
    const u = place({ x: writer.buf[o]!, y: writer.buf[o + 1]!, z: writer.buf[o + 2]! });
    writer.buf[o] = u.x; writer.buf[o + 1] = u.y;
    if (part !== SplatComponent.CLUMP || kind === VolumeKind.STELLAR) continue;
    writer.buf[o + 2] = u.z;
    const x = writer.buf[o + Word.log_amp]!, light = x > 20 ? x : Math.log1p(Math.exp(x)), sum = before.get(kind) ?? [0, 0];
    sum[0] += light; sum[1] += light * u.births; before.set(kind, sum); moved.push([o, kind, light * u.births]);
  }
  for (const [o, kind, light] of moved) {
    const [was, now] = before.get(kind)!, l = light * (now ? was / now : 1);
    writer.buf[o + Word.log_amp] = l > 20 ? l : Math.log(Math.expm1(Math.max(l, 1e-9)));
  }
  for (const rows of [ctx.young]) if (rows) {
    const sum = [0, 0];
    for (let i = 0; i < rows.length; i += 5) {
      const u = place({ x: rows[i]!, y: rows[i + 1]!, z: 0 });
      rows[i] = u.x;
      rows[i + 1] = u.y;
      for (const c of [0, 1]) sum[c]! += rows[i + 3 + c]! *= u.births;
    }
    for (let i = 0; i < rows.length; i += 5) for (const c of [0, 1]) rows[i + 3 + c]! /= sum[c] || 1;
  }
  const all = ctx.hii?.clusters ?? [], q = all.reduce((s, c) => s + c.q, 0), kept = all.map(c => {
    const u = place({ x: c.centre[0], y: c.centre[1], z: c.centre[2] });
    return u;
  }), sumQ = all.reduce((s, c, i) => s + c.q * kept[i]!.births, 0);
  const mass = all.reduce((s, c) => s + c.massMsun, 0), sumM = all.reduce((s, c, i) => s + c.massMsun * kept[i]!.births, 0), gathers = new Set<object>();
  all.forEach((c, i) => {
    const u = kept[i]!, k = u.births * (sumQ ? q / sumQ : 1), m = u.births * (sumM ? mass / sumM : 1), d = [u.x - c.centre[0], u.y - c.centre[1], u.z - c.centre[2]] as const;
    c.centre = [u.x, u.y, u.z]; c.cloudAt = [c.cloudAt[0] + d[0], c.cloudAt[1] + d[1], c.cloudAt[2] + d[2]];
    c.q *= k; c.massMsun *= m;
    for (const other of c.others) { other.centre = [other.centre[0] + d[0], other.centre[1] + d[1], other.centre[2] + d[2]]; other.massMsun *= m; }
    if (c.gather && !gathers.has(c.gather)) { gathers.add(c.gather); c.gather.at = [c.gather.at[0] + d[0], c.gather.at[1] + d[1], c.gather.at[2] + d[2]]; }
  });
  for (const s of ctx.remnants?.shells ?? []) { const u = place({ x: s.centre[0], y: s.centre[1], z: s.centre[2] }); s.centre = [u.x, u.y, u.z]; }
  for (const a of ctx.anchors) if (a.kind) Object.assign(a, (({ x, y, z }) => ({ x, y, z }))(place(a)));
}

export function starSubject(
  params: ProceduralGalaxyParams,
  ctx: GalaxyStructureContext,
  seed: number,
  subj: 'star' | 'artefact',
  donorCapture?: ObRootDonorCapture,
): GeneratedSplatBuffers {
  const nStars = subj === 'star' ? 9 : 4;
  const writer = new SplatBufferWriter(nStars);
  const bright = Math.min(Math.max(params.starSubjectBright ?? 0.9, 0.1), 1.5);
  const lumScale = (params.intrinsicLum1e6LsunR / 18000) * 1850 * bright;
  if (subj === 'star') {
    writer.emit({
      x: 0,
      y: 0,
      z: 1.25,
      sx: 0.001,
      sy: 0.001,
      sz: 0.001,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      lum1e6Lsun: lumScale,
      u0: 9.58,
      u1: 0.0,
      tauV0: 0,
      microDetail: 0,
      dustOrNeb: 0,
      clsId: 4,
      component: SplatComponent.FOREGROUND_STAR,
      archetype: SplatArchetype.POINT_STAR,
      isForegroundStar: true,
      seedId: 310000,
    });
  }
  const nCompStars = subj === 'star' ? 8 : 4;
  for (let k = 0; k < nCompStars; k++) {
    const x = (randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 0) - 0.5) * 4.8;
    const y = (randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 1) - 0.5) * 4.8;
    const z = (randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 2) - 0.5) * 4.8;
    const uL = randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 3);
    const uA = randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 4);
    writer.emit({
      x,
      y,
      z,
      sx: 0.001,
      sy: 0.001,
      sz: 0.001,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      lum1e6Lsun: (params.intrinsicLum1e6LsunR / 18000) * (12 + 65 * Math.pow(uL, 2.6)),
      u0: uA > 0.92 ? 8.85 + 0.35 * uA : 9.42 + 0.68 * uA,
      u1: -0.08,
      tauV0: 0,
      microDetail: 0,
      dustOrNeb: 0,
      clsId: 4,
      component: SplatComponent.FOREGROUND_STAR,
      archetype: SplatArchetype.POINT_STAR,
      isForegroundStar: true,
      seedId: 310100 + k,
    });
  }
  withLight(ctx);
  const cnt = writer.count;
  return {
    ...(donorCapture ? { obRootDonors: donorCapture.records } : {}),
    splats: writer.buf.subarray(0, cnt * RADIATIVE_SPLAT_3D_FLOATS) as Float32Array<ArrayBuffer>,
    residuals: new Float32Array(new ArrayBuffer(cnt * SPLAT_RESIDUAL_FLOATS * 4)),
    count: cnt,
    structureCtx: ctx,
    resolvedStarLum1e6LsunR: 0,
    mappedLineLum1e6LsunR: 0,
    mappedStarLum1e6LsunR: 0,
    absorbedBol1e6Lsun: 0,
    emittedIr1e6Lsun: 0,
    dustColumnBudget: 0,
    hRDust: DUST_RD_RATIO * SCENE_RD,
    hZDust: 0.04,
    ringREff: 1.0,
  };
}

export function foregroundStars(
  params: ProceduralGalaxyParams, overrides: GalaxyEmitOverrides, nFgActual: number, seed: number, writer: SplatBufferWriter,
): void {
  const foregroundScale = (overrides.foregroundLum1e6LsunR ?? params.intrinsicLum1e6LsunR) / 18000;
  if (nFgActual > 0) {
    const fgLumBase = foregroundScale * 165;
    for (let k = 0; k < nFgActual; k++) {
      const x = (randF32(seed, STREAM_PHOTO_FGSTARS, k, 0) - 0.5) * 5.2;
      const y = (randF32(seed, STREAM_PHOTO_FGSTARS, k, 1) - 0.5) * 5.2;
      const z = (randF32(seed, STREAM_PHOTO_FGSTARS, k, 2) - 0.5) * 1.2;
      const uLum = randF32(seed, STREAM_PHOTO_FGSTARS, k, 3);
      const uAge = randF32(seed, STREAM_PHOTO_FGSTARS, k, 4);
      writer.emit({
        x,
        y,
        z,
        sx: 0.002,
        sy: 0.002,
        sz: 0.002,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        lum1e6Lsun: fgLumBase * (0.35 + 2.4 * Math.pow(uLum, 2.2)),
        u0: uAge > 0.92 ? 8.75 + 0.45 * uAge : 9.38 + 0.72 * uAge,
        u1: 0.0,
        tauV0: 0,
        microDetail: 0,
        dustOrNeb: 0,
        clsId: 4,
        component: SplatComponent.FOREGROUND_STAR,
        archetype: SplatArchetype.POINT_STAR,
        isForegroundStar: true,
        seedId: 300000 + k,
      });
    }
  }
}
