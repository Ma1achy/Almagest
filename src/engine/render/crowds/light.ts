import { each } from '../../../core/math/geometry/components';
import { add, cross, dot, PI, rotate, sub, unit, type Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { POINT_PX } from '../../run/level/choose';
import type { FlatView } from '../debug-picture/view';
import type { LightScene, SurfaceHitGrid } from '../picture/contract';
import { frameSight, type Sight } from '../picture/projection';
import type { CrowdSceneInput, SurvivingInstance } from './types';

export interface CrowdMeshGeometry {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly colors?: Float32Array;
}

export interface CrowdLightLighting {
  readonly sunDir: Vector3;
  readonly sunIrradianceWm2: Vec3;
  readonly skyIrradianceWm2: Vec3;
}

export interface CrowdLightEmission {
  readonly surfaceGivers: number;
  readonly pointGivers: number;
  readonly trianglesEmitted: number;
}

const INV_PI_FACTOR = 1 / PI;

function frameMetres(view: FlatView | undefined, frameIndex: number): number {
  if (!view || frameIndex >= view.rows.count) return 1;
  const scale = view.rows.floats[frameIndex * view.rows.stride + 15]!;
  return scale > 0 ? scale : 1;
}

function placedInstance(input: CrowdSceneInput, item: SurvivingInstance, sight: Sight, metres: number) {
  const inst = input.instances[item.instanceIndex]!;
  const cell = input.cells[inst.cellIndex]!;
  const arch = input.archetypes[item.archetypeIndex]!;
  const lod = arch.lods[item.lodIndex]!;
  const grow = Math.max(0.05, item.growShare);
  const isSolid = inst.opaque ?? true;
  const share = isSolid ? 1 : item.growShare;
  const offset = inst.parentOffset ?? [0, 0, 0];
  const lowerM = isSolid ? lod.lowerM + cell.coarseLowerM : 0;
  const lowerVec = rotate(inst.rotation, [0, -lowerM, 0]);
  const grownPos: Vector3 = [
    inst.position[0] + (1 - item.growShare) * offset[0],
    inst.position[1] + (1 - item.growShare) * offset[1],
    inst.position[2] + (1 - item.growShare) * offset[2],
  ];
  const relUnits = sub(grownPos, sight.eye);
  const relM: Vector3 = [
    relUnits[0] * metres + lowerVec[0],
    relUnits[1] * metres + lowerVec[1],
    relUnits[2] * metres + lowerVec[2],
  ];
  const emittedScale = inst.emittedScale ?? 0;
  const emittedWm2Sr: Vec3 = [
    arch.emittedWm2Sr[0] * emittedScale * share,
    arch.emittedWm2Sr[1] * emittedScale * share,
    arch.emittedWm2Sr[2] * emittedScale * share,
  ];
  return { inst, cell, arch, lod, grow, share, relM, emittedScale, emittedWm2Sr };
}

function transformedTriangle(
  mesh: CrowdMeshGeometry,
  triOffset: number,
  relM: Vector3,
  rotation: readonly [number, number, number, number],
  scaleM: number,
  sight: Sight,
  sunUnit: Vector3,
  nearM: number,
) {
  const ia = mesh.indices[triOffset]! * 3;
  const ib = mesh.indices[triOffset + 1]! * 3;
  const ic = mesh.indices[triOffset + 2]! * 3;
  const va = add(relM, rotate(rotation, [mesh.positions[ia]! * scaleM, mesh.positions[ia + 1]! * scaleM, mesh.positions[ia + 2]! * scaleM]));
  const vb = add(relM, rotate(rotation, [mesh.positions[ib]! * scaleM, mesh.positions[ib + 1]! * scaleM, mesh.positions[ib + 2]! * scaleM]));
  const vc = add(relM, rotate(rotation, [mesh.positions[ic]! * scaleM, mesh.positions[ic + 1]! * scaleM, mesh.positions[ic + 2]! * scaleM]));
  const aM = sight.camera(va);
  const bM = sight.camera(vb);
  const cM = sight.camera(vc);
  if (aM[2] <= nearM || bM[2] <= nearM || cM[2] <= nearM) return;
  const faceNorm = unit(cross(sub(vb, va), sub(vc, va)));
  const na = mesh.normals.length >= ia + 3
    ? unit(rotate(rotation, [mesh.normals[ia]!, mesh.normals[ia + 1]!, mesh.normals[ia + 2]!]))
    : faceNorm;
  const nb = mesh.normals.length >= ib + 3
    ? unit(rotate(rotation, [mesh.normals[ib]!, mesh.normals[ib + 1]!, mesh.normals[ib + 2]!]))
    : faceNorm;
  const nc = mesh.normals.length >= ic + 3
    ? unit(rotate(rotation, [mesh.normals[ic]!, mesh.normals[ic + 1]!, mesh.normals[ic + 2]!]))
    : faceNorm;
  const ndl = Math.max(0, dot(faceNorm, sunUnit));
  // source: Liu & Jordan (1960), isotropic sky dome view factor (1 + cos(tilt)) / 2.
  const skyView = 0.5 + 0.5 * faceNorm[1];
  const cols = mesh.colors;
  const colA: Vec3 = cols && cols.length >= ia + 3 ? [cols[ia]!, cols[ia + 1]!, cols[ia + 2]!] : [1, 1, 1];
  const colB: Vec3 = cols && cols.length >= ib + 3 ? [cols[ib]!, cols[ib + 1]!, cols[ib + 2]!] : [1, 1, 1];
  const colC: Vec3 = cols && cols.length >= ic + 3 ? [cols[ic]!, cols[ic + 1]!, cols[ic + 2]!] : [1, 1, 1];
  return { aM, bM, cM, na, nb, nc, colA, colB, colC, ndl, skyView };
}

export function emitCrowdsToLightScene(
  input: CrowdSceneInput,
  surviving: readonly SurvivingInstance[],
  scene: LightScene,
  view: FlatView | undefined,
  lighting: CrowdLightLighting,
  geometries?: ReadonlyMap<string, CrowdMeshGeometry>,
): CrowdLightEmission {
  const sightOf = frameSight(view);
  const sunUnit = unit(lighting.sunDir);
  let surfaceGivers = 0;
  let pointGivers = 0;
  let trianglesEmitted = 0;

  for (let s = 0; s < surviving.length; s++) {
    const item = surviving[s]!;
    const rawInst = input.instances[item.instanceIndex]!;
    const frameIndex = input.cells[rawInst.cellIndex]!.frameIndex;
    const sight = sightOf(frameIndex);
    const { inst, cell, arch, lod, grow, share, relM, emittedScale, emittedWm2Sr } = placedInstance(input, item, sight, frameMetres(view, frameIndex));
    const centreM = sight.camera(relM);
    const depthM = centreM[2];
    if (!(depthM > input.nearM)) continue;

    const effDepth = Math.max(input.nearM, depthM - inst.radiusM);
    const diameterPx = 2 * (inst.radiusM / effDepth) * scene.view.focalPx;
    const transmission: Vec3 = [arch.transmission, arch.transmission, arch.transmission];
    const address = `${cell.key}>item-${item.instanceIndex}`;
    const emitterId = inst.emitterId || (emittedScale > 0 ? scene.emitterId(address) : undefined);

    if (diameterPx < POINT_PX.mesh) {
      const distSq = Math.max(1e-6, dot(centreM, centreM));
      const areaM2 = PI * inst.radiusM * inst.radiusM * grow * grow;
      const solidAngleSr = Math.min(2 * PI, areaM2 / distSq);
      const meanRefl: Vec3 = each(c =>
        inst.reflectance[c]! * share * INV_PI_FACTOR * (0.5 * lighting.sunIrradianceWm2[c]! + lighting.skyIrradianceWm2[c]!),
      );
      scene.add({
        kind: 'point',
        address,
        emitterId,
        centreM,
        radiusM: Math.max(0, arch.pointRadiusM > 0 ? arch.pointRadiusM : inst.radiusM * grow),
        irradianceWm2: each(c => (emittedWm2Sr[c]! + meanRefl[c]!) * solidAngleSr),
      });
      pointGivers++;
      continue;
    }

    const mesh = geometries?.get(lod.key);
    if (mesh && mesh.indices.length >= 3) {
      const scaleM = inst.scaleM * grow;
      for (let t = 0; t + 2 < mesh.indices.length; t += 3) {
        const tri = transformedTriangle(mesh, t, relM, inst.rotation, scaleM, sight, sunUnit, input.nearM);
        if (!tri) continue;
        const reflectedWm2Sr: Vec3 = each(c =>
          inst.reflectance[c]! * share * ((tri.colA[c]! + tri.colB[c]! + tri.colC[c]!) / 3) * INV_PI_FACTOR *
            (lighting.sunIrradianceWm2[c]! * tri.ndl + lighting.skyIrradianceWm2[c]! * tri.skyView),
        );
        scene.add({
          kind: 'surface',
          address,
          emitterId,
          shape: { type: 'triangle', aM: tri.aM, bM: tri.bM, cM: tri.cM },
          emittedWm2Sr,
          reflectedWm2Sr,
          transmission,
        });
        surfaceGivers++;
        trianglesEmitted++;
      }
      continue;
    }

    scene.add({
      kind: 'surface',
      address,
      emitterId,
      shape: {
        type: 'sphere',
        centreM,
        radiusM: Math.max(1e-4, inst.radiusM * grow),
        sunDir: sunUnit,
        albedoScale: INV_PI_FACTOR,
      },
      emittedWm2Sr,
      reflectedWm2Sr: each(c => inst.reflectance[c]! * share * (lighting.sunIrradianceWm2[c]! + lighting.skyIrradianceWm2[c]!)),
      transmission,
    });
    surfaceGivers++;
  }

  return { surfaceGivers, pointGivers, trianglesEmitted };
}

export function rasterizeCrowdHitGrid(
  input: CrowdSceneInput,
  surviving: readonly SurvivingInstance[],
  geometries: ReadonlyMap<string, CrowdMeshGeometry>,
  view: FlatView | undefined,
  focalPx: number,
  lighting: CrowdLightLighting,
  existing?: SurfaceHitGrid,
): { readonly grid: SurfaceHitGrid; readonly depthBuffer: Float32Array; readonly rasterizedTriangles: number } {
  const { width, height, nearM } = input;
  const pixels = width * height;
  const data = existing ? new Float32Array(existing.data) : new Float32Array(pixels * 16);
  const words = new Uint32Array(data.buffer);
  const depthBuffer = new Float32Array(pixels);
  if (existing) {
    for (let p = 0; p < pixels; p++) {
      const dist = data[16 * p]!;
      depthBuffer[p] = dist > nearM ? nearM / dist : 0;
    }
  } else {
    for (let p = 0; p < pixels; p++) {
      data[16 * p + 1] = NaN;
      data[16 * p + 2] = NaN;
    }
  }

  const sightOf = frameSight(view);
  const sunUnit = unit(lighting.sunDir);
  const halfW = width * 0.5;
  const halfH = height * 0.5;
  let rasterizedTriangles = 0;

  for (let s = 0; s < surviving.length; s++) {
    const item = surviving[s]!;
    const rawInst = input.instances[item.instanceIndex]!;
    const frameIndex = input.cells[rawInst.cellIndex]!.frameIndex;
    const sight = sightOf(frameIndex);
    const { inst, arch, lod, grow, share, relM, emittedWm2Sr } = placedInstance(input, item, sight, frameMetres(view, frameIndex));
    const mesh = geometries.get(lod.key);
    if (!mesh || mesh.indices.length < 3) continue;

    const scaleM = inst.scaleM * grow;
    const trans = arch.transmission;

    for (let t = 0; t + 2 < mesh.indices.length; t += 3) {
      const tri = transformedTriangle(mesh, t, relM, inst.rotation, scaleM, sight, sunUnit, nearM);
      if (!tri) continue;
      const { aM, bM, cM, na, nb, nc, colA, colB, colC } = tri;

      const ax = halfW + (focalPx * aM[0]) / aM[2];
      const ay = halfH + (focalPx * aM[1]) / aM[2];
      const bx = halfW + (focalPx * bM[0]) / bM[2];
      const by = halfH + (focalPx * bM[1]) / bM[2];
      const cx = halfW + (focalPx * cM[0]) / cM[2];
      const cy = halfH + (focalPx * cM[1]) / cM[2];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-6) continue;

      const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
      const maxX = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
      const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
      const maxY = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)));
      if (minX > maxX || minY > maxY) continue;

      const invArea = 1 / area;
      const invAz = 1 / aM[2], invBz = 1 / bM[2], invCz = 1 / cM[2];
      rasterizedTriangles++;

      for (let py = minY; py <= maxY; py++) {
        const y = py + 0.5;
        const row = py * width;
        for (let px = minX; px <= maxX; px++) {
          const x = px + 0.5;
          const w0 = ((bx - x) * (cy - y) - (by - y) * (cx - x)) * invArea;
          const w1 = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) * invArea;
          const w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const invZ = w0 * invAz + w1 * invBz + w2 * invCz;
          const revZ = Math.min(1, nearM * invZ);
          const idx = row + px;
          if (revZ <= depthBuffer[idx]!) continue;
          depthBuffer[idx] = revZ;
          const nx = w0 * na[0] + w1 * nb[0] + w2 * nc[0];
          const ny = w0 * na[1] + w1 * nb[1] + w2 * nc[1];
          const nz = w0 * na[2] + w1 * nb[2] + w2 * nc[2];
          const nLen = Math.hypot(nx, ny, nz) || 1;
          const ndl = Math.max(0, (nx * sunUnit[0] + ny * sunUnit[1] + nz * sunUnit[2]) / nLen);
          const skyView = 0.5 + 0.5 * (ny / nLen);
          const cr = w0 * colA[0] + w1 * colB[0] + w2 * colC[0];
          const cg = w0 * colA[1] + w1 * colB[1] + w2 * colC[1];
          const cb = w0 * colA[2] + w1 * colB[2] + w2 * colC[2];
          const reflR = inst.reflectance[0] * share * cr * INV_PI_FACTOR * (lighting.sunIrradianceWm2[0] * ndl + lighting.skyIrradianceWm2[0] * skyView);
          const reflG = inst.reflectance[1] * share * cg * INV_PI_FACTOR * (lighting.sunIrradianceWm2[1] * ndl + lighting.skyIrradianceWm2[1] * skyView);
          const reflB = inst.reflectance[2] * share * cb * INV_PI_FACTOR * (lighting.sunIrradianceWm2[2] * ndl + lighting.skyIrradianceWm2[2] * skyView);
          const base = idx * 16;
          data[base] = 1 / invZ;
          data[base + 1] = NaN;
          data[base + 2] = NaN;
          words[base + 3] = (inst.emitterId ?? 0) >>> 0;
          data[base + 4] = emittedWm2Sr[0];
          data[base + 5] = emittedWm2Sr[1];
          data[base + 6] = emittedWm2Sr[2];
          data[base + 7] = 0;
          data[base + 8] = reflR;
          data[base + 9] = reflG;
          data[base + 10] = reflB;
          data[base + 11] = 0;
          data[base + 12] = trans;
          data[base + 13] = trans;
          data[base + 14] = trans;
          data[base + 15] = 0;
        }
      }
    }
  }

  return {
    grid: { width, height, data },
    depthBuffer,
    rasterizedTriangles,
  };
}
