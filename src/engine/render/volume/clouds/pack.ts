import type { RawPages } from './reserve';
import { eastNorth as frameAt } from '../../../../core/physics/frames/stand';
// source: cloud/planet-clouds-4 views.rs, render.rs, clouds.rs, grow.rs, fog.rs, relief.rs, sunvol.rs; km
import { smoothstep01 } from '../../../../core/math/smooth';
import { add, dot, len, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { broken } from '../../../../core/result';
import type { VolumeOffset } from '../march/layout';
import { packHalf2 } from '../march/half';
import { pageBlocks } from './page-blocks';
import { voxSlot } from './voxels.twin';
import {
  VOLUME_FLAG_AIR_COUPLED,
  VOLUME_FLAG_MULTI_SCATTER,
  VOLUME_FLAG_PORTED_SKY,
  VOLUME_FLAG_SEA_SURFACE,
  VOLUME_FLAG_SELF_SHADOW,
  VOLUME_FLAG_SPHERE_GROUND,
  VOLUME_FLAG_SUN_DISC,
  type VolumeBoundRecord,
  type VolumeLampRecord,
  type VolumeLightGridRecord,
} from '../march';

export const CLOUD_CONFIG_VEC4S = 148;
export const CLOUD_CONFIG_WORDS = CLOUD_CONFIG_VEC4S * 4;
export const pageSlot = (index: number) => 8 + 5 * index;
export const CLOUD_PAGE_MAX = 2;
export const CLOUD_VOX_MAX = 4;
export const CLOUD_VOL_MAX = 2;

export interface CloudPageInput {
  readonly c: Vector3;
  readonly halfKm: number;
  readonly size: number;
  readonly words: Uint32Array;
  readonly blockSide?: number;
  readonly spans: Float32Array;
}

export interface CloudVoxInput {
  readonly c: Vector3;
  readonly halfKm: number;
  readonly nx: number;
  readonly nz: number;
  readonly cellKm: number;
  readonly rawPairs: Float32Array;
  readonly foot: Float32Array;
  readonly dense?: true;
}

export interface CloudFogInput {
  readonly nx: number;
  readonly nb: number;
  readonly q: number;
  readonly day: number;
  readonly steam: number;
  readonly k: number;
  readonly clock: number;
  readonly wind: readonly [number, number];
  readonly d: Float32Array;
  readonly span: Float32Array;
  readonly sun: Float32Array;
}

export interface CloudReliefInput {
  readonly c: Vector3;
  readonly halfKm: number;
  readonly nx: number;
  readonly hiKm: number;
  readonly h: Float32Array;
  readonly mat: Float32Array;
  readonly top: readonly Float32Array[];
  readonly shade?: Float32Array;
}

export interface CloudVolInput {
  readonly c: Vector3;
  readonly halfKm: number;
  readonly nx: number;
  readonly nz: number;
  readonly topKm: number;
  readonly depths: Float32Array;
}

export interface CloudSurfInput {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;
}

// source: puffs.wgsl puff_read: where the chord of a trail starts, its way, the length of its bins, then the words of its bins and births
export interface CloudPuffInput {
  readonly start: Vector3; readonly along: Vector3; readonly binKm: number; readonly bins: number;
  readonly rowsAt: number; readonly cellKm: number; readonly albedo: readonly [number, number, number, number]; readonly fields: Float32Array;
}

export interface CloudSkyInput {
  readonly radiusKm: number;
  readonly topKm: number;
  readonly hours: number;
  readonly eyeDir: Vector3;
  readonly eyeBodyKm?: Vector3;
  readonly flowKmH: Vector3;
  readonly starDir: Vector3;
  readonly quality?: number;
  readonly lean?: boolean;
  readonly drawClouds?: boolean;
  readonly shafts?: boolean;
  readonly billowSide?: number;
  readonly sheets: readonly CloudPageInput[];
  readonly billows: Float32Array;
  readonly isHalved?: true;
  readonly vox?: readonly CloudVoxInput[];
  readonly fog?: CloudFogInput;
  readonly relief?: CloudReliefInput;
  readonly vols?: readonly CloudVolInput[];
  readonly surf?: CloudSurfInput;
  readonly puffs?: CloudPuffInput;
}

export interface CloudVolumeSceneOptions {
  readonly lamps: readonly VolumeLampRecord[];
  readonly lightGrid?: VolumeLightGridRecord;
  readonly airData?: Float32Array;
  readonly seaSurface?: boolean;
  readonly sunDisc?: boolean;
  readonly sphereGround?: boolean;
}

export interface CloudSkyBoundInput extends CloudVolumeSceneOptions {
  readonly sky: CloudSkyInput;
  readonly leastM: Vector3;
  readonly sizeM: Vector3;
  readonly up: Vector3;
  readonly minStepM?: number;
  readonly maxSteps?: number;
  readonly maxExtinctionPerM?: number;
}

export interface CloudPackedSkyBuffers {
  readonly config: Float32Array;
  readonly offsets: readonly VolumeOffset[];
  readonly pages: Float32Array;
  readonly billows: Float32Array;
  readonly voxWords: Float32Array;
  readonly fields: Float32Array;
  readonly sheetCount: number;
  readonly voxCount: number;
  readonly hasFog: boolean;
  readonly hasRelief: boolean;
  readonly hasSurf: boolean;
}

function wrap16(x: number): number {
  return x - 16 * Math.floor(x / 16);
}

function align4(n: number): number {
  return Math.max(4, Math.ceil(n / 4) * 4);
}

const halved = new WeakMap<Float32Array, Float32Array>();
export function inHalves(billows: Float32Array): Float32Array {
  const before = halved.get(billows);
  if (before) return before;
  const words = new Uint32Array(Math.max(4, billows.length / 2));
  for (let i = 0; i < billows.length / 2; i++) words[i] = packHalf2(billows[2 * i]!, billows[2 * i + 1]!);
  const packed = new Float32Array(words.buffer);
  halved.set(billows, packed);
  return packed;
}

export function packSkyBuffers(input: CloudSkyInput, raw?: RawPages): CloudPackedSkyBuffers {
  if (input.sheets.length > CLOUD_PAGE_MAX) broken(`Pack holds at most ${CLOUD_PAGE_MAX} cloud pages`);
  const voxList = input.vox ?? [];
  if (voxList.length > CLOUD_VOX_MAX) broken(`Pack holds at most ${CLOUD_VOX_MAX} voxel blocks`);
  const volList = input.vols ?? [];
  if (volList.length > CLOUD_VOL_MAX) broken(`Pack holds at most ${CLOUD_VOL_MAX} star-depth volumes`);

  const R = input.radiusKm;
  const Z = unit(input.eyeDir);
  const [E, N] = frameAt(Z);
  const on = (v: Vector3): Vector3 => [dot(v, E), dot(v, N), dot(v, Z)];
  const gone = input.hours - 48;
  const bodyOrigin: Vector3 = scale(Z, R);

  const pages = pageBlocks(input.sheets);

  let voxWordTotal = 0;
  for (const v of voxList) voxWordTotal += v.rawPairs.length / 2;
  const voxU32 = new Uint32Array(align4(voxWordTotal));
  const voxOffsets: number[] = [];
  let voxPos = 0;
  for (const v of voxList) {
    voxOffsets.push(voxPos);
    const count = v.rawPairs.length / 2;
    for (let i = 0; i < count; i++) {
      voxU32[voxPos + i] = packHalf2(v.rawPairs[i * 2]!, v.rawPairs[i * 2 + 1]!);
    }
    voxPos += count;
  }

  let sunHalfTotal = 0;
  for (const v of volList) sunHalfTotal += v.depths.length;
  const sunWordLen = Math.ceil(sunHalfTotal / 2);

  const { puffs } = input;
  let fieldLen = puffs?.fields.length ?? 0;
  const spanOffsets: number[] = [];
  for (const sh of input.sheets) {
    spanOffsets.push(fieldLen);
    fieldLen += sh.spans.length;
  }
  const footOffsets: number[] = [];
  for (const v of voxList) {
    footOffsets.push(fieldLen);
    fieldLen += v.foot.length;
  }
  const fogDOff = fieldLen;
  if (input.fog) fieldLen += input.fog.d.length;
  const fogSpanOff = fieldLen;
  if (input.fog) fieldLen += input.fog.span.length;
  const fogSunOff = fieldLen;
  if (input.fog) fieldLen += input.fog.sun.length;
  const relHOff = fieldLen;
  if (input.relief) fieldLen += input.relief.h.length;
  const relMatOff = fieldLen;
  if (input.relief) fieldLen += input.relief.mat.length;
  const relTopOff = fieldLen;
  const relTopLevelOffs: number[] = [];
  const relTopLevelWidths: number[] = [];
  if (input.relief) {
    let sub = 0;
    let m = input.relief.nx;
    for (const lv of input.relief.top) {
      relTopLevelOffs.push(sub);
      m = Math.ceil(m / 2);
      relTopLevelWidths.push(m);
      sub += lv.length;
    }
    fieldLen += sub;
  }
  const relShadeOff = fieldLen;
  if (input.relief?.shade) fieldLen += input.relief.shade.length;
  const surfOff = fieldLen;
  if (input.surf) fieldLen += input.surf.data.length;
  const sunWordsOff = fieldLen;
  fieldLen += sunWordLen;

  const fields = new Float32Array(align4(fieldLen));
  if (puffs) fields.set(puffs.fields);
  const fieldsU32 = new Uint32Array(fields.buffer);
  for (let i = 0; i < input.sheets.length; i++) fields.set(input.sheets[i]!.spans, spanOffsets[i]!);
  for (let i = 0; i < voxList.length; i++) fields.set(voxList[i]!.foot, footOffsets[i]!);
  if (input.fog) {
    fields.set(input.fog.d, fogDOff);
    fields.set(input.fog.span, fogSpanOff);
    fields.set(input.fog.sun, fogSunOff);
  }
  if (input.relief) {
    fields.set(input.relief.h, relHOff);
    fields.set(input.relief.mat, relMatOff);
    for (let i = 0; i < input.relief.top.length; i++) {
      fields.set(input.relief.top[i]!, relTopOff + relTopLevelOffs[i]!);
    }
    if (input.relief.shade) fields.set(input.relief.shade, relShadeOff);
  }
  if (input.surf) fields.set(input.surf.data, surfOff);

  const volOffsets: number[] = [];
  let sunPos = 0;
  for (const v of volList) {
    volOffsets.push(sunPos);
    for (let i = 0; i < v.depths.length; i++) {
      const idx = sunPos + i;
      const clamped = Math.min(v.depths[i]!, 6e4);
      const half = packHalf2(clamped, 0) & 0xffff;
      const wordIdx = sunWordsOff + (idx >> 1);
      if ((idx & 1) === 0) fieldsU32[wordIdx] = half;
      else fieldsU32[wordIdx] = (fieldsU32[wordIdx]! | (half << 16)) >>> 0;
    }
    sunPos += v.depths.length;
  }

  const offsets: VolumeOffset[] = [];
  const config = new Float32Array(CLOUD_CONFIG_WORDS);
  const u = new Uint32Array(config.buffer);
  const iv = new Int32Array(config.buffer);
  const v4 = (slot: number, x: number, y: number, z: number, w: number) => {
    const at = slot * 4;
    config[at] = x; config[at + 1] = y; config[at + 2] = z; config[at + 3] = w;
  };
  const u4 = (slot: number, x: number, y: number, z: number, w: number, buffers?: number[]) => {
    const at = slot * 4;
    buffers?.forEach((buffer, i) => {
      if (buffer) offsets.push({ word: at + i, buffer, wordsPerUnit: buffer === 2 ? 2 : 1 });
    });
    u[at] = x >>> 0; u[at + 1] = y >>> 0; u[at + 2] = z >>> 0; u[at + 3] = w >>> 0;
  };
  const i4 = (slot: number, x: number, y: number, z: number, w: number) => {
    const at = slot * 4;
    iv[at] = x | 0; iv[at + 1] = y | 0; iv[at + 2] = z | 0; iv[at + 3] = w | 0;
  };

  const billowSide = input.billowSide ?? Math.max(4, Math.round(Math.cbrt(Math.max(4, input.billows.length / 4))));
  v4(0, R, input.topKm, gone, input.quality ?? 1);
  u4(1, input.sheets.length, voxList.length + Number(!!puffs), volList.length, raw?.firstDepth ?? sunWordsOff, [0, 0, 0, raw ? 1 : 4]);
  u4(2, input.lean === false ? 0 : 1, input.drawClouds === false ? 0 : 1, input.shafts ? 1 : 0, 0, [0, 0, 0, 2]);
  v4(3, E[0], E[1], E[2], 0);
  v4(4, N[0], N[1], N[2], 0);
  v4(5, Z[0], Z[1], Z[2], 0);
  v4(6, bodyOrigin[0], bodyOrigin[1], bodyOrigin[2], 0);
  u[6 * 4 + 3] = billowSide >>> 0;
  if (input.eyeBodyKm) {
    const eyeLocal = on(add(input.eyeBodyKm, bodyOrigin, -1));
    v4(7, eyeLocal[0], eyeLocal[1], eyeLocal[2], len(input.eyeBodyKm) - R);
  } else {
    v4(7, 0, 0, 1e9, 0);
  }

  let pageWordCursor = 0;
  for (let i = 0; i < input.sheets.length; i++) {
    const sh = input.sheets[i]!;
    const [se, sn] = frameAt(sh.c);
    const base = pageSlot(i);
    const ce = on(sh.c), ee = on(se), ne = on(sn);
    v4(base, ce[0], ce[1], ce[2], dot(sh.c, Z) * R);
    v4(base + 1, ee[0], ee[1], ee[2], dot(se, Z) * R);
    v4(base + 2, ne[0], ne[1], ne[2], dot(sn, Z) * R);
    v4(base + 3, (2 * sh.halfKm) / sh.size, sh.size * 0.5, 0, 0);
    u4(base + 4, raw?.pages[i]?.firstWord ?? pageWordCursor, raw?.pages[i]?.firstSpan ?? spanOffsets[i]!, sh.size, pages.side, [1, raw ? 1 : 4]);
    pageWordCursor += sh.words.length;
  }

  const puffBase: Vector3 = [
    bodyOrigin[0] - input.flowKmH[0] * gone - 3.6 * gone * Z[0],
    bodyOrigin[1] - input.flowKmH[1] * gone - 3.6 * gone * Z[1],
    bodyOrigin[2] - input.flowKmH[2] * gone - 3.6 * gone * Z[2],
  ];
  const iceBase: Vector3 = [
    bodyOrigin[0] - input.flowKmH[0] * gone,
    bodyOrigin[1] - input.flowKmH[1] * gone,
    bodyOrigin[2] - input.flowKmH[2] * gone,
  ];
  for (let i = 0, l = 3.4; i < 8; i++, l /= 2.05) {
    v4(
      18 + i,
      wrap16((0.8 * puffBase[0] + 0.6 * puffBase[1]) / l + 5.1 * i),
      wrap16((0.8 * puffBase[1] - 0.6 * puffBase[0]) / l),
      wrap16(puffBase[2] / l - 3.3 * i),
      1 / l,
    );
  }
  for (let i = 0, l = 5.2; i < 4; i++, l /= 2.1) {
    v4(
      26 + i,
      wrap16(iceBase[0] / l + 3.7 * i),
      wrap16(iceBase[1] / l),
      wrap16(iceBase[2] / l),
      1 / l,
    );
  }

  const voxFlow: Vector3 = scale(input.flowKmH, gone);
  const voxOrigin: Vector3 = add(bodyOrigin, voxFlow, -1);
  const wisps = (base: number, cellKm: number) => {
    for (let o = 0, l = 3.4 * cellKm; o < 7; o++, l /= 2.05) {
      const g = 1 / l;
      v4(
        base + 5 + o,
        wrap16((0.8 * voxOrigin[0] + 0.6 * voxOrigin[1]) * g + 5.1 * o),
        wrap16((0.8 * voxOrigin[1] - 0.6 * voxOrigin[0]) * g),
        wrap16(voxOrigin[2] * g - 3.3 * o),
        g,
      );
    }
  };
  if (puffs) {
    const base = voxSlot(0, voxList.length), { start, along, binKm, cellKm, albedo } = puffs;
    v4(base, ...start, 0);
    v4(base + 1, ...along, binKm);
    u4(base + 2, 0, puffs.bins, 0, puffs.rowsAt, [4, 0, 0, 4]);
    v4(base + 3, cellKm, 0, input.topKm, 2);
    v4(base + 4, ...albedo);
    // source: puffs.wgsl LUMP_KM, its largest form
    wisps(base, 0.1 / 3.4);
  }
  for (let i = 0; i < voxList.length; i++) {
    const v = voxList[i]!;
    const [ve, vn] = frameAt(v.c);
    const base = voxSlot(0, i);
    const ce = on(v.c), ee = on(ve), ne = on(vn);
    v4(base, ce[0], ce[1], ce[2], dot(v.c, Z) * R);
    v4(base + 1, ee[0], ee[1], ee[2], dot(ve, Z) * R);
    v4(base + 2, ne[0], ne[1], ne[2], dot(vn, Z) * R);
    v4(base + 3, v.cellKm, v.halfKm, (v.nz - 1) * v.cellKm, Number(!!v.dense));
    u4(base + 4, voxOffsets[i]!, footOffsets[i]!, v.nx, v.nz, [3, 4]);
    wisps(base, v.cellKm);
  }

  const hasFog = Boolean(input.fog && input.relief);
  if (input.fog && input.relief) {
    const fg = input.fog;
    const [re, rn] = frameAt(input.relief.c);
    const ws = Math.hypot(fg.wind[0], fg.wind[1]);
    const dir: Vector3 = ws > 0.3
      ? unit(add(scale(re, fg.wind[0]), rn, fg.wind[1]))
      : re;
    const smW = smoothstep01(0.5, 4.0, ws);
    const along0 = dot(bodyOrigin, dir);
    const bPos = add(bodyOrigin, dir, along0 * 0.35 * smW);
    const bNeg = add(bodyOrigin, dir, along0 * -0.45 * smW);
    u4(54, fg.nx, fg.nb, fg.q, 1);
    u4(55, fogDOff, fogSpanOff, fogSunOff, 0, [4, 4, 4]);
    v4(56, fg.day, fg.steam, fg.k, fg.clock);
    v4(57, fg.wind[0], fg.wind[1], 0, 0);
    v4(58, re[0], re[1], re[2], 0);
    v4(59, rn[0], rn[1], rn[2], 0);
    v4(60, dir[0], dir[1], dir[2], 0);
    for (let o = 0, s = 1.1; o < 9; o++, s /= 2.1) {
      v4(
        61 + o,
        wrap16((0.8 * bPos[0] + 0.6 * bPos[1]) / s + 7.3 * o),
        wrap16((0.8 * bPos[1] - 0.6 * bPos[0]) / s),
        wrap16(bPos[2] / s + 3.1 * o),
        1 / s,
      );
      v4(
        70 + o,
        wrap16((0.8 * bNeg[0] + 0.6 * bNeg[1]) / s + 7.3 * o),
        wrap16((0.8 * bNeg[1] - 0.6 * bNeg[0]) / s),
        wrap16(bNeg[2] / s + 3.1 * o),
        1 / s,
      );
    }
    const steamH = 0.0022 * Math.max(fg.steam - 3.0, 0.0);
    if (steamH > 0) {
      const sb = add(bodyOrigin, dir, -0.55 * along0);
      const c = steamH * 2.6;
      v4(79, wrap16(sb[0] / c), wrap16(sb[1] / c), wrap16((sb[2] / c) * 0.5), 1 / c);
      for (let i = 0, x = c * 0.4; i < 4; i++, x *= 0.45) {
        v4(80 + i, wrap16(sb[0] / x), wrap16(sb[1] / x + 0.3), wrap16(sb[2] / x), 1 / x);
      }
    }
  }

  const hasRelief = Boolean(input.relief);
  if (input.relief) {
    const rel = input.relief;
    const [re, rn] = frameAt(rel.c);
    const cell = (2 * rel.halfKm) / rel.nx;
    const ce = on(rel.c), ee = on(re), ne = on(rn);
    v4(84, ce[0], ce[1], ce[2], dot(rel.c, Z) * R);
    v4(85, ee[0], ee[1], ee[2], dot(re, Z) * R);
    v4(86, ne[0], ne[1], ne[2], dot(rn, Z) * R);
    v4(87, re[0], re[1], re[2], 0);
    v4(88, rn[0], rn[1], rn[2], 0);
    v4(89, cell, rel.halfKm, rel.hiKm, 0);
    u4(90, rel.nx, 1, rel.shade ? 1 : 0, rel.top.length);
    u4(91, relHOff, relMatOff, relTopOff, relShadeOff, [4, 4, 4, 4]);
    u4(92, relTopLevelOffs[0] ?? 0, relTopLevelOffs[1] ?? 0, relTopLevelOffs[2] ?? 0, relTopLevelOffs[3] ?? 0);
    u4(93, relTopLevelOffs[4] ?? 0, relTopLevelOffs[5] ?? 0, relTopLevelOffs[6] ?? 0, 0);
    u4(94, relTopLevelWidths[0] ?? 1, relTopLevelWidths[1] ?? 1, relTopLevelWidths[2] ?? 1, relTopLevelWidths[3] ?? 1);
    u4(95, relTopLevelWidths[4] ?? 1, relTopLevelWidths[5] ?? 1, relTopLevelWidths[6] ?? 1, 0);
    for (let i = 0, sc = cell * 2.2; i < 8; i++, sc /= 2.03) {
      const qx = bodyOrigin[0] / sc + 17.3 * i;
      const qy = bodyOrigin[1] / sc - 9.1 * i;
      const qz = bodyOrigin[2] / sc + 4.7 * i;
      const ix = Math.floor(qx), iy = Math.floor(qy), iz = Math.floor(qz);
      i4(96 + i, ix, iy, iz, 0);
      v4(104 + i, qx - ix, qy - iy, qz - iz, 0);
    }
  }

  for (let i = 0; i < volList.length; i++) {
    const v = volList[i]!;
    const [ve, vn] = frameAt(v.c);
    const base = 112 + i * 5;
    const ee = on(ve), ne = on(vn), ce = on(v.c);
    v4(base, ee[0], ee[1], ee[2], dot(ve, Z) * R);
    v4(base + 1, ne[0], ne[1], ne[2], dot(vn, Z) * R);
    v4(base + 2, ce[0], ce[1], ce[2], dot(v.c, Z) * R);
    v4(base + 3, (2 * v.halfKm) / v.nx, v.nx * 0.5, v.topKm, 0);
    u4(base + 4, raw?.depthOffsets[i] ?? volOffsets[i]!, v.nx, v.nz, 0);
  }

  const hasSurf = Boolean(input.surf);
  if (input.surf) {
    u4(122, input.surf.width, input.surf.height, surfOff, 1, [0, 0, 4]);
  } else {
    u4(122, 0, 0, 0, 0);
  }

  const starEye = on(unit(input.starDir));
  v4(123, starEye[0], starEye[1], starEye[2], 0);

  return {
    config, offsets,
    pages: new Float32Array(pages.words.buffer),
    billows: input.isHalved ? input.billows : inHalves(input.billows),
    voxWords: new Float32Array(voxU32.buffer),
    fields,
    sheetCount: input.sheets.length,
    voxCount: voxList.length + Number(!!puffs),
    hasFog,
    hasRelief,
    hasSurf,
  };
}

export function skyVolumeFlags(input: {
  readonly airData?: Float32Array;
  readonly seaSurface?: boolean;
  readonly sunDisc?: boolean;
  readonly sphereGround?: boolean;
}, portedSky: boolean): number {
  return (portedSky ? VOLUME_FLAG_PORTED_SKY : 0) | VOLUME_FLAG_SELF_SHADOW | VOLUME_FLAG_MULTI_SCATTER
    | (input.sphereGround === false ? 0 : VOLUME_FLAG_SPHERE_GROUND)
    | (input.airData !== undefined ? VOLUME_FLAG_AIR_COUPLED : 0)
    | (input.seaSurface ? VOLUME_FLAG_SEA_SURFACE : 0)
    | (input.sunDisc ? VOLUME_FLAG_SUN_DISC : 0);
}

export function packSkyVolumeBound(input: CloudSkyBoundInput, raw?: RawPages): VolumeBoundRecord {
  const packed = packSkyBuffers(input.sky, raw);
  const flags = skyVolumeFlags(input, true);

  return {
    leastM: input.leastM,
    sizeM: input.sizeM,
    maxExtinctionPerM: input.maxExtinctionPerM ?? 0.14,
    maxEmissionPerM: 0,
    minStepM: input.minStepM ?? 20,
    up: input.up,
    surfaceM: input.sky.radiusKm * 1000,
    recordFirst: 0,
    recordCount: 1,
    lamps: input.lamps,
    lightGrid: input.lightGrid,
    airData: input.airData,
    flags,
    maxSteps: input.maxSteps ?? 4000,
    extras: [packed.config, packed.pages, packed.billows, packed.voxWords, packed.fields],
    offsets: packed.offsets,
  };
}
