import { each } from '../../../core/math/geometry/components';
import { len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import type { FlatView } from '../debug-picture/view';
import { FloatArena, UintArena } from './arena';
import { FRAME_POINT_WORDS, SURFACE_HIT_FLOATS, type Bounds, type CloudBrickGiver, type CustomVolumeGiver, type LightScene, type PackedFramePointBatch, type Projection, type SurfaceHitGrid } from './contract';
import { discPixelArea } from './disc';
import { bounds, frameSight } from './projection';
import { projectCameraBox, projectCameraPoints } from './reference';
import type { PointList, PointPlaces } from './point-places';
import { editsInVec4s } from './row-edits';
import { VOLUME_BLOCKS, VolumeStore } from './volume-store';
import { MAX_HETERO_SUBSTEPS, MAX_PIXEL_POINT_SLOTS, type BinLayout, type DispatchChunk, type TileArea } from './work-bounds';

// source: LightHistory in history.wgsl, two aligned rows.
export const HISTORY_PIXEL_BYTES = 32;
export const RADIANCE_PIXEL_BYTES = 48;
export const METER_WORDS = 260;
export const PT_FLAG_MAY_DEDUP = 16;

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
  framePoint: 9,
  customVolume: 10,
} as const;

export interface PackArenas {
  readonly prims: FloatArena;
  readonly primIndex: UintArena;
  readonly cloudBricks: FloatArena;
  readonly surfaceHits: FloatArena;
  readonly volumes: VolumeStore;
  readonly points?: PointPlaces;
}

export function createPackArenas(): PackArenas {
  return {
    prims: new FloatArena(4096),
    primIndex: new UintArena(1024),
    cloudBricks: new FloatArena(1024),
    surfaceHits: new FloatArena(64),
    volumes: new VolumeStore(),
  };
}

export interface PackedMatter {
  readonly lampCount: number;
  readonly primitiveCount: number;
  readonly generalCount: number;
  readonly webSpan?: { readonly firstPrimitive: number; readonly firstRow: number };
  readonly customFirst: number;
  readonly customCount: number;
  readonly customBlocks: readonly { readonly hookId: number; readonly frame: number; readonly keys: readonly string[] }[];
  readonly hasSurfaceHits: boolean;
  readonly hasOpaque: boolean;
  readonly farRadianceWm2Sr: readonly [number, number, number];
  readonly primIndex: Uint32Array<ArrayBuffer>;
  readonly primitives: Float32Array<ArrayBuffer>;
  readonly pointLists?: readonly { readonly first: number; readonly rows: Float32Array }[];
  readonly ownEntries?: number;
  readonly primitiveBytes?: number;
  readonly cloudBricks: Float32Array<ArrayBuffer>;
  readonly surfaceHits: Float32Array<ArrayBuffer>;
}

export interface PackedLightScene {
  readonly width: number;
  readonly height: number;
  readonly focalPx: number;
  readonly tilePx: number;
  readonly tilesX: number;
  readonly tilesY: number;
  readonly tileCount: number;
  readonly customFirst: number;
  readonly customCount: number;
  readonly lampCount: number;
  readonly primitiveCount: number;
  readonly pxInfoOffset: number;
  readonly ptSlotsOffset: number;
  readonly hasSurfaceHits: boolean;
  readonly hasOpaque: boolean;
  readonly farRadianceWm2Sr: readonly [number, number, number];
  readonly views: Float32Array<ArrayBuffer>;
  readonly tileData: Uint32Array<ArrayBuffer>;
  readonly primitives: Float32Array<ArrayBuffer>;
  readonly cloudBricks: Float32Array<ArrayBuffer>;
  readonly surfaceHits: Float32Array<ArrayBuffer>;
  readonly volumeStore: Float32Array;
  readonly tileWork: Uint32Array;
  readonly coalescedSaved: Uint32Array;
}

function packCloudBrick({ layers, density }: CloudBrickGiver['brick'], arena: FloatArena) {
  arena.pushSlice(new Float32Array(arena.length & 7 ? 8 - (arena.length & 7) : 0));
  const firstLayer = arena.length >>> 3;
  arena.pushSlice(layers);
  const densityOffset = arena.vec4Count;
  arena.pushSlice(density);
  return { firstLayer, layerCount: layers.length >>> 3, densityOffset };
}

function packU16Pair(lo: number, hi: number): number {
  return ((hi & 0xffff) << 16) | (lo & 0xffff);
}

export function defaultViewRows({ width, height, focalPx }: Projection): Float32Array<ArrayBuffer> {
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

function packSurfaceGrid(grid: SurfaceHitGrid | undefined, arena: FloatArena): Float32Array<ArrayBuffer> {
  arena.reset();
  if (!grid) return arena.usedView(SURFACE_HIT_FLOATS);
  const pixels = grid.width * grid.height;
  const srcStride = grid.strideFloats ?? (grid.data.length === pixels * 16 ? 16 : SURFACE_HIT_FLOATS);
  if (srcStride === SURFACE_HIT_FLOATS) {
    arena.pushSlice(grid.data);
    return arena.usedView(SURFACE_HIT_FLOATS);
  }
  arena.ensure(pixels * SURFACE_HIT_FLOATS);
  const src = grid.data;
  const srcU32 = new Uint32Array(src.buffer, src.byteOffset, src.length);
  const dstF32 = arena.f32;
  const dstU32 = arena.u32;
  for (let i = 0; i < pixels; i++) {
    const s = i * 16;
    const d = i * SURFACE_HIT_FLOATS;
    dstF32[d] = src[s]!;
    dstF32[d + 1] = src[s + 1]!;
    dstF32[d + 2] = src[s + 2]!;
    dstU32[d + 3] = srcU32[s + 3]!;
    dstF32[d + 4] = 0;
    dstF32[d + 5] = 0;
    dstF32[d + 6] = 0;
    dstU32[d + 7] = srcU32[s + 7]!;
    dstF32[d + 8] = src[s + 4]!;
    dstF32[d + 9] = src[s + 5]!;
    dstF32[d + 10] = src[s + 6]!;
    dstF32[d + 11] = 0;
    dstF32[d + 12] = src[s + 8]!;
    dstF32[d + 13] = src[s + 9]!;
    dstF32[d + 14] = src[s + 10]!;
    dstF32[d + 15] = 0;
    dstF32[d + 16] = src[s + 12]!;
    dstF32[d + 17] = src[s + 13]!;
    dstF32[d + 18] = src[s + 14]!;
    dstF32[d + 19] = 0;
  }
  arena.length = pixels * SURFACE_HIT_FLOATS;
  return arena.usedView(SURFACE_HIT_FLOATS);
}

function packLamps(scene: LightScene, prims: FloatArena): number {
  let lampCount = 0;
  for (let i = 0; i < scene.lamps.length; i++) {
    const lamp = scene.lamps[i]!;
    const emitterId = lamp.emitterId ?? scene.emitterId(lamp.address);
    if (lamp.positionM && lamp.powerW) {
      prims.push4(lamp.positionM[0], lamp.positionM[1], lamp.positionM[2], 0);
      prims.push4u(lamp.powerW[0], lamp.powerW[1], lamp.powerW[2], emitterId);
      lampCount++;
    } else if (lamp.direction && lamp.irradianceWm2) {
      const d = unit(lamp.direction);
      prims.push4(d[0], d[1], d[2], 1);
      prims.push4u(lamp.irradianceWm2[0], lamp.irradianceWm2[1], lamp.irradianceWm2[2], emitterId);
      lampCount++;
    }
  }
  return lampCount;
}

function packCustomVolume(cv: CustomVolumeGiver, emitterId: number, prims: FloatArena, volumes: VolumeStore): number {
  const off = prims.vec4Count, at = [0, 0, 0, 0];
  cv.blocks?.forEach((block, i) => { if (i < VOLUME_BLOCKS) at[i] = volumes.place(block); });
  if (cv.rows) {
    const firsts = new Map(cv.kept?.map(block => [block.key, volumes.place(block)]));
    at[VOLUME_BLOCKS - 1] = volumes.place(cv.rows(key => firsts.get(key)));
  }
  prims.push4(cv.least[0], cv.least[1], cv.least[2], cv.edge);
  prims.push4Bits(cv.unitM, cv.frame & 0x3fffffff, cv.hookId, emitterId, 14);
  prims.push4(cv.params[0], cv.params[1], cv.params[2], cv.params[3]);
  prims.push4Bits(at[0]!, at[1]!, at[2]!, at[3]!, 15);
  const more = cv.more ?? [0, 0, 0, 0];
  if (cv.beside) prims.push4Bits(more[0], more[1], more[2], 1 + volumes.place(cv.beside), 8);
  else prims.push4(more[0], more[1], more[2], more[3]);
  return off;
}

export function packLightMatter(
  scene: LightScene,
  limitBytes: number,
  arenas: PackArenas = createPackArenas(),
): Answer<PackedMatter> {
  const { width, height } = scene.view;
  const { prims, primIndex, cloudBricks, surfaceHits: surfArena, volumes } = arenas;
  volumes.begin();
  prims.reset();
  primIndex.reset();
  cloudBricks.reset();

  const lampCount = packLamps(scene, prims);
  let hasOpaque = !!scene.surfaceHits;
  let generalCount = 0;
  const nonPointEmitters = new Set<number>();
  const emitEntry = (kind: number, off: number) => {
    primIndex.push(((kind & 0xf) << 28) | (off & 0x0fffffff));
  };

  for (let i = 0; i < scene.surfaces.length; i++) {
    const item = scene.surfaces[i]!;
    const { shape, emittedWm2Sr, reflectedWm2Sr, transmission, motionPx } = item;
    if (!(transmission[0]! > 0 || transmission[1]! > 0 || transmission[2]! > 0)) hasOpaque = true;
    const emitterId = item.emitterId ?? ((emittedWm2Sr[0]! > 0 || emittedWm2Sr[1]! > 0 || emittedWm2Sr[2]! > 0) ? scene.emitterId(item.address) : 0);
    if (emitterId !== 0) nonPointEmitters.add(emitterId);
    const hasMotion = motionPx ? 1 : 0;
    const mx = motionPx?.[0] ?? 0, my = motionPx?.[1] ?? 0;
    if (shape.type === 'hit') {
      const clipped = clipBounds(shape.bounds, width, height);
      if (!clipped) continue;
      const off = prims.vec4Count;
      prims.push4u(shape.distanceM, mx, my, emitterId);
      prims.push4u(emittedWm2Sr[0], emittedWm2Sr[1], emittedWm2Sr[2], hasMotion);
      prims.push4u(reflectedWm2Sr[0], reflectedWm2Sr[1], reflectedWm2Sr[2], packU16Pair(clipped.left, clipped.top));
      prims.push4u(transmission[0], transmission[1], transmission[2], packU16Pair(clipped.right, clipped.bottom));
      emitEntry(PRIM_KIND.surfaceHit, off);
      generalCount++;
    } else if (shape.type === 'sphere') {
      const off = prims.vec4Count;
      const sun = shape.sunDir ? unit(shape.sunDir) : [0, 0, 1] as const;
      prims.push4(shape.centreM[0], shape.centreM[1], shape.centreM[2], shape.radiusM);
      prims.push4u(emittedWm2Sr[0], emittedWm2Sr[1], emittedWm2Sr[2], emitterId);
      prims.push4(reflectedWm2Sr[0], reflectedWm2Sr[1], reflectedWm2Sr[2], mx);
      prims.push4(transmission[0], transmission[1], transmission[2], my);
      prims.push4(sun[0], sun[1], sun[2], shape.albedoScale ?? 0);
      emitEntry(PRIM_KIND.surfaceSphere, off);
      generalCount++;
    } else {
      const e1 = sub(shape.bM, shape.aM), e2 = sub(shape.cM, shape.aM);
      const off = prims.vec4Count;
      prims.push4u(shape.aM[0], shape.aM[1], shape.aM[2], emitterId);
      prims.push4(e1[0], e1[1], e1[2], mx);
      prims.push4(e2[0], e2[1], e2[2], my);
      prims.push4u(emittedWm2Sr[0], emittedWm2Sr[1], emittedWm2Sr[2], hasMotion);
      prims.push4(reflectedWm2Sr[0], reflectedWm2Sr[1], reflectedWm2Sr[2], 0);
      prims.push4(transmission[0], transmission[1], transmission[2], 0);
      emitEntry(PRIM_KIND.surfaceTriangle, off);
      generalCount++;
    }
  }

  for (let i = 0; i < scene.volumes.length; i++) {
    const item = scene.volumes[i]!;
    const { shape, emissionWm3Sr, extinctionPerM, scatteringWm3Sr, scatteringPerM, asymmetryG, motionPx } = item;
    const emitterId = item.emitterId ?? ((emissionWm3Sr[0]! > 0 || emissionWm3Sr[1]! > 0 || emissionWm3Sr[2]! > 0) ? scene.emitterId(item.address) : 0);
    if (emitterId !== 0) nonPointEmitters.add(emitterId);
    const hasMotion = motionPx ? 1 : 0;
    const mx = motionPx?.[0] ?? 0, my = motionPx?.[1] ?? 0;
    const s0 = scatteringPerM?.[0] ?? 0, s1 = scatteringPerM?.[1] ?? 0, s2 = scatteringPerM?.[2] ?? 0;
    const g = asymmetryG ?? 0;
    if (shape.type === 'box') {
      const off = prims.vec4Count;
      const most = shape.most ?? [shape.least[0] + shape.edge, shape.least[1] + shape.edge, shape.least[2] + shape.edge];
      const frameWord = (shape.frame & 0x3fffffff) | (shape.frameLocal ? 0x40000000 : 0) | (hasMotion ? 0x80000000 : 0);
      prims.push4(shape.least[0], shape.least[1], shape.least[2], shape.unitM);
      prims.push4(most[0], most[1], most[2], g);
      prims.push4(emissionWm3Sr[0], emissionWm3Sr[1], emissionWm3Sr[2], mx);
      prims.push4(extinctionPerM[0], extinctionPerM[1], extinctionPerM[2], my);
      prims.push4u(scatteringWm3Sr[0], scatteringWm3Sr[1], scatteringWm3Sr[2], emitterId);
      prims.push4u(s0, s1, s2, frameWord);
      emitEntry(PRIM_KIND.volumeBox, off);
      generalCount++;
    } else if (shape.type === 'sphere') {
      const off = prims.vec4Count;
      prims.push4(shape.centreM[0], shape.centreM[1], shape.centreM[2], shape.radiusM);
      prims.push4Bits(emitterId, g, mx, my, 1);
      prims.push4u(emissionWm3Sr[0], emissionWm3Sr[1], emissionWm3Sr[2], hasMotion);
      prims.push4(extinctionPerM[0], extinctionPerM[1], extinctionPerM[2], 0);
      prims.push4(scatteringWm3Sr[0], scatteringWm3Sr[1], scatteringWm3Sr[2], 0);
      prims.push4(s0, s1, s2, 0);
      emitEntry(PRIM_KIND.volumeSphere, off);
      generalCount++;
    } else {
      const clipped = clipBounds(shape.bounds, width, height);
      if (!clipped) continue;
      const off = prims.vec4Count;
      prims.push4Bits(shape.fromM, shape.toM, emitterId, g, 4);
      prims.push4Bits(mx, my, packU16Pair(clipped.left, clipped.top), packU16Pair(clipped.right, clipped.bottom), 12);
      prims.push4u(emissionWm3Sr[0], emissionWm3Sr[1], emissionWm3Sr[2], hasMotion);
      prims.push4(extinctionPerM[0], extinctionPerM[1], extinctionPerM[2], 0);
      prims.push4(scatteringWm3Sr[0], scatteringWm3Sr[1], scatteringWm3Sr[2], 0);
      prims.push4(s0, s1, s2, 0);
      emitEntry(PRIM_KIND.volumeSlab, off);
      generalCount++;
    }
  }

  for (let i = 0; i < scene.clouds.length; i++) {
    const { brick, frame, frameLocal } = scene.clouds[i]!;
    const { firstLayer, layerCount, densityOffset } = packCloudBrick(brick, cloudBricks);
    const off = prims.vec4Count;
    const frameWord = (frame & 0x3fffffff) | (frameLocal ? 0x40000000 : 0);
    prims.push4(brick.leastM[0], brick.leastM[1], brick.leastM[2], brick.edgeM);
    prims.push4(0, 0, 0, brick.surfaceM);
    prims.push4(0, brick.side, brick.groundPass, brick.axis);
    prims.push4Bits(firstLayer, layerCount, densityOffset, brick.groundStart, 15);
    prims.push4u(scene.channels.wm2PerNmgy[0], scene.channels.wm2PerNmgy[1], scene.channels.wm2PerNmgy[2], frameWord);
    emitEntry(PRIM_KIND.cloud, off);
    generalCount++;
  }

  for (let i = 0; i < scene.atmospheres.length; i++) {
    const air = scene.atmospheres[i]!;
    const topM = air.topM ?? air.radiusM + 16 * air.scaleM;
    const sun = unit(air.sunDir);
    const emitterId = air.emitterId ?? 0;
    if (emitterId !== 0) nonPointEmitters.add(emitterId);
    const off = prims.vec4Count;
    prims.push4(air.centreM[0], air.centreM[1], air.centreM[2], air.radiusM);
    prims.push4u(air.scaleM, topM, air.asymmetryG, emitterId);
    prims.push4(sun[0], sun[1], sun[2], 0);
    prims.push4(air.sunFluxWm2[0], air.sunFluxWm2[1], air.sunFluxWm2[2], 0);
    prims.push4(air.verticalTransmission[0], air.verticalTransmission[1], air.verticalTransmission[2], 0);
    prims.push4(air.verticalScatter[0], air.verticalScatter[1], air.verticalScatter[2], 0);
    emitEntry(PRIM_KIND.atmosphere, off);
    generalCount++;
  }

  const customFirst = prims.vec4Count;
  for (let i = 0; i < scene.customVolumes.length; i++) {
    const cv = scene.customVolumes[i]!;
    const emitterId = cv.emitterId ?? scene.emitterId(cv.address);
    if (emitterId !== 0) nonPointEmitters.add(emitterId);
    emitEntry(PRIM_KIND.customVolume, packCustomVolume(cv, emitterId, prims, volumes));
    generalCount++;
  }
  volumes.end();

  for (let i = 0; i < scene.points.length; i++) {
    const pt = scene.points[i]!;
    if (pt.lampOnly) continue;
    const emitterId = pt.emitterId ?? scene.emitterId(pt.address);
    const mayDedup = emitterId !== 0 && (nonPointEmitters.has(emitterId) || !!scene.surfaceHits);
    const flags = (pt.transparent ? 1 : 0) | (pt.motionPx ? 8 : 0) | (mayDedup ? PT_FLAG_MAY_DEDUP : 0);
    if (!pt.transparent && pt.radiusM > 0) hasOpaque = true;
    if (pt.radiusM > 0 || pt.motionPx || mayDedup) generalCount++;
    const off = prims.vec4Count;
    prims.push4(pt.centreM[0], pt.centreM[1], pt.centreM[2], pt.radiusM);
    prims.push4u(pt.irradianceWm2[0], pt.irradianceWm2[1], pt.irradianceWm2[2], emitterId);
    prims.push4Bits(0, flags, pt.motionPx?.[0] ?? 0, pt.motionPx?.[1] ?? 0, 2);
    emitEntry(PRIM_KIND.point, off);
  }

  for (let i = 0; i < scene.framePoints.length; i++) {
    const fp = scene.framePoints[i]!;
    const emitterId = fp.emitterId ?? scene.emitterId(fp.address);
    const mayDedup = emitterId !== 0 && (nonPointEmitters.has(emitterId) || !!scene.surfaceHits);
    const flags = (fp.transparent ? 1 : 0) | (fp.volumeWhenResolved ? 2 : 0) | (fp.motionPx ? 4 : 0) | (mayDedup ? PT_FLAG_MAY_DEDUP : 0);
    if (!fp.transparent && fp.radiusM > 0) hasOpaque = true;
    if (fp.radiusM > 0 || fp.volumeWhenResolved || fp.motionPx || mayDedup) generalCount++;
    const off = prims.vec4Count;
    prims.push4(fp.position[0], fp.position[1], fp.position[2], fp.radiusM);
    prims.push4u(fp.powerW[0], fp.powerW[1], fp.powerW[2], emitterId);
    prims.push4Bits(fp.unitM, fp.frame & 0x3fffffff, flags, fp.perSr ?? (1 / (4 * Math.PI)), 6);
    emitEntry(PRIM_KIND.framePoint, off);
  }

  const { points } = arenas;
  const pointLists: { first: number; rows: Float32Array }[] = [], ownEntries = primIndex.length;
  const framePointTag = (PRIM_KIND.framePoint & 0xf) << 28;
  const web = scene.webLight?.count ? scene.webLight : undefined, batches = scene.framePointBatches.filter(({ count }) => count > 0);
  const rowsOf = ({ data, count }: PackedFramePointBatch) => data.subarray(0, count * FRAME_POINT_WORDS);
  const places = points?.arrange([
    ...batches.map((batch, i): PointList => ({ key: batch.key ?? `points ${i}`, id: batch.id ?? batch.data, parts: [rowsOf(batch)], grows: !!batch.id, edits: batch.edits && editsInVec4s(batch.edits, 0) })),
    ...web ? [{ key: 'web', id: web.id ?? web.data, parts: [web.bands.rows, rowsOf(web)], edits: web.edits && editsInVec4s(web.edits, web.bands.rows.length / 4) }] : [],
  ], prims.vec4Count, Math.floor(limitBytes / 16));
  if (points && !places) return failed({ kind: 'outside-law', law: 'picture-limit', says: `The points of light of the picture need more than the ${Math.floor(limitBytes / 2 ** 20)} MB that the device gives at once.` });
  for (const [i, batch] of batches.entries()) {
    const rows = rowsOf(batch), baseOff = places?.[i] ?? prims.vec4Count;
    if (places) pointLists.push({ first: baseOff, rows });
    else prims.pushSlice(rows);
    primIndex.ensure(batch.count);
    const idxOut = primIndex.u32;
    let idxCursor = primIndex.length;
    for (let i = 0; i < batch.count; i++) {
      idxOut[idxCursor++] = framePointTag | (baseOff + i * 3);
    }
    primIndex.length = idxCursor;
    if (batch.hasOpaque) hasOpaque = true;
    generalCount += batch.generalCandidates;
  }
  let webSpan: PackedMatter['webSpan'];
  if (web) {
    const first = places?.[batches.length] ?? prims.vec4Count;
    webSpan = { firstPrimitive: primIndex.length, firstRow: first + web.bands.rows.length / 4 };
    if (!places) {
      prims.pushSlice(web.bands.rows);
      prims.pushSlice(rowsOf(web));
    }
    generalCount += web.generalCandidates;
  }

  const farRadianceWm2Sr: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < scene.far.length; i++) {
    const r = scene.far[i]!.radianceWm2Sr;
    farRadianceWm2Sr[0] += r[0];
    farRadianceWm2Sr[1] += r[1];
    farRadianceWm2Sr[2] += r[2];
  }

  const primIndexView = primIndex.usedView(4);
  const primitivesView = prims.usedView(4);
  const cloudBricksView = cloudBricks.usedView(8);
  const surfaceHitsView = packSurfaceGrid(scene.surfaceHits, surfArena);

  const primitiveBytes = points ? 16 * points.vec4s : primitivesView.byteLength, largest = Math.max(
    primIndexView.byteLength,
    primitiveBytes,
    cloudBricksView.byteLength,
    surfaceHitsView.byteLength,
  );
  if (largest > limitBytes) {
    return failed({ kind: 'outside-law', law: 'picture-limit', says: 'Reduce visible light primitives to fit the device storage limit.' });
  }

  return succeeded({
    lampCount,
    primitiveCount: primIndex.length + (web?.count ?? 0),
    webSpan,
    generalCount,
    customFirst,
    customCount: scene.customVolumes.length,
    customBlocks: scene.customVolumes.map(({ hookId, frame, blocks }) => ({ hookId, frame, keys: (blocks ?? []).map(({ key }) => key) })),
    hasSurfaceHits: !!scene.surfaceHits,
    hasOpaque,
    farRadianceWm2Sr,
    primIndex: primIndexView,
    primitives: primitivesView,
    ...points && { pointLists, ownEntries, primitiveBytes },
    cloudBricks: cloudBricksView,
    surfaceHits: surfaceHitsView,
  });
}

function heapsortTileSlice(entries: Uint32Array, depths: Float32Array, start: number, count: number): void {
  const siftDown = (root: number, end: number) => {
    while (2 * root + 1 < end) {
      const child = 2 * root + 1;
      let swapIdx = root;
      if (depths[start + child]! > depths[start + swapIdx]!) swapIdx = child;
      if (child + 1 < end && depths[start + child + 1]! > depths[start + swapIdx]!) swapIdx = child + 1;
      if (swapIdx === root) return;
      const te = entries[start + root]!; entries[start + root] = entries[start + swapIdx]!; entries[start + swapIdx] = te;
      const td = depths[start + root]!; depths[start + root] = depths[start + swapIdx]!; depths[start + swapIdx] = td;
      root = swapIdx;
    }
  };
  for (let i = Math.floor(count / 2) - 1; i >= 0; i--) siftDown(i, count);
  for (let end = count - 1; end > 0; end--) {
    const te = entries[start]!; entries[start] = entries[start + end]!; entries[start + end] = te;
    const td = depths[start]!; depths[start] = depths[start + end]!; depths[start + end] = td;
    siftDown(0, end);
  }
}

interface CpuPixelPoint {
  irradR: number;
  irradG: number;
  irradB: number;
  distM: number;
  cov: number;
  emitterId: number;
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
  const prims = new FloatArena(4096);
  const cloudBricks = new FloatArena(1024);
  const surfArena = new FloatArena(64);
  const volumes = new VolumeStore();

  const opqTileIds = new UintArena(1024);
  const opqEntries = new UintArena(1024);
  const opqDepths = new FloatArena(1024);
  const nonTileIds = new UintArena(1024);
  const nonEntries = new UintArena(1024);
  const nonDepths = new FloatArena(1024);
  const opqCounts = new Uint32Array(tileCount);
  const nonCounts = new Uint32Array(tileCount);
  const pixelPoints = new Map<number, CpuPixelPoint[]>();
  const nonPointEmitters = new Set<number>();

  let primitiveCount = 0;
  let hasOpaque = !!scene.surfaceHits;

  const pushGeneral = (tile: number, entry: number, nearM: number, isOpaque: boolean) => {
    if (isOpaque) {
      opqTileIds.push(tile);
      opqEntries.push(entry);
      opqDepths.ensure(1);
      opqDepths.f32[opqDepths.length++] = nearM;
      opqCounts[tile]!++;
    } else {
      nonTileIds.push(tile);
      nonEntries.push(entry);
      nonDepths.ensure(1);
      nonDepths.f32[nonDepths.length++] = nearM;
      nonCounts[tile]!++;
    }
  };

  const bin = (kind: number, offset4: number, rect: Bounds | undefined, nearM: number, isOpaque = false) => {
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
        pushGeneral(row + tx, entry, nearM, isOpaque);
      }
    }
    primitiveCount++;
    return true;
  };

  const lampCount = packLamps(scene, prims);
  const axisOf = frameSight(view);

  for (let i = 0; i < scene.surfaces.length; i++) {
    const item = scene.surfaces[i]!;
    const { shape, emittedWm2Sr, reflectedWm2Sr, transmission, motionPx } = item;
    const isOpaque = !transmission.some(t => t > 0);
    if (isOpaque) hasOpaque = true;
    const emitterId = item.emitterId ?? (emittedWm2Sr.some(x => x > 0) ? scene.emitterId(item.address) : 0);
    if (emitterId !== 0) nonPointEmitters.add(emitterId);
    const hasMotion = motionPx ? 1 : 0;
    const mx = motionPx?.[0] ?? 0, my = motionPx?.[1] ?? 0;
    if (shape.type === 'hit') {
      const clipped = clipBounds(shape.bounds, width, height);
      if (!clipped) continue;
      const off = prims.vec4Count;
      prims.push4u(shape.distanceM, mx, my, emitterId);
      prims.push4u(emittedWm2Sr[0], emittedWm2Sr[1], emittedWm2Sr[2], hasMotion);
      prims.push4u(reflectedWm2Sr[0], reflectedWm2Sr[1], reflectedWm2Sr[2], packU16Pair(clipped.left, clipped.top));
      prims.push4u(transmission[0], transmission[1], transmission[2], packU16Pair(clipped.right, clipped.bottom));
      bin(PRIM_KIND.surfaceHit, off, clipped, shape.distanceM, isOpaque);
    } else if (shape.type === 'sphere') {
      const rect = projectCameraBox(scene.view, shape.centreM, shape.radiusM);
      const clipped = clipBounds(rect, width, height);
      if (!clipped) continue;
      const off = prims.vec4Count;
      const sun = shape.sunDir ? unit(shape.sunDir) : [0, 0, 1] as const;
      prims.push4(shape.centreM[0], shape.centreM[1], shape.centreM[2], shape.radiusM);
      prims.push4u(emittedWm2Sr[0], emittedWm2Sr[1], emittedWm2Sr[2], emitterId);
      prims.push4(reflectedWm2Sr[0], reflectedWm2Sr[1], reflectedWm2Sr[2], mx);
      prims.push4(transmission[0], transmission[1], transmission[2], my);
      prims.push4(sun[0], sun[1], sun[2], shape.albedoScale ?? 0);
      bin(PRIM_KIND.surfaceSphere, off, clipped, Math.max(0, len(shape.centreM) - shape.radiusM), isOpaque);
    } else {
      const rect = projectCameraPoints(scene.view, [shape.aM, shape.bM, shape.cM]);
      const clipped = clipBounds(rect, width, height);
      if (!clipped) continue;
      const e1 = sub(shape.bM, shape.aM), e2 = sub(shape.cM, shape.aM);
      const off = prims.vec4Count;
      prims.push4u(shape.aM[0], shape.aM[1], shape.aM[2], emitterId);
      prims.push4(e1[0], e1[1], e1[2], mx);
      prims.push4(e2[0], e2[1], e2[2], my);
      prims.push4u(emittedWm2Sr[0], emittedWm2Sr[1], emittedWm2Sr[2], hasMotion);
      prims.push4(reflectedWm2Sr[0], reflectedWm2Sr[1], reflectedWm2Sr[2], 0);
      prims.push4(transmission[0], transmission[1], transmission[2], 0);
      bin(PRIM_KIND.surfaceTriangle, off, clipped, Math.min(len(shape.aM), len(shape.bM), len(shape.cM)), isOpaque);
    }
  }

  for (let i = 0; i < scene.volumes.length; i++) {
    const item = scene.volumes[i]!;
    const { shape, emissionWm3Sr, extinctionPerM, scatteringWm3Sr, scatteringPerM, asymmetryG, motionPx } = item;
    const emitterId = item.emitterId ?? (emissionWm3Sr.some(x => x > 0) ? scene.emitterId(item.address) : 0);
    if (emitterId !== 0) nonPointEmitters.add(emitterId);
    const hasMotion = motionPx ? 1 : 0;
    const mx = motionPx?.[0] ?? 0, my = motionPx?.[1] ?? 0;
    const s0 = scatteringPerM?.[0] ?? 0, s1 = scatteringPerM?.[1] ?? 0, s2 = scatteringPerM?.[2] ?? 0;
    const g = asymmetryG ?? 0;
    if (shape.type === 'box') {
      const part = axisOf(shape.frame);
      const leastRel = shape.frameLocal ? sub(shape.least, part.eye) : shape.least;
      const rect = bounds(scene.view, part, leastRel, shape.edge);
      const clipped = clipBounds(rect, width, height);
      if (!clipped) continue;
      const off = prims.vec4Count;
      const most = shape.most ?? [shape.least[0] + shape.edge, shape.least[1] + shape.edge, shape.least[2] + shape.edge];
      const frameWord = (shape.frame & 0x3fffffff) | (shape.frameLocal ? 0x40000000 : 0) | (hasMotion ? 0x80000000 : 0);
      prims.push4(shape.least[0], shape.least[1], shape.least[2], shape.unitM);
      prims.push4(most[0], most[1], most[2], g);
      prims.push4(emissionWm3Sr[0], emissionWm3Sr[1], emissionWm3Sr[2], mx);
      prims.push4(extinctionPerM[0], extinctionPerM[1], extinctionPerM[2], my);
      prims.push4u(scatteringWm3Sr[0], scatteringWm3Sr[1], scatteringWm3Sr[2], emitterId);
      prims.push4u(s0, s1, s2, frameWord);
      const nearUnits = len(each(k => Math.max(leastRel[k]!, -leastRel[k]! - shape.edge, 0)));
      bin(PRIM_KIND.volumeBox, off, clipped, nearUnits * shape.unitM);
    } else if (shape.type === 'sphere') {
      const rect = projectCameraBox(scene.view, shape.centreM, shape.radiusM);
      const clipped = clipBounds(rect, width, height);
      if (!clipped) continue;
      const off = prims.vec4Count;
      prims.push4(shape.centreM[0], shape.centreM[1], shape.centreM[2], shape.radiusM);
      prims.push4Bits(emitterId, g, mx, my, 1);
      prims.push4u(emissionWm3Sr[0], emissionWm3Sr[1], emissionWm3Sr[2], hasMotion);
      prims.push4(extinctionPerM[0], extinctionPerM[1], extinctionPerM[2], 0);
      prims.push4(scatteringWm3Sr[0], scatteringWm3Sr[1], scatteringWm3Sr[2], 0);
      prims.push4(s0, s1, s2, 0);
      bin(PRIM_KIND.volumeSphere, off, clipped, Math.max(0, len(shape.centreM) - shape.radiusM));
    } else {
      const clipped = clipBounds(shape.bounds, width, height);
      if (!clipped) continue;
      const off = prims.vec4Count;
      prims.push4Bits(shape.fromM, shape.toM, emitterId, g, 4);
      prims.push4Bits(mx, my, packU16Pair(clipped.left, clipped.top), packU16Pair(clipped.right, clipped.bottom), 12);
      prims.push4u(emissionWm3Sr[0], emissionWm3Sr[1], emissionWm3Sr[2], hasMotion);
      prims.push4(extinctionPerM[0], extinctionPerM[1], extinctionPerM[2], 0);
      prims.push4(scatteringWm3Sr[0], scatteringWm3Sr[1], scatteringWm3Sr[2], 0);
      prims.push4(s0, s1, s2, 0);
      bin(PRIM_KIND.volumeSlab, off, clipped, shape.fromM);
    }
  }

  for (let i = 0; i < scene.clouds.length; i++) {
    const { brick, frame, frameLocal } = scene.clouds[i]!;
    const part = axisOf(frame);
    const leastRel = sub(brick.leastM, part.eye);
    const rect = bounds(scene.view, part, leastRel, brick.edgeM);
    const clipped = clipBounds(rect, width, height);
    if (!clipped) continue;
    const { firstLayer, layerCount, densityOffset } = packCloudBrick(brick, cloudBricks);
    const off = prims.vec4Count;
    const eyeM = part.eye;
    const storeLeast = frameLocal ? brick.leastM : leastRel;
    const frameWord = (frame & 0x3fffffff) | (frameLocal ? 0x40000000 : 0);
    prims.push4(storeLeast[0], storeLeast[1], storeLeast[2], brick.edgeM);
    prims.push4(eyeM[0], eyeM[1], eyeM[2], brick.surfaceM);
    prims.push4(len(eyeM) - brick.surfaceM, brick.side, brick.groundPass, brick.axis);
    prims.push4Bits(firstLayer, layerCount, densityOffset, brick.groundStart, 15);
    prims.push4u(scene.channels.wm2PerNmgy[0], scene.channels.wm2PerNmgy[1], scene.channels.wm2PerNmgy[2], frameWord);
    const nearM = len(each(k => Math.max(leastRel[k]!, -leastRel[k]! - brick.edgeM, 0)));
    bin(PRIM_KIND.cloud, off, clipped, nearM);
  }

  for (let i = 0; i < scene.atmospheres.length; i++) {
    const air = scene.atmospheres[i]!;
    const topM = air.topM ?? air.radiusM + 16 * air.scaleM;
    const rect = projectCameraBox(scene.view, air.centreM, topM);
    const clipped = clipBounds(rect, width, height);
    if (!clipped) continue;
    const sun = unit(air.sunDir);
    const emitterId = air.emitterId ?? 0;
    if (emitterId !== 0) nonPointEmitters.add(emitterId);
    const off = prims.vec4Count;
    prims.push4(air.centreM[0], air.centreM[1], air.centreM[2], air.radiusM);
    prims.push4u(air.scaleM, topM, air.asymmetryG, emitterId);
    prims.push4(sun[0], sun[1], sun[2], 0);
    prims.push4(air.sunFluxWm2[0], air.sunFluxWm2[1], air.sunFluxWm2[2], 0);
    prims.push4(air.verticalTransmission[0], air.verticalTransmission[1], air.verticalTransmission[2], 0);
    prims.push4(air.verticalScatter[0], air.verticalScatter[1], air.verticalScatter[2], 0);
    bin(PRIM_KIND.atmosphere, off, clipped, Math.max(0, len(air.centreM) - topM));
  }

  const customFirst = prims.vec4Count;
  let customCount = 0;
  for (let i = 0; i < scene.customVolumes.length; i++) {
    const cv = scene.customVolumes[i]!;
    const part = axisOf(cv.frame);
    const leastRel = sub(cv.least, part.eye);
    const rect = bounds(scene.view, part, leastRel, cv.edge);
    const clipped = clipBounds(rect, width, height);
    if (!clipped) continue;
    const emitterId = cv.emitterId ?? scene.emitterId(cv.address);
    if (emitterId !== 0) nonPointEmitters.add(emitterId);
    const off = packCustomVolume(cv, emitterId, prims, volumes);
    customCount++;
    const nearUnits = len(each(k => Math.max(leastRel[k]!, -leastRel[k]! - cv.edge, 0)));
    bin(PRIM_KIND.customVolume, off, clipped, nearUnits * cv.unitM);
  }

  const binPoint = (
    centreM: Vector3,
    radiusM: number,
    irrad: readonly [number, number, number],
    emitterId: number,
    transparent: boolean,
    motionPx?: readonly [number, number],
  ) => {
    const [x, y, depthM] = centreM;
    const distM = len(centreM);
    if (depthM <= 0 || distM <= radiusM) return;
    const u = width / 2 + focalPx * x / depthM;
    const v = height / 2 + focalPx * y / depthM;
    const radiusPx = focalPx * radiusM / depthM * distM / Math.sqrt((distM - radiusM) * (distM + radiusM));
    const left = Math.floor(u - radiusPx), top = Math.floor(v - radiusPx);
    const right = Math.floor(u + radiusPx) + 1, bottom = Math.floor(v + radiusPx) + 1;
    if (right <= 0 || bottom <= 0 || top >= height || left >= width) return;
    const single = right - left === 1 && bottom - top === 1;
    const area = Math.PI * radiusPx * radiusPx;
    const flags = (transparent ? 1 : 0) | (single ? 4 : 0) | (motionPx ? 8 : 0);
    const whole = area;
    const mayDedup = emitterId !== 0 && (nonPointEmitters.has(emitterId) || !!scene.surfaceHits);
    if (!motionPx && !mayDedup && (single || (area < 1 && (right - left) * (bottom - top) <= 4))) {
      const x0 = Math.max(0, left), x1 = Math.min(width, right);
      const y0 = Math.max(0, top), y1 = Math.min(height, bottom);
      for (let j = y0; j < y1; j++) {
        for (let i = x0; i < x1; i++) {
          const covered = single ? area : discPixelArea(u - i, v - j, radiusPx);
          if (!single && !(covered > 0)) continue;
          const share = single ? 1 : covered / whole;
          const offset = Math.hypot(i + 0.5 - u, j + 0.5 - v);
          const fraction = radiusPx ? Math.min(1, offset / radiusPx) : 0;
          const nearM = Math.max(0, distM - radiusM * Math.sqrt(Math.max(0, 1 - fraction * fraction)));
          const cov = transparent ? 0 : Math.min(1, covered);
          const pIdx = j * width + i;
          let list = pixelPoints.get(pIdx);
          if (!list) { list = []; pixelPoints.set(pIdx, list); }
          list.push({
            irradR: irrad[0] * share,
            irradG: irrad[1] * share,
            irradB: irrad[2] * share,
            distM: nearM,
            cov,
            emitterId,
          });
          primitiveCount++;
        }
      }
      return;
    }
    const isOpaque = !transparent && area >= 1;
    if (isOpaque) hasOpaque = true;
    const off = prims.vec4Count;
    prims.push4(centreM[0], centreM[1], centreM[2], radiusM);
    prims.push4u(irrad[0], irrad[1], irrad[2], emitterId);
    prims.push4Bits(whole, flags, motionPx?.[0] ?? 0, motionPx?.[1] ?? 0, 2);
    bin(PRIM_KIND.point, off, { left, top, right, bottom }, Math.max(0, distM - radiusM), isOpaque);
  };

  for (let i = 0; i < scene.points.length; i++) {
    const pt = scene.points[i]!;
    if (pt.lampOnly) continue;
    const emitterId = pt.emitterId ?? scene.emitterId(pt.address);
    binPoint(pt.centreM, pt.radiusM, pt.irradianceWm2, emitterId, !!pt.transparent, pt.motionPx);
  }

  const binFramePoint = (
    frameIdx: number,
    position: Vector3,
    unitM: number,
    radiusM: number,
    powerW: readonly [number, number, number],
    emitterId: number,
    transparent: boolean,
    volumeWhenResolved: boolean,
    perSr: number,
    motionPx?: readonly [number, number],
  ) => {
    const part = axisOf(frameIdx);
    const centreM = scale(part.camera(sub(position, part.eye)), unitM);
    const distM = len(centreM);
    if (volumeWhenResolved && (radiusM * focalPx >= 0.5 * distM || radiusM >= distM)) {
      const rect = projectCameraBox(scene.view, centreM, radiusM);
      const clipped = clipBounds(rect, width, height);
      if (!clipped) return;
      const off = prims.vec4Count;
      const flags = (transparent ? 1 : 0) | 2;
      prims.push4(position[0], position[1], position[2], radiusM);
      prims.push4u(powerW[0], powerW[1], powerW[2], emitterId);
      prims.push4Bits(unitM, frameIdx & 0x3fffffff, flags, perSr, 6);
      bin(PRIM_KIND.framePoint, off, clipped, Math.max(0, distM - radiusM), false);
    } else if (distM > radiusM) {
      const irrad: [number, number, number] = [
        irradianceWm2(powerW[0], distM),
        irradianceWm2(powerW[1], distM),
        irradianceWm2(powerW[2], distM),
      ];
      binPoint(centreM, radiusM, irrad, emitterId, transparent, motionPx);
    }
  };

  for (let i = 0; i < scene.framePoints.length; i++) {
    const fp = scene.framePoints[i]!;
    const emitterId = fp.emitterId ?? scene.emitterId(fp.address);
    binFramePoint(fp.frame, fp.position, fp.unitM, fp.radiusM, fp.powerW, emitterId, !!fp.transparent, !!fp.volumeWhenResolved, fp.perSr ?? (1 / (4 * Math.PI)), fp.motionPx);
  }
  for (let b = 0; b < scene.framePointBatches.length; b++) {
    const batch = scene.framePointBatches[b]!;
    const f = batch.data;
    const u = new Uint32Array(f.buffer, f.byteOffset, f.length);
    for (let i = 0; i < batch.count; i++) {
      const o = i * 12;
      const flags = u[o + 10]!;
      binFramePoint(
        u[o + 9]! & 0x3fffffff,
        [f[o]!, f[o + 1]!, f[o + 2]!],
        f[o + 8]!,
        f[o + 3]!,
        [f[o + 4]!, f[o + 5]!, f[o + 6]!],
        u[o + 7]!,
        (flags & 1) !== 0,
        (flags & 2) !== 0,
        f[o + 11]!,
      );
    }
  }

  const pixelCount = width * height;
  const coalescedSaved = new Uint32Array(pixelCount);
  let totalPtSlots = 0;
  const finalizedPixels = new Map<number, CpuPixelPoint[]>();
  for (const [pIdx, list] of pixelPoints) {
    if (list.length <= MAX_PIXEL_POINT_SLOTS) {
      list.sort((a, b) => a.distM - b.distM || a.emitterId - b.emitterId);
      finalizedPixels.set(pIdx, list);
      totalPtSlots += list.length;
    } else {
      let minD = Infinity, maxD = 0;
      for (let i = 0; i < list.length; i++) {
        const d = list[i]!.distM;
        if (d < minD) minD = d;
        if (d > maxD) maxD = d;
      }
      const logMin = Math.log2(Math.max(minD, 1e-30));
      const logMax = Math.log2(Math.max(maxD, 1e-30));
      const span = logMax - logMin;
      const slices: { r: number; g: number; b: number; sumW: number; sumWD: number; minD: number; maxD: number; tau: number; cnt: number }[] = Array.from(
        { length: MAX_PIXEL_POINT_SLOTS },
        () => ({ r: 0, g: 0, b: 0, sumW: 0, sumWD: 0, minD: Infinity, maxD: 0, tau: 0, cnt: 0 }),
      );
      for (let i = 0; i < list.length; i++) {
        const pt = list[i]!;
        const s = span > 1e-6
          ? Math.min(MAX_PIXEL_POINT_SLOTS - 1, Math.floor(Math.max(0, Math.min(0.999999, (Math.log2(Math.max(pt.distM, 1e-30)) - logMin) / span)) * MAX_PIXEL_POINT_SLOTS))
          : 0;
        const sl = slices[s]!;
        sl.r += pt.irradR;
        sl.g += pt.irradG;
        sl.b += pt.irradB;
        const w = Math.max(pt.irradR, pt.irradG, pt.irradB);
        sl.sumW += w;
        sl.sumWD += w * pt.distM;
        if (pt.distM < sl.minD) sl.minD = pt.distM;
        if (pt.distM > sl.maxD) sl.maxD = pt.distM;
        if (pt.cov > 0) sl.tau += -Math.log(Math.max(1e-7, 1 - Math.min(0.9999999, pt.cov)));
        sl.cnt++;
      }
      const merged: CpuPixelPoint[] = [];
      for (let s = 0; s < MAX_PIXEL_POINT_SLOTS; s++) {
        const sl = slices[s]!;
        if (sl.cnt === 0) continue;
        merged.push({
          irradR: sl.r,
          irradG: sl.g,
          irradB: sl.b,
          distM: sl.sumW > 0 ? sl.sumWD / sl.sumW : 0.5 * (sl.minD + sl.maxD),
          cov: sl.tau > 0 ? 1 - Math.exp(-sl.tau) : 0,
          emitterId: 0,
        });
      }
      coalescedSaved[pIdx] = list.length - merged.length;
      finalizedPixels.set(pIdx, merged);
      totalPtSlots += merged.length;
    }
  }

  const totalTileItems = opqEntries.length + nonEntries.length;
  const pxInfoOffset = tileCount * 4 + totalTileItems;
  const ptSlotsOffset = pxInfoOffset + pixelCount;
  const tileWords = ptSlotsOffset + Math.max(8, totalPtSlots * 8);
  const tileData = new Uint32Array(Math.max(4, tileWords));
  const tileFloats = new Float32Array(tileData.buffer);
  const tileDepths = new Float32Array(Math.max(4, pxInfoOffset));
  const tileWork = new Uint32Array(tileCount);
  const opqCursors = new Uint32Array(tileCount);
  const nonCursors = new Uint32Array(tileCount);

  let cursor = tileCount * 4;
  for (let t = 0; t < tileCount; t++) {
    const tx = t % tilesX, ty = Math.floor(t / tilesX);
    const oc = opqCounts[t]!, nc = nonCounts[t]!;
    tileData[4 * t] = packU16Pair(tx * tilePx, ty * tilePx);
    tileData[4 * t + 1] = cursor;
    tileData[4 * t + 2] = oc;
    tileData[4 * t + 3] = nc;
    tileWork[t] = 1 + oc + nc;
    opqCursors[t] = cursor;
    nonCursors[t] = cursor + oc;
    cursor += oc + nc;
  }

  for (let i = 0; i < opqEntries.length; i++) {
    const t = opqTileIds.u32[i]!;
    const at = opqCursors[t]!++;
    tileData[at] = opqEntries.u32[i]!;
    tileDepths[at] = opqDepths.f32[i]!;
  }
  for (let i = 0; i < nonEntries.length; i++) {
    const t = nonTileIds.u32[i]!;
    const at = nonCursors[t]!++;
    tileData[at] = nonEntries.u32[i]!;
    tileDepths[at] = nonDepths.f32[i]!;
  }
  for (let t = 0; t < tileCount; t++) {
    const start = tileData[4 * t + 1]!;
    const oc = tileData[4 * t + 2]!;
    const nc = tileData[4 * t + 3]!;
    if (oc > 1) heapsortTileSlice(tileData, tileDepths, start, oc);
    if (nc > 1) heapsortTileSlice(tileData, tileDepths, start + oc, nc);
  }

  let slotCursor = 0;
  for (const [pIdx, list] of finalizedPixels) {
    if (list.length === 0) continue;
    tileData[pxInfoOffset + pIdx] = ((slotCursor << 4) | list.length) >>> 0;
    for (let k = 0; k < list.length; k++) {
      const pt = list[k]!;
      const dst = ptSlotsOffset + (slotCursor + k) * 8;
      tileFloats[dst] = pt.irradR;
      tileFloats[dst + 1] = pt.irradG;
      tileFloats[dst + 2] = pt.irradB;
      tileFloats[dst + 3] = pt.distM;
      tileFloats[dst + 4] = pt.cov;
      tileData[dst + 5] = pt.emitterId >>> 0;
      tileData[dst + 6] = 0;
      tileData[dst + 7] = 0;
    }
    slotCursor += list.length;
  }

  const farRadianceWm2Sr: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < scene.far.length; i++) {
    const r = scene.far[i]!.radianceWm2Sr;
    farRadianceWm2Sr[0] += r[0];
    farRadianceWm2Sr[1] += r[1];
    farRadianceWm2Sr[2] += r[2];
  }

  const views = view && view.rows.count > 0
    ? new Float32Array(view.rows.floats.subarray(0, view.rows.count * view.rows.stride))
    : defaultViewRows(scene.view);
  const primitives = prims.copyUsed(4);
  const packedCloudBricks = cloudBricks.copyUsed(8);
  const surfaceHits = packSurfaceGrid(scene.surfaceHits, surfArena).slice();
  const hasSurfaceHits = !!scene.surfaceHits;

  const largest = Math.max(
    views.byteLength,
    tileData.byteLength,
    primitives.byteLength,
    packedCloudBricks.byteLength,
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
    pxInfoOffset,
    ptSlotsOffset,
    customFirst,
    customCount,
    hasSurfaceHits,
    hasOpaque,
    farRadianceWm2Sr,
    views,
    tileData,
    primitives,
    cloudBricks: packedCloudBricks,
    surfaceHits,
    volumeStore: volumes.whole(),
    tileWork,
    coalescedSaved,
  });
}

const BIN_UNIFORM_BYTES = 80;
export const COMPOSE_UNIFORM_BYTES = 112;

export function binUniformWords(
  layout: BinLayout,
  focalPx: number,
  chunk: Pick<DispatchChunk, 'start' | 'count' | 'auxStart' | 'auxCount'> = { start: 0, count: layout.primCount, auxStart: 0, auxCount: 0 },
  webSpan?: PackedMatter['webSpan'],
  into = new ArrayBuffer(BIN_UNIFORM_BYTES),
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(into, 0, BIN_UNIFORM_BYTES / 4);
  const floats = new Float32Array(words.buffer);
  words[0] = layout.width;
  words[1] = layout.height;
  words[2] = layout.tilePx;
  words[3] = layout.tilesX;
  words[4] = layout.tilesY;
  words[5] = layout.primCount;
  words[6] = layout.maxTileItems;
  words[7] = layout.maxPtSlots;
  floats[8] = focalPx;
  words[9] = layout.pxInfoOffset;
  words[10] = layout.ptSlotsOffset;
  words[11] = layout.maxWidePrims;
  words[12] = chunk.start >>> 0;
  words[13] = chunk.count >>> 0;
  words[14] = chunk.auxStart >>> 0;
  words[15] = chunk.auxCount >>> 0;
  words[16] = webSpan?.firstPrimitive ?? layout.primCount;
  words[17] = webSpan?.firstRow ?? 0;
  return words;
}

export interface SpaceRuns {
  readonly run: number;
  readonly runs: number;
}

/** `all`: one ray for each block; `next`: another one in each block; `missing`: one in the blocks that hold none. */
export const LIVE_RAYS = ['all', 'next', 'missing'] as const;
export type LiveRays = typeof LIVE_RAYS[number];

export function composeUniformWords(
  packed: Pick<PackedLightScene, 'width' | 'height' | 'tilePx' | 'lampCount' | 'hasSurfaceHits' | 'hasOpaque' | 'focalPx' | 'farRadianceWm2Sr' | 'pxInfoOffset' | 'ptSlotsOffset' | 'customFirst' | 'customCount'>,
  firstTile: number,
  tileBatch: number,
  stride = 1,
  phase = 0,
  live: LiveRays = 'all',
  round = 0,
  reading = 0,
  spaces: SpaceRuns = { run: 0, runs: 0 },
  spread = 1,
  area?: TileArea,
  into = new ArrayBuffer(COMPOSE_UNIFORM_BYTES),
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(into, 0, COMPOSE_UNIFORM_BYTES / 4);
  words.fill(0);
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
  words[12] = Math.max(1, stride);
  words[13] = phase >>> 0;
  words[14] = LIVE_RAYS.indexOf(live) | spread << 2;
  words[15] = packed.pxInfoOffset >>> 0;
  words[16] = packed.ptSlotsOffset >>> 0;
  words[17] = MAX_HETERO_SUBSTEPS >>> 0;
  words[18] = round >>> 0;
  words[19] = reading >>> 0;
  words[20] = spaces.run;
  words[21] = spaces.runs;
  words[22] = packed.customFirst;
  words[23] = packed.customCount;
  if (area) words.set([area.left | area.top << 16, area.wide | area.high << 16], 24);
  return words;
}

/** Left, top, right and bottom, the last two outside. */
export type PixelRect = readonly [number, number, number, number];
export const RENEW_RECTS = 8;

export function reprojectUniformWords(
  width: number,
  height: number,
  hasHistory: boolean,
  resetHistory: boolean,
  focalPx: number,
  prevFocalPx: number,
  frameIndex: number,
  hasSurfaceHits: boolean,
  prevRightFromCurr: readonly [number, number, number],
  prevDownFromCurr: readonly [number, number, number],
  prevBackFromCurr: readonly [number, number, number],
  deltaEyePrevCamM: readonly [number, number, number],
  rowStart = 0,
  rowCount = height,
  renew: readonly PixelRect[] = [],
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(28 + 4 * RENEW_RECTS);
  const floats = new Float32Array(words.buffer);
  words[0] = width;
  words[1] = height;
  words[2] = hasHistory ? 1 : 0;
  words[3] = resetHistory ? 1 : 0;
  floats[4] = focalPx;
  floats[5] = prevFocalPx;
  words[6] = frameIndex >>> 0;
  words[7] = hasSurfaceHits ? 1 : 0;
  floats[8] = prevRightFromCurr[0];
  floats[9] = prevRightFromCurr[1];
  floats[10] = prevRightFromCurr[2];
  floats[12] = prevDownFromCurr[0];
  floats[13] = prevDownFromCurr[1];
  floats[14] = prevDownFromCurr[2];
  floats[16] = prevBackFromCurr[0];
  floats[17] = prevBackFromCurr[1];
  floats[18] = prevBackFromCurr[2];
  floats[20] = deltaEyePrevCamM[0];
  floats[21] = deltaEyePrevCamM[1];
  floats[22] = deltaEyePrevCamM[2];
  words[24] = rowStart >>> 0;
  words[25] = rowCount >>> 0;
  words[26] = renew.length;
  renew.forEach((rect, i) => words.set(rect, 28 + 4 * i));
  return words;
}

export interface PointsPlace { readonly pxInfoOffset: number; readonly ptSlotsOffset: number; readonly focalPx: number }

export function resolveUniformWords(
  width: number,
  height: number,
  stride: number,
  hasSurfaceHits: boolean,
  rowStart = 0,
  rowCount = height,
  leftAt = 0,
  points: PointsPlace = { pxInfoOffset: 0, ptSlotsOffset: 0, focalPx: 1 },
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(12);
  words[0] = width;
  words[1] = height;
  words[2] = Math.max(1, stride);
  words[3] = hasSurfaceHits ? 1 : 0;
  words[4] = rowStart >>> 0;
  words[5] = rowCount >>> 0;
  words[6] = leftAt >>> 0;
  words[7] = points.pxInfoOffset >>> 0;
  words[8] = points.ptSlotsOffset >>> 0;
  new Float32Array(words.buffer)[9] = points.focalPx;
  return words;
}
