import { skyDomeSunCamDir, sunFluxFromSky, writeDome } from './skylight';
import { dot, len, scale, unit, type Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { failed, succeeded, unhandled } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import { SURFACE_HIT_FLOATS } from '../picture/contract';
import { RADIANCE_PIXEL_BYTES } from '../picture/pack';
import { packClearPassMask, type ClearScene, type WaveFieldRecord } from './contract';
import { fresnel } from '../../../core/physics/light/fresnel.twin';
import { bandWavelengthsUm, snellBend } from './optics';
import { u32AsF32, packU16Pair } from './words';
import { writeInterfaces } from './interfaces';
import { writeEmitters } from './emitters';
import { liquidPhaseBins } from './phase-bins';
import { writeSuspensions } from './suspension';
import { writeGrids } from './grids';

function waveMaxAmplitudeM(wave: WaveFieldRecord): number {
  let sum = wave.microRippleAmp * 1.9;
  for (const h of wave.harmonics) sum += Math.abs(h.amplitudeM);
  return Math.max(1e-4, sum);
}

export const CLEAR_WORK_WORDS = 8;
export const CLEAR_UNIFORM_WORDS = 24;
export const CLEAR_LAMP_STRIDE_VEC4 = 3;
export const CLEAR_MAT_STRIDE_VEC4 = 8;
export const CLEAR_SURF_STRIDE_VEC4 = 8;
export const CLEAR_MED_STRIDE_VEC4 = 8;
export const CLEAR_WAVE_STRIDE_VEC4 = 27;

export interface PackedClearScene {
  readonly width: number;
  readonly height: number;
  readonly focalPx: number;
  readonly tilePx: number;
  readonly tilesX: number;
  readonly tilesY: number;
  readonly tileCount: number;
  readonly lampCount: number;
  readonly clearSurfCount: number;
  readonly clearMedCount: number;
  readonly lightSurfCount: number;
  readonly lightVolCount: number;
  readonly lightPtCount: number;
  readonly waveCount: number;
  readonly hitStride: number;
  readonly hasSky: boolean;
  readonly passMask: number;
  readonly maxBounces: number;
  readonly waterlineRadiusM: number;
  readonly wavelengthsUm: readonly [number, number, number];
  readonly farRadianceWm2Sr: readonly [number, number, number];
  readonly tileData: Uint32Array<ArrayBuffer>;
  readonly primitives: Float32Array<ArrayBuffer>;
  readonly materials: Float32Array<ArrayBuffer>;
  readonly surfaceHits: Float32Array<ArrayBuffer>;
  readonly tileWork: Uint32Array;
}

export function packClearScene(
  scene: ClearScene,
  limitBytes: number,
  tilePx: number = VT_INTERIOR,
): Answer<PackedClearScene> {
  const { width, height, focalPx } = scene.view;
  if (!(width > 0 && height > 0 && focalPx > 0 && tilePx > 0)) {
    return failed({ kind: 'outside-law', law: 'clear-picture', says: 'Supply positive image dimensions, focal length and tile width.' });
  }
  const radianceBytes = width * height * RADIANCE_PIXEL_BYTES;
  if (radianceBytes > limitBytes) {
    return failed({ kind: 'outside-law', law: 'clear-limit', says: 'Reduce the image size to fit the device storage limit.' });
  }

  const prims: number[] = [];
  const mats: number[] = [];
  const tailChunks: Float32Array[] = [];
  let tailVec4Count = 0;
  const pushVec4 = (a: number, b: number, c: number, d: number) => { prims.push(a, b, c, d); };
  const pushMat4 = (a: number, b: number, c: number, d: number) => { mats.push(a, b, c, d); };
  const nextVec4 = () => (prims.length >>> 2) + tailVec4Count;
  const pushFloat4Chunk = (src: Float32Array): number => {
    const startOff = nextVec4();
    const padded = ((src.length + 3) & ~3);
    if (padded === src.length) {
      tailChunks.push(src);
    } else {
      const buf = new Float32Array(padded);
      buf.set(src);
      tailChunks.push(buf);
    }
    tailVec4Count += padded >>> 2;
    return startOff;
  };
  const pushRgbToVec4Chunk = (rgb: Float32Array, scaleFactor: number): number => {
    const startOff = nextVec4();
    const count = Math.floor(rgb.length / 3);
    const buf = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      buf[4 * i] = rgb[3 * i]! * scaleFactor;
      buf[4 * i + 1] = rgb[3 * i + 1]! * scaleFactor;
      buf[4 * i + 2] = rgb[3 * i + 2]! * scaleFactor;
    }
    tailChunks.push(buf);
    tailVec4Count += count;
    return startOff;
  };

  pushVec4(0, 0, 0, 0);
  pushVec4(0, 0, 0, 0);
  pushVec4(0, 0, 0, 0);
  pushVec4(0, 0, 0, 0);
  pushVec4(0, 0, 0, 0);

  const lampsOff = nextVec4();
  let lampCount = 0;
  // source: dive/scenes.rs sun_in, irradiance on the horizontal plane carried through Snell refraction.
  const directional = (direction: Vector3, irradianceWm2: Vec3, emitter: number, radiusRad = 0) => {
    const dir = unit(direction);
    pushVec4(...dir, 1 + radiusRad);
    pushVec4(...irradianceWm2, u32AsF32(emitter));
    const field = scene.lightField;
    if (field && !field.field.iceCovered && dot(dir, field.up) > 0) {
      const up = unit(field.up);
      const cosAir = dot(dir, up);
      const index = field.field.water.refractiveIndex;
      const bent = snellBend(scale(dir, -1), up, 1 / index);
      const passed = scene.causticNet ? 1 : 1 - fresnel(cosAir, index);
      pushVec4(...scale(bent.direction, -1), passed * cosAir / bent.cosTransmitted);
    } else {
      pushVec4(0, 0, 0, 0);
    }
    lampCount++;
  };
  for (const lamp of scene.light.lamps) {
    const eId = lamp.emitterId ?? scene.light.emitterId(lamp.address);
    if (lamp.positionM && lamp.powerW) {
      pushVec4(lamp.positionM[0], lamp.positionM[1], lamp.positionM[2], 0);
      pushVec4(lamp.powerW[0], lamp.powerW[1], lamp.powerW[2], u32AsF32(eId));
      pushVec4(0, 0, 0, 0);
      lampCount++;
    } else if (lamp.direction && lamp.irradianceWm2) {
      directional(lamp.direction, lamp.irradianceWm2, eId);
    }
  }
  for (const spot of scene.spotLamps) {
    if (!(spot.hotRad > 0 && spot.hotRad <= spot.edgeRad && spot.edgeRad <= Math.PI && len(spot.direction) > 0)) {
      return failed({ kind: 'outside-law', law: 'clear-lamp', says: 'Give the lamp a direction and positive inner and outer half angles in increasing order up to π.' });
    }
    const eId = spot.emitterId ?? scene.light.emitterId(spot.address);
    const dir = unit(spot.direction);
    // source: dive/trace.rs lamp, spectral tilt around 550 nm.
    const intensity = bandWavelengthsUm(scene.bands).map((um, i) =>
      spot.intensityWPerSr[i]! * Math.max(0.1, 1 + (1 - spot.warmth) * (um - 0.55) / 0.18));
    pushVec4(...spot.positionM, -spot.edgeRad);
    pushVec4(intensity[0]!, intensity[1]!, intensity[2]!, u32AsF32(eId));
    pushVec4(...dir, spot.hotRad);
    lampCount++;
  }
  if (scene.sky && (scene.sky.sunRadianceWm2Sr[0]! > 0 || scene.sky.sunRadianceWm2Sr[1]! > 0 || scene.sky.sunRadianceWm2Sr[2]! > 0)) {
    directional(scene.sky.sunDir, sunFluxFromSky(scene.sky), 0, scene.sky.sunDiscRad);
  } else if (scene.skyDome && (scene.skyDome.dome.sunIrradianceRgb[0]! > 0 || scene.skyDome.dome.sunIrradianceRgb[1]! > 0 || scene.skyDome.dome.sunIrradianceRgb[2]! > 0)) {
    directional(skyDomeSunCamDir(scene.skyDome), scene.skyDome.dome.sunIrradianceRgb, 0, scene.skyDome.dome.sunDiscRad);
  }

  const clearSurfsOff = nextVec4();
  writeInterfaces(scene, pushVec4, pushMat4, mats);

  const grains = writeSuspensions(scene.clearMedia, nextVec4, pushVec4);
  if (!grains.ok) return grains;
  const clearMedsOff = nextVec4();
  for (let mi = 0; mi < scene.clearMedia.length; mi++) {
    const med = scene.clearMedia[mi]!;
    const s = med.shape;
    let shapeType = 0;
    let p0: [number, number, number, number] = [0, 0, 0, 0];
    let p1x = 0;
    let p1y = 0;
    let p1z = 0;
    let waveSlot = 0;
    if (s.type === 'half-space') {
      shapeType = 0;
      const n = unit(s.normal);
      p0 = [n[0], n[1], n[2], s.offsetM];
      if (s.waveIndex !== undefined) waveSlot = s.waveIndex + 1;
    } else if (s.type === 'box') {
      shapeType = 1;
      p0 = [s.leastM[0], s.leastM[1], s.leastM[2], 0];
      p1x = s.mostM[0];
      p1y = s.mostM[1];
      p1z = s.mostM[2];
    } else if (s.type === 'sphere') {
      shapeType = 2;
      p0 = [s.centreM[0], s.centreM[1], s.centreM[2], s.radiusM];
    } else if (s.type === 'plume') {
      return failed({ kind: 'part-not-in-yet', what: 'Vent plume density at ' + med.address });
    } else if (s.type === 'slab') {
      shapeType = 3;
      const lo = s.bounds ? packU16Pair(Math.max(0, Math.floor(s.bounds.left)), Math.max(0, Math.floor(s.bounds.top))) : 0;
      const hi = s.bounds ? packU16Pair(Math.min(width, Math.ceil(s.bounds.right)), Math.min(height, Math.ceil(s.bounds.bottom))) : packU16Pair(width, height);
      p0 = [s.fromM, s.toM, u32AsF32(lo), u32AsF32(hi)];
    } else return unhandled(s);
    const causticSlot = med.causticWaveIndex !== undefined ? med.causticWaveIndex + 1 : 0;
    const hasDensity = med.density ? 1 : 0;
    const hasBoundary = scene.clearSurfaces.some(sf => sf.optical.dielectricBoundary && sf.interiorMediumIndex === mi) ? 1 : 0;
    const densitySeed = (med.density?.seed ?? 0) & 0xffff;
    const meta = (shapeType & 0xf)
      | (hasDensity << 4)
      | (hasBoundary << 5)
      | ((causticSlot & 0xf) << 8)
      | ((waveSlot & 0xf) << 12)
      | (densitySeed << 16);
    const eId = med.emitterId ?? (med.emissionWm3Sr.some(x => x > 0) ? scene.light.emitterId(med.address) : 0);
    pushVec4(p0[0], p0[1], p0[2], p0[3]);
    pushVec4(p1x, p1y, p1z, med.refractiveIndex);
    pushVec4(med.absorptionPerM[0], med.absorptionPerM[1], med.absorptionPerM[2], med.asymmetryG);
    pushVec4(med.scatteringPerM[0], med.scatteringPerM[1], med.scatteringPerM[2], u32AsF32(grains.value[mi]!));
    pushVec4(med.molecularScatteringPerM[0], med.molecularScatteringPerM[1], med.molecularScatteringPerM[2], med.causticPlaneOffsetM ?? (s.type === 'half-space' ? s.offsetM : 0));
    pushVec4(med.emissionWm3Sr[0], med.emissionWm3Sr[1], med.emissionWm3Sr[2], u32AsF32(meta));
    pushVec4(med.ambientIrradianceWm2[0], med.ambientIrradianceWm2[1], med.ambientIrradianceWm2[2], u32AsF32(eId));
    pushVec4(
      med.density?.baseHeightM ?? 0,
      med.density?.heightScaleM ?? 0,
      med.density?.noiseScaleM ?? 1,
      med.density?.noiseContrast ?? 0,
    );
  }

  const { lightSurfsOff, lightVolsOff, lightPtsOff, lightPtCount } = writeEmitters(scene, pushVec4, nextVec4);

  const wavesOff = nextVec4();
  for (const wave of scene.waves) {
    const count = Math.min(12, wave.harmonics.length);
    pushVec4(u32AsF32(count), wave.subpixelSlopeVar, wave.microRippleAmp, wave.microRippleScaleM);
    pushVec4(wave.foamThreshold, wave.meniscusHeightM, u32AsF32(wave.seed >>> 0), waveMaxAmplitudeM(wave));
    pushVec4(wave.foamAlbedo[0], wave.foamAlbedo[1], wave.foamAlbedo[2], 0);
    for (let h = 0; h < 12; h++) {
      const item = wave.harmonics[h];
      if (item) {
        pushVec4(item.dirX, item.dirY, item.wavenumberPerM, item.amplitudeM);
        pushVec4(item.phaseRad, item.steepness, 0, 0);
      } else {
        pushVec4(0, 0, 0, 0);
        pushVec4(0, 0, 0, 0);
      }
    }
  }

  const skyOff = nextVec4();
  if (scene.sky) {
    const up = unit(scene.sky.up);
    const sun = unit(scene.sky.sunDir);
    pushVec4(up[0], up[1], up[2], scene.sky.sunDiscRad);
    pushVec4(scene.sky.zenithWm2Sr[0], scene.sky.zenithWm2Sr[1], scene.sky.zenithWm2Sr[2], 0);
    pushVec4(scene.sky.horizonWm2Sr[0], scene.sky.horizonWm2Sr[1], scene.sky.horizonWm2Sr[2], 0);
    pushVec4(scene.sky.groundWm2Sr[0], scene.sky.groundWm2Sr[1], scene.sky.groundWm2Sr[2], 0);
    pushVec4(sun[0], sun[1], sun[2], 0);
    pushVec4(scene.sky.sunRadianceWm2Sr[0], scene.sky.sunRadianceWm2Sr[1], scene.sky.sunRadianceWm2Sr[2], 0);
  }

  const filmOff = nextVec4();
  const channels = scene.bands.channels;
  let offset = channels.length;
  for (const channel of channels) {
    pushVec4(offset, channel.length, 0, 0);
    offset += channel.length;
  }
  for (const channel of channels) {
    const total = channel.reduce((sum, [, weight]) => sum + weight, 0);
    if (!(total > 0)) return failed({ kind: 'outside-law', law: 'clear-film', says: 'Supply a positive total response for each band.' });
    for (const [um, weight] of channel) pushVec4(um / (1 + scene.bands.z), weight / total, 0, 0);
  }

  const phaseOff = nextVec4();
  if (scene.clearMedia.length > 0) {
    pushVec4(liquidPhaseBins.length / 4, 0, 0, 0);
    pushFloat4Chunk(liquidPhaseBins);
  }
  const skyDomeOff = writeDome(scene, nextVec4, pushFloat4Chunk);
  const grids = writeGrids(scene, lampCount, nextVec4, pushFloat4Chunk, pushRgbToVec4Chunk);
  if (!grids.ok) return grids;
  const { wavePagesOff, wavePageCount, foamLaceOff, causticNetOff, lightFieldOff, sdfBricksOff, sdfBrickCount, rippleTileOff } = grids.value;

  prims[0] = u32AsF32(lampsOff);
  prims[1] = u32AsF32(clearSurfsOff);
  prims[2] = u32AsF32(clearMedsOff);
  prims[3] = u32AsF32(lightSurfsOff);
  prims[4] = u32AsF32(lightVolsOff);
  prims[5] = u32AsF32(lightPtsOff);
  prims[6] = u32AsF32(wavesOff);
  prims[7] = u32AsF32(skyOff);
  prims[8] = u32AsF32(skyDomeOff);
  prims[9] = u32AsF32(wavePagesOff);
  prims[10] = u32AsF32(causticNetOff);
  prims[11] = u32AsF32(lightFieldOff);
  prims[12] = u32AsF32(sdfBricksOff);
  prims[13] = u32AsF32(sdfBrickCount);
  prims[14] = u32AsF32(wavePageCount);
  prims[15] = u32AsF32(rippleTileOff);
  prims[16] = u32AsF32(foamLaceOff);
  prims[17] = u32AsF32(CLEAR_LAMP_STRIDE_VEC4);
  prims[18] = u32AsF32(filmOff);
  prims[19] = u32AsF32(phaseOff);

  const tilesX = Math.ceil(width / tilePx);
  const tilesY = Math.ceil(height / tilePx);
  const tileCount = tilesX * tilesY;
  const tileData = new Uint32Array(Math.max(4, tileCount * 4));
  const tileWork = new Uint32Array(tileCount);
  const workPerTile = 1 + scene.clearSurfaces.length + scene.clearMedia.length + scene.light.surfaces.length + scene.light.volumes.length + lightPtCount + sdfBrickCount;
  for (let t = 0; t < tileCount; t++) {
    const tx = t % tilesX;
    const ty = Math.floor(t / tilesX);
    tileData[4 * t] = packU16Pair(tx * tilePx, ty * tilePx);
    tileData[4 * t + 1] = 0;
    tileData[4 * t + 2] = 0;
    tileData[4 * t + 3] = 0;
    tileWork[t] = workPerTile;
  }

  const farRadianceWm2Sr: [number, number, number] = [0, 0, 0];
  for (const item of scene.light.far) {
    for (let c = 0; c < 3; c++) farRadianceWm2Sr[c]! += item.radianceWm2Sr[c]!;
  }

  const totalFloats = Math.max(16, prims.length + tailVec4Count * 4);
  const primitives = new Float32Array(totalFloats);
  primitives.set(prims, 0);
  let writePos = prims.length;
  for (const chunk of tailChunks) {
    primitives.set(chunk, writePos);
    writePos += chunk.length;
  }
  const materials = new Float32Array(Math.max(8, mats.length));
  if (mats.length) materials.set(mats);
  const grid = scene.light.surfaceHits;
  const hitStride = grid ? grid.strideFloats ?? (grid.data.length === width * height * 16 ? 16 : SURFACE_HIT_FLOATS) : 0;
  if (grid && (grid.width !== width || grid.height !== height || grid.data.length !== width * height * hitStride)) {
    return failed({ kind: 'outside-law', law: 'clear-hits', says: 'Supply one complete surface hit per picture pixel.' });
  }
  const surfaceHits = scene.light.surfaceHits ? new Float32Array(scene.light.surfaceHits.data) : new Float32Array(4);

  const largest = Math.max(tileData.byteLength, primitives.byteLength, materials.byteLength, surfaceHits.byteLength);
  if (largest > limitBytes) {
    return failed({ kind: 'outside-law', law: 'clear-limit', says: 'Reduce visible clear primitives to fit the device storage limit.' });
  }

  const wavelengthsUm = bandWavelengthsUm(scene.bands);
  return succeeded({
    width,
    height,
    focalPx,
    tilePx,
    tilesX,
    tilesY,
    tileCount,
    lampCount,
    clearSurfCount: scene.clearSurfaces.length,
    clearMedCount: scene.clearMedia.length,
    lightSurfCount: scene.light.surfaces.length,
    lightVolCount: scene.light.volumes.length,
    lightPtCount,
    waveCount: scene.waves.length,
    hitStride,
    hasSky: !!scene.sky,
    passMask: packClearPassMask(scene.passes, scene.viewMode),
    maxBounces: Math.max(0, Math.min(4, Math.floor(scene.maxBounces))),
    waterlineRadiusM: scene.waterlineRadiusM,
    wavelengthsUm: [wavelengthsUm[0], wavelengthsUm[1], wavelengthsUm[2]],
    farRadianceWm2Sr,
    tileData,
    primitives,
    materials,
    surfaceHits,
    tileWork,
  });
}

export function clearUniformWords(packed: PackedClearScene, firstTile: number, tileBatch: number): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(CLEAR_UNIFORM_WORDS);
  const floats = new Float32Array(words.buffer);
  words[0] = packed.width;
  words[1] = packed.height;
  words[2] = packed.tilePx;
  words[3] = firstTile;
  words[4] = tileBatch;
  words[5] = packed.lampCount;
  words[6] = packed.passMask;
  words[7] = packed.maxBounces;
  floats[8] = packed.focalPx;
  floats[9] = packed.farRadianceWm2Sr[0];
  floats[10] = packed.farRadianceWm2Sr[1];
  floats[11] = packed.farRadianceWm2Sr[2];
  words[12] = packed.clearSurfCount;
  words[13] = packed.clearMedCount;
  words[14] = packed.lightSurfCount;
  words[15] = packed.lightVolCount;
  words[16] = packed.lightPtCount;
  words[17] = packed.waveCount;
  words[18] = packed.hitStride / 4;
  words[19] = packed.hasSky ? 1 : 0;
  floats[20] = packed.waterlineRadiusM;
  floats[21] = packed.wavelengthsUm[0];
  floats[22] = packed.wavelengthsUm[1];
  floats[23] = packed.wavelengthsUm[2];
  return words;
}
