import { each } from '../../../core/math/geometry/components';
import { len, sub, unit } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import { discArea } from '../camera/meter/subject';
import type { FlatView } from '../debug-picture/view';
import type { Bounds, LightScene, Projection, RingGiver } from './contract';
import { RING_MOONS, ringAxes } from './ring';
import { bounds, frameSight } from './projection';
import { projectCameraBox, projectCameraPoints } from './reference';

export const RADIANCE_PIXEL_BYTES = 48;
export const METER_WORDS = 260;

export const PRIM_KIND = {
  surfaceHit: 0,
  volumeBox: 1,
  volumeSphere: 2,
  volumeSlab: 3,
  point: 4,
  cloud: 5,
  atmosphere: 6,
  surfaceSphere: 7,
  surfaceTriangle: 8,
  ring: 9,
} as const;

export interface PackedLightScene {
  readonly width: number;
  readonly height: number;
  readonly focalPx: number;
  readonly tilePx: number;
  readonly tilesX: number;
  readonly tilesY: number;
  readonly tileCount: number;
  readonly lampCount: number;
  readonly primitiveCount: number;
  readonly hasSurfaceHits: boolean;
  readonly hasOpaque: boolean;
  readonly farRadianceWm2Sr: readonly [number, number, number];
  readonly views: Float32Array<ArrayBuffer>;
  readonly tileData: Uint32Array<ArrayBuffer>;
  readonly primitives: Float32Array<ArrayBuffer>;
  readonly cloudLayers: Float32Array<ArrayBuffer>;
  readonly cloudDensity: Float32Array<ArrayBuffer>;
  readonly surfaceHits: Float32Array<ArrayBuffer>;
  readonly tileWork: Uint32Array;
}

const f32BitsBuf = new Float32Array(1);
const u32BitsBuf = new Uint32Array(f32BitsBuf.buffer);
function u32AsF32(value: number): number {
  u32BitsBuf[0] = value >>> 0;
  return f32BitsBuf[0]!;
}

function packU16Pair(lo: number, hi: number): number {
  return ((hi & 0xffff) << 16) | (lo & 0xffff);
}

function defaultViewRows({ width, height, focalPx }: Projection): Float32Array<ArrayBuffer> {
  const rows = new Float32Array(24);
  rows[3] = 2 / width;
  rows[7] = -2 / height;
  rows[8] = 1;
  rows[11] = focalPx;
  rows[13] = 1;
  rows[15] = 1;
  rows[18] = -1;
  return rows;
}

function clipBounds(rect: Bounds | undefined, width: number, height: number): { left: number; top: number; right: number; bottom: number } | undefined {
  const left = Math.max(0, Math.floor(rect?.left ?? 0));
  const top = Math.max(0, Math.floor(rect?.top ?? 0));
  const right = Math.min(width, Math.ceil(rect?.right ?? width));
  const bottom = Math.min(height, Math.ceil(rect?.bottom ?? height));
  if (left >= right || top >= bottom) return;
  return { left, top, right, bottom };
}

interface TileItem {
  readonly entry: number;
  readonly nearM: number;
}

/** One ring as the compose shader reads it: its head, its moons, then its tables, from `off` in the primitives. */
function pushRing(prims: number[], ring: RingGiver, emitterId: number): number {
  const off = prims.length >>> 2, { sheet, centreM, pole, sunDir, sunWidth, irradianceWm2 } = ring;
  const [ex, ey] = ringAxes(pole), head = 10 + RING_MOONS;
  const looks = head, means = looks + sheet.looks.length / 4, edge = means + sheet.means.length / 4;
  const push = (a: number, b: number, c: number, d: number) => { prims.push(a, b, c, d); };
  push(centreM[0], centreM[1], centreM[2], sheet.radiusM);
  push(pole[0], pole[1], pole[2], sheet.r0);
  push(sheet.wide, u32AsF32(sheet.across), sheet.tall, sheet.haze);
  push(ex[0], ex[1], ex[2], sunWidth);
  push(ey[0], ey[1], ey[2], u32AsF32(emitterId));
  push(sunDir[0], sunDir[1], sunDir[2], 0);
  push(irradianceWm2[0], irradianceWm2[1], irradianceWm2[2], 0);
  push(sheet.dust[0], sheet.dust[1], sheet.dust[2], 0);
  push(sheet.stonesScale, sheet.stonesLaw.power, sheet.stonesLaw.surge, u32AsF32(Math.min(sheet.moons.length, RING_MOONS)));
  push(u32AsF32(off + looks), u32AsF32(sheet.rungs.first), u32AsF32(sheet.rungs.each), u32AsF32(sheet.rungs.held));
  for (let i = 0; i < RING_MOONS; i++) {
    const moon = sheet.moons[i];
    push(moon?.centre[0] ?? 0, moon?.centre[1] ?? 0, moon?.centre[2] ?? 0, moon?.radius ?? 0);
  }
  for (const table of [sheet.looks, sheet.means, sheet.edge]) for (let i = 0; i < table.length; i++) prims.push(table[i]!);
  prims[off * 4 + 4 * 6 + 3] = u32AsF32(off + means);
  prims[off * 4 + 4 * 7 + 3] = u32AsF32(off + edge);
  return off;
}

export function packLightScene(
  scene: LightScene,
  view: FlatView | undefined,
  limitBytes: number,
  tilePx: number = VT_INTERIOR,
): Answer<PackedLightScene> {
  const { width, height, focalPx } = scene.view;
  if (!(width > 0 && height > 0 && focalPx > 0 && tilePx > 0)) {
    return failed({ kind: 'outside-law', law: 'picture', says: 'Supply positive image dimensions, focal length and tile width.' });
  }
  const radianceBytes = width * height * RADIANCE_PIXEL_BYTES;
  const screenBytes = 4 * (1 + width * height);
  if (Math.max(radianceBytes, screenBytes) > limitBytes) {
    return failed({ kind: 'outside-law', law: 'picture-limit', says: 'Reduce the image size to fit the device storage limit.' });
  }
  const tilesX = Math.ceil(width / tilePx);
  const tilesY = Math.ceil(height / tilePx);
  const tileCount = tilesX * tilesY;
  const buckets: TileItem[][] = Array.from({ length: tileCount }, () => []);
  const singlePtBuckets: TileItem[][] = Array.from({ length: tileCount }, () => []);
  const prims: number[] = [];
  const cloudLayers: number[] = [];
  const cloudDensity: number[] = [];
  let primitiveCount = 0;
  let hasOpaque = !!scene.surfaceHits;

  const pushVec4 = (a: number, b: number, c: number, d: number) => {
    prims.push(a, b, c, d);
  };
  const nextVec4 = () => prims.length >>> 2;

  const bin = (kind: number, offset4: number, rect: Bounds | undefined, nearM: number) => {
    const clipped = clipBounds(rect, width, height);
    if (!clipped) return false;
    const entry = ((kind & 0xf) << 28) | (offset4 & 0x0fffffff);
    const tx0 = Math.floor(clipped.left / tilePx);
    const tx1 = Math.floor((clipped.right - 1) / tilePx);
    const ty0 = Math.floor(clipped.top / tilePx);
    const ty1 = Math.floor((clipped.bottom - 1) / tilePx);
    for (let ty = ty0; ty <= ty1; ty++) {
      const row = ty * tilesX;
      for (let tx = tx0; tx <= tx1; tx++) {
        buckets[row + tx]!.push({ entry, nearM });
      }
    }
    primitiveCount++;
    return true;
  };

  let lampCount = 0;
  for (const lamp of scene.lamps) {
    const emitterId = lamp.emitterId ?? scene.emitterId(lamp.address);
    if (lamp.positionM && lamp.powerW) {
      pushVec4(lamp.positionM[0], lamp.positionM[1], lamp.positionM[2], 0);
      pushVec4(lamp.powerW[0], lamp.powerW[1], lamp.powerW[2], u32AsF32(emitterId));
      lampCount++;
    } else if (lamp.direction && lamp.irradianceWm2) {
      const d = unit(lamp.direction);
      pushVec4(d[0], d[1], d[2], 1);
      pushVec4(lamp.irradianceWm2[0], lamp.irradianceWm2[1], lamp.irradianceWm2[2], u32AsF32(emitterId));
      lampCount++;
    }
  }

  const axisOf = frameSight(view);

  for (const item of scene.surfaces) {
    const { shape, emittedWm2Sr, reflectedWm2Sr, transmission, motionPx } = item;
    if (!transmission.some(t => t > 0)) hasOpaque = true;
    const emitterId = item.emitterId ?? (emittedWm2Sr.some(x => x > 0) ? scene.emitterId(item.address) : 0);
    const hasMotion = motionPx ? 1 : 0;
    const mx = motionPx?.[0] ?? 0, my = motionPx?.[1] ?? 0;
    if (shape.type === 'hit') {
      const clipped = clipBounds(shape.bounds, width, height);
      if (!clipped) continue;
      const off = nextVec4();
      pushVec4(shape.distanceM, mx, my, u32AsF32(emitterId));
      pushVec4(emittedWm2Sr[0], emittedWm2Sr[1], emittedWm2Sr[2], u32AsF32(hasMotion));
      pushVec4(reflectedWm2Sr[0], reflectedWm2Sr[1], reflectedWm2Sr[2], u32AsF32(packU16Pair(clipped.left, clipped.top)));
      pushVec4(transmission[0], transmission[1], transmission[2], u32AsF32(packU16Pair(clipped.right, clipped.bottom)));
      bin(PRIM_KIND.surfaceHit, off, clipped, shape.distanceM);
    } else if (shape.type === 'sphere') {
      const rect = projectCameraBox(scene.view, shape.centreM, shape.radiusM);
      const clipped = clipBounds(rect, width, height);
      if (!clipped) continue;
      const off = nextVec4();
      const sun = shape.sunDir ? unit(shape.sunDir) : [0, 0, 1] as const;
      pushVec4(shape.centreM[0], shape.centreM[1], shape.centreM[2], shape.radiusM);
      pushVec4(emittedWm2Sr[0], emittedWm2Sr[1], emittedWm2Sr[2], u32AsF32(emitterId));
      pushVec4(reflectedWm2Sr[0], reflectedWm2Sr[1], reflectedWm2Sr[2], mx);
      pushVec4(transmission[0], transmission[1], transmission[2], my);
      pushVec4(sun[0], sun[1], sun[2], shape.albedoScale ?? 0);
      bin(PRIM_KIND.surfaceSphere, off, clipped, Math.max(0, len(shape.centreM) - shape.radiusM));
    } else {
      const rect = projectCameraPoints(scene.view, [shape.aM, shape.bM, shape.cM]);
      const clipped = clipBounds(rect, width, height);
      if (!clipped) continue;
      const e1 = sub(shape.bM, shape.aM), e2 = sub(shape.cM, shape.aM);
      const off = nextVec4();
      pushVec4(shape.aM[0], shape.aM[1], shape.aM[2], u32AsF32(emitterId));
      pushVec4(e1[0], e1[1], e1[2], mx);
      pushVec4(e2[0], e2[1], e2[2], my);
      pushVec4(emittedWm2Sr[0], emittedWm2Sr[1], emittedWm2Sr[2], u32AsF32(hasMotion));
      pushVec4(reflectedWm2Sr[0], reflectedWm2Sr[1], reflectedWm2Sr[2], 0);
      pushVec4(transmission[0], transmission[1], transmission[2], 0);
      bin(PRIM_KIND.surfaceTriangle, off, clipped, Math.min(len(shape.aM), len(shape.bM), len(shape.cM)));
    }
  }

  for (const item of scene.volumes) {
    const { shape, emissionWm3Sr, extinctionPerM, scatteringWm3Sr, scatteringPerM, asymmetryG, motionPx } = item;
    const emitterId = item.emitterId ?? (emissionWm3Sr.some(x => x > 0) ? scene.emitterId(item.address) : 0);
    const hasMotion = motionPx ? 1 : 0;
    const mx = motionPx?.[0] ?? 0, my = motionPx?.[1] ?? 0;
    const scat = scatteringPerM ?? [0, 0, 0];
    const g = asymmetryG ?? 0;
    if (shape.type === 'box') {
      const part = axisOf(shape.frame);
      const rect = bounds(scene.view, part, shape.least, shape.edge);
      const clipped = clipBounds(rect, width, height);
      if (!clipped) continue;
      const off = nextVec4();
      const most = shape.most ?? [shape.least[0] + shape.edge, shape.least[1] + shape.edge, shape.least[2] + shape.edge];
      pushVec4(shape.least[0], shape.least[1], shape.least[2], shape.unitM);
      pushVec4(most[0], most[1], most[2], g);
      pushVec4(emissionWm3Sr[0], emissionWm3Sr[1], emissionWm3Sr[2], mx);
      pushVec4(extinctionPerM[0], extinctionPerM[1], extinctionPerM[2], my);
      pushVec4(scatteringWm3Sr[0], scatteringWm3Sr[1], scatteringWm3Sr[2], u32AsF32(emitterId));
      pushVec4(scat[0], scat[1], scat[2], u32AsF32((shape.frame & 0x7fffffff) | (hasMotion << 31)));
      const nearUnits = len(each(k => Math.max(shape.least[k]!, -shape.least[k]! - shape.edge, 0)));
      bin(PRIM_KIND.volumeBox, off, clipped, nearUnits * shape.unitM);
    } else if (shape.type === 'sphere') {
      const rect = projectCameraBox(scene.view, shape.centreM, shape.radiusM);
      const clipped = clipBounds(rect, width, height);
      if (!clipped) continue;
      const off = nextVec4();
      pushVec4(shape.centreM[0], shape.centreM[1], shape.centreM[2], shape.radiusM);
      pushVec4(u32AsF32(emitterId), g, mx, my);
      pushVec4(emissionWm3Sr[0], emissionWm3Sr[1], emissionWm3Sr[2], u32AsF32(hasMotion));
      pushVec4(extinctionPerM[0], extinctionPerM[1], extinctionPerM[2], 0);
      pushVec4(scatteringWm3Sr[0], scatteringWm3Sr[1], scatteringWm3Sr[2], 0);
      pushVec4(scat[0], scat[1], scat[2], 0);
      bin(PRIM_KIND.volumeSphere, off, clipped, Math.max(0, len(shape.centreM) - shape.radiusM));
    } else {
      const clipped = clipBounds(shape.bounds, width, height);
      if (!clipped) continue;
      const off = nextVec4();
      pushVec4(shape.fromM, shape.toM, u32AsF32(emitterId), g);
      pushVec4(mx, my, u32AsF32(packU16Pair(clipped.left, clipped.top)), u32AsF32(packU16Pair(clipped.right, clipped.bottom)));
      pushVec4(emissionWm3Sr[0], emissionWm3Sr[1], emissionWm3Sr[2], u32AsF32(hasMotion));
      pushVec4(extinctionPerM[0], extinctionPerM[1], extinctionPerM[2], 0);
      pushVec4(scatteringWm3Sr[0], scatteringWm3Sr[1], scatteringWm3Sr[2], 0);
      pushVec4(scat[0], scat[1], scat[2], 0);
      bin(PRIM_KIND.volumeSlab, off, clipped, shape.fromM);
    }
  }

  for (const item of scene.clouds) {
    const { brick, frame } = item;
    const part = axisOf(frame);
    const leastM = sub(brick.leastM, part.eye);
    const rect = bounds(scene.view, part, leastM, brick.edgeM);
    const clipped = clipBounds(rect, width, height);
    if (!clipped) continue;
    const firstLayer = cloudLayers.length >>> 3;
    const layerCount = brick.layers.length >>> 3;
    const densityOffset = cloudDensity.length >>> 2;
    for (let i = 0; i < brick.layers.length; i++) cloudLayers.push(brick.layers[i]!);
    for (let i = 0; i < brick.density.length; i++) cloudDensity.push(brick.density[i]!);
    const off = nextVec4();
    const eyeM = part.eye;
    pushVec4(leastM[0], leastM[1], leastM[2], brick.edgeM);
    pushVec4(eyeM[0], eyeM[1], eyeM[2], brick.surfaceM);
    pushVec4(len(eyeM) - brick.surfaceM, brick.side, brick.groundPass, brick.axis);
    pushVec4(u32AsF32(firstLayer), u32AsF32(layerCount), u32AsF32(densityOffset), u32AsF32(brick.groundStart));
    pushVec4(scene.channels.wm2PerNmgy[0], scene.channels.wm2PerNmgy[1], scene.channels.wm2PerNmgy[2], u32AsF32(frame));
    const nearM = len(each(k => Math.max(leastM[k]!, -leastM[k]! - brick.edgeM, 0)));
    bin(PRIM_KIND.cloud, off, clipped, nearM);
  }

  for (const air of scene.atmospheres) {
    const topM = air.topM ?? air.radiusM + 16 * air.scaleM;
    const rect = projectCameraBox(scene.view, air.centreM, topM);
    const clipped = clipBounds(rect, width, height);
    if (!clipped) continue;
    const sun = unit(air.sunDir);
    const emitterId = air.emitterId ?? 0;
    const off = nextVec4();
    pushVec4(air.centreM[0], air.centreM[1], air.centreM[2], air.radiusM);
    pushVec4(air.scaleM, topM, air.asymmetryG, u32AsF32(emitterId));
    pushVec4(sun[0], sun[1], sun[2], 0);
    pushVec4(air.sunFluxWm2[0], air.sunFluxWm2[1], air.sunFluxWm2[2], 0);
    pushVec4(air.verticalTransmission[0], air.verticalTransmission[1], air.verticalTransmission[2], 0);
    pushVec4(air.verticalScatter[0], air.verticalScatter[1], air.verticalScatter[2], 0);
    bin(PRIM_KIND.atmosphere, off, clipped, Math.max(0, len(air.centreM) - topM));
  }

  const ringAt = scene.rings.map(ring => {
    const clipped = clipBounds(projectCameraBox(scene.view, ring.centreM, ring.sheet.radiusM * (ring.sheet.r0 + ring.sheet.wide)), width, height);
    const off = pushRing(prims, ring, ring.emitterId ?? scene.emitterId(ring.address));
    if (clipped) bin(PRIM_KIND.ring, off, clipped, Math.max(0, len(ring.centreM) - ring.sheet.radiusM * (ring.sheet.r0 + ring.sheet.wide)));
    return off;
  });

  for (const pt of scene.points) {
    if (pt.lampOnly) continue;
    const [x, y, depthM] = pt.centreM;
    const distM = len(pt.centreM);
    if (depthM <= 0 || distM <= pt.radiusM) continue;
    const u = width / 2 + focalPx * x / depthM;
    const v = height / 2 + focalPx * y / depthM;
    const radiusPx = focalPx * pt.radiusM / depthM * distM / Math.sqrt((distM - pt.radiusM) * (distM + pt.radiusM));
    const left = Math.floor(u - radiusPx), top = Math.floor(v - radiusPx);
    const right = Math.floor(u + radiusPx) + 1, bottom = Math.floor(v + radiusPx) + 1;
    if (right <= 0 || bottom <= 0 || top >= height || left >= width) continue;
    const single = right - left === 1 && bottom - top === 1;
    const area = Math.PI * radiusPx * radiusPx;
    const emitterId = pt.emitterId ?? scene.emitterId(pt.address);
    const flags = (pt.transparent ? 1 : 0) | (single ? 4 : 0) | (pt.motionPx ? 8 : 0);
    let whole = area;
    if (!single && top >= 0 && bottom <= height) {
      whole = 0;
      for (let j = top; j < bottom; j++) whole += discArea(radiusPx, v - j, radiusPx, 2 * radiusPx, 1);
    }
    if (single || (area < 1 && (right - left) * (bottom - top) <= 4)) {
      const x0 = Math.max(0, left), x1 = Math.min(width, right);
      const y0 = Math.max(0, top), y1 = Math.min(height, bottom);
      const ptFlags = flags | 4;
      for (let j = y0; j < y1; j++) {
        for (let i = x0; i < x1; i++) {
          const covered = single ? area : discArea(u - i, v - j, radiusPx, 1, 1);
          if (!single && !(covered > 0)) continue;
          const share = single ? 1 : covered / whole;
          const offset = Math.hypot(i + 0.5 - u, j + 0.5 - v);
          const fraction = radiusPx ? Math.min(1, offset / radiusPx) : 0;
          const nearM = distM - pt.radiusM * Math.sqrt(Math.max(0, 1 - fraction * fraction));
          const cov = pt.transparent ? 0 : Math.min(1, covered);
          const off = nextVec4();
          pushVec4(nearM, cov, u32AsF32(packU16Pair(i, j)), u32AsF32(ptFlags));
          pushVec4(pt.irradianceWm2[0] * share, pt.irradianceWm2[1] * share, pt.irradianceWm2[2] * share, u32AsF32(emitterId));
          pushVec4(pt.motionPx?.[0] ?? 0, pt.motionPx?.[1] ?? 0, 0, 0);
          const tx = Math.floor(i / tilePx), ty = Math.floor(j / tilePx);
          singlePtBuckets[ty * tilesX + tx]!.push({ entry: off, nearM });
          primitiveCount++;
        }
      }
      continue;
    }
    if (!pt.transparent && area >= 1) hasOpaque = true;
    const off = nextVec4();
    pushVec4(pt.centreM[0], pt.centreM[1], pt.centreM[2], pt.radiusM);
    pushVec4(pt.irradianceWm2[0], pt.irradianceWm2[1], pt.irradianceWm2[2], u32AsF32(emitterId));
    pushVec4(whole, u32AsF32(flags), pt.motionPx?.[0] ?? 0, pt.motionPx?.[1] ?? 0);
    const shade = pt.ringShade === undefined ? undefined : ringAt[pt.ringShade];
    pushVec4(u32AsF32(shade === undefined ? 0 : shade + 1), 0, 0, 0);
    bin(PRIM_KIND.point, off, { left, top, right, bottom }, Math.max(0, distM - pt.radiusM));
  }

  let totalTileItems = 0;
  for (let t = 0; t < tileCount; t++) totalTileItems += buckets[t]!.length + singlePtBuckets[t]!.length;
  const tileWords = tileCount * 4 + totalTileItems;
  const tileData = new Uint32Array(Math.max(4, tileWords));
  const tileWork = new Uint32Array(tileCount);
  let cursor = tileCount * 4;
  for (let t = 0; t < tileCount; t++) {
    const list = buckets[t]!;
    const pts = singlePtBuckets[t]!;
    if (list.length > 1) list.sort((a, b) => a.nearM - b.nearM);
    if (pts.length > 1) pts.sort((a, b) => a.nearM - b.nearM);
    const tx = t % tilesX, ty = Math.floor(t / tilesX);
    tileData[4 * t] = packU16Pair(tx * tilePx, ty * tilePx);
    tileData[4 * t + 1] = cursor;
    tileData[4 * t + 2] = list.length;
    tileData[4 * t + 3] = pts.length;
    tileWork[t] = 1 + list.length + pts.length;
    for (let i = 0; i < list.length; i++) tileData[cursor++] = list[i]!.entry;
    for (let i = 0; i < pts.length; i++) tileData[cursor++] = pts[i]!.entry;
  }

  const farRadianceWm2Sr: [number, number, number] = [0, 0, 0];
  for (const item of scene.far) {
    for (let c = 0; c < 3; c++) farRadianceWm2Sr[c]! += item.radianceWm2Sr[c]!;
  }

  const views = view && view.rows.count > 0
    ? new Float32Array(view.rows.floats.subarray(0, view.rows.count * view.rows.stride))
    : defaultViewRows(scene.view);
  const primitives = new Float32Array(Math.max(4, prims.length));
  if (prims.length) primitives.set(prims);
  const packedCloudLayers = new Float32Array(Math.max(8, cloudLayers.length));
  if (cloudLayers.length) packedCloudLayers.set(cloudLayers);
  const packedCloudDensity = new Float32Array(Math.max(4, cloudDensity.length));
  if (cloudDensity.length) packedCloudDensity.set(cloudDensity);
  const hasSurfaceHits = !!scene.surfaceHits;
  const surfaceHits = scene.surfaceHits
    ? new Float32Array(scene.surfaceHits.data)
    : new Float32Array(4);

  const largest = Math.max(
    views.byteLength,
    tileData.byteLength,
    primitives.byteLength,
    packedCloudLayers.byteLength,
    packedCloudDensity.byteLength,
    surfaceHits.byteLength,
  );
  if (largest > limitBytes) {
    return failed({ kind: 'outside-law', law: 'picture-limit', says: 'Reduce visible light primitives to fit the device storage limit.' });
  }

  return succeeded({
    width,
    height,
    focalPx,
    tilePx,
    tilesX,
    tilesY,
    tileCount,
    lampCount,
    primitiveCount,
    hasSurfaceHits,
    hasOpaque,
    farRadianceWm2Sr,
    views,
    tileData,
    primitives,
    cloudLayers: packedCloudLayers,
    cloudDensity: packedCloudDensity,
    surfaceHits,
    tileWork,
  });
}

export function composeUniformWords(packed: PackedLightScene, firstTile: number, tileBatch: number): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(12);
  const floats = new Float32Array(words.buffer);
  words[0] = packed.width;
  words[1] = packed.height;
  words[2] = packed.tilePx;
  words[3] = firstTile;
  words[4] = tileBatch;
  words[5] = packed.lampCount;
  words[6] = packed.hasSurfaceHits ? 1 : 0;
  words[7] = packed.hasOpaque ? 1 : 0;
  floats[8] = packed.focalPx;
  floats[9] = packed.farRadianceWm2Sr[0];
  floats[10] = packed.farRadianceWm2Sr[1];
  floats[11] = packed.farRadianceWm2Sr[2];
  return words;
}
