import { each } from '../../../core/math/geometry/components';
import { cross, dot, len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { phaseCs } from '../../../core/physics/light/phase.twin';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import type { FlatView } from '../debug-picture/view';
import { cloud } from './cloud';
import { SURFACE_HIT_FLOATS, type AtmosphereGiver, type Bounds, type LightScene, type Projection } from './contract';
import { disc } from './disc';
import { bounds, boxSpan, frameSight, sphere, type Sight } from './projection';
import { Picture, type Radiance } from './target';

const AIR_STEPS = 16;

function cameraRayDir({ width, height, focalPx }: Projection, x: number, y: number): Vector3 {
  return unit([x + 0.5 - width / 2, y + 0.5 - height / 2, focalPx]);
}

export function projectCameraPoints(view: Projection, pts: readonly Vector3[]): Bounds {
  const { width, height, focalPx } = view;
  let left = width, top = height, right = 0, bottom = 0;
  let front = false, behind = false;
  for (const [px, py, pz] of pts) {
    if (pz <= 0) { behind = true; continue; }
    front = true;
    const u = width / 2 + focalPx * px / pz;
    const v = height / 2 + focalPx * py / pz;
    left = Math.min(left, u);
    right = Math.max(right, u);
    top = Math.min(top, v);
    bottom = Math.max(bottom, v);
  }
  return front && behind ? { left: 0, top: 0, right: width, bottom: height } : { left, top, right, bottom };
}

export function projectCameraBox(view: Projection, centreM: Vector3, radiusM: number): Bounds {
  if (len(centreM) <= radiusM) return { left: 0, top: 0, right: view.width, bottom: view.height };
  const corners: Vector3[] = [];
  for (let i = 0; i < 8; i++) {
    corners.push([
      centreM[0]! + ((i & 1) ? radiusM : -radiusM),
      centreM[1]! + ((i & 2) ? radiusM : -radiusM),
      centreM[2]! + ((i & 4) ? radiusM : -radiusM),
    ]);
  }
  return projectCameraPoints(view, corners);
}

// source: Möller & Trumbore (1997), fast minimum storage ray-triangle intersection.
function hitTriangle(direction: Vector3, aM: Vector3, bM: Vector3, cM: Vector3): number | undefined {
  const e1 = sub(bM, aM), e2 = sub(cM, aM);
  const p = cross(direction, e2);
  const det = dot(e1, p);
  if (Math.abs(det) < 1e-12) return;
  const inv = 1 / det;
  const tVec = scale(aM, -1);
  const u = dot(tVec, p) * inv;
  if (u < 0 || u > 1) return;
  const q = cross(tVec, e1);
  const v = dot(direction, q) * inv;
  if (v < 0 || u + v > 1) return;
  const distM = dot(e2, q) * inv;
  return distM > 0 ? distM : undefined;
}

function addAtmosphere(picture: Picture, air: AtmosphereGiver): void {
  const edgeM = air.topM ?? air.radiusM + 16 * air.scaleM;
  const sun = unit(air.sunDir);
  const box = projectCameraBox(picture.view, air.centreM, edgeM);
  picture.add((ray, x, y) => {
    const dir = cameraRayDir(picture.view, x, y);
    const outer = sphere(dir, air.centreM, edgeM);
    if (!outer) return;
    const inner = sphere(dir, air.centreM, air.radiusM);
    const beginM = outer.start;
    const endM = inner && inner.start > beginM ? Math.min(outer.end, inner.start) : outer.end;
    if (!(endM > beginM)) return;
    const stepM = (endM - beginM) / AIR_STEPS;
    const phase = phaseCs(Math.max(-1, Math.min(1, dot(dir, sun))), air.asymmetryG);
    for (let i = 0; i < AIR_STEPS; i++) {
      const fromM = beginM + i * stepM;
      const toM = fromM + stepM;
      const midM = 0.5 * (fromM + toM);
      const pointM = sub(scale(dir, midM), air.centreM);
      const dist = len(pointM);
      const altitudeM = Math.max(0, dist - air.radiusM);
      const up = dist > 0 ? scale(pointM, 1 / dist) : sun;
      if (dot(up, sun) <= 0) continue;
      // source: hydrostatic exponential column and single scattering matching sunlight.wgsl skyColour.
      const densityPerM = Math.exp(-altitudeM / air.scaleM) / air.scaleM;
      const extinctionPerM: Vec3 = each(c => -Math.log(Math.max(1e-30, air.verticalTransmission[c]!)) * densityPerM);
      const scatteringWm3Sr: Vec3 = each(c => {
        const trans = Math.max(1e-30, air.verticalTransmission[c]!);
        const denom = Math.max(1e-7, 1 - trans);
        const scatterCoeff = -Math.log(trans) * air.verticalScatter[c]! / denom;
        return air.sunFluxWm2[c]! * scatterCoeff * densityPerM * phase;
      });
      ray.add({
        kind: 'volume',
        address: air.address,
        emitterId: air.emitterId,
        fromM,
        toM,
        emissionWm3Sr: [0, 0, 0],
        scatteringWm3Sr,
        extinctionPerM,
      });
    }
  }, box);
}

export function addSceneToPicture(picture: Picture, scene: LightScene, frameOf: (index: number) => Sight): void {
  if (scene.lamps.length) {
    picture.add(ray => {
      for (const lamp of scene.lamps) ray.addLamp(lamp);
    });
  }
  if (scene.surfaceHits) {
    const grid = scene.surfaceHits;
    const stride = grid.strideFloats ?? (grid.data.length === grid.width * grid.height * 16 ? 16 : SURFACE_HIT_FLOATS);
    const words = new Uint32Array(grid.data.buffer, grid.data.byteOffset, grid.data.length);
    picture.add((ray, x, y) => {
      if (x >= grid.width || y >= grid.height) return;
      const base = stride * (y * grid.width + x);
      const distanceM = grid.data[base]!;
      if (!(distanceM > 0 && Number.isFinite(distanceM))) return;
      const motionX = grid.data[base + 1]!, motionY = grid.data[base + 2]!;
      const emitterId = words[base + 3]!;
      const flags = words[base + 7]!;
      const emitOff = stride === 20 ? 8 : 4;
      const reflOff = stride === 20 ? 12 : 8;
      const transOff = stride === 20 ? 16 : 12;
      ray.add({
        kind: 'surface',
        address: 'surface-grid',
        emitterId: emitterId || undefined,
        distanceM,
        emittedWm2Sr: [grid.data[base + emitOff]!, grid.data[base + emitOff + 1]!, grid.data[base + emitOff + 2]!],
        reflectedWm2Sr: [grid.data[base + reflOff]!, grid.data[base + reflOff + 1]!, grid.data[base + reflOff + 2]!],
        transmission: [grid.data[base + transOff]!, grid.data[base + transOff + 1]!, grid.data[base + transOff + 2]!],
        motionPx: (flags & 1) ? [motionX, motionY] : undefined,
      });
    });
  }
  for (const item of scene.surfaces) {
    const { shape, address, emitterId, emittedWm2Sr, reflectedWm2Sr, transmission, motionPx } = item;
    if (shape.type === 'hit') {
      picture.add(ray => {
        ray.add({ kind: 'surface', address, emitterId, distanceM: shape.distanceM, emittedWm2Sr, reflectedWm2Sr, transmission, motionPx });
      }, shape.bounds);
    } else if (shape.type === 'sphere') {
      const sun = shape.sunDir ? unit(shape.sunDir) : undefined;
      const box = projectCameraBox(scene.view, shape.centreM, shape.radiusM);
      picture.add((ray, x, y) => {
        const dir = cameraRayDir(scene.view, x, y);
        const hit = sphere(dir, shape.centreM, shape.radiusM);
        if (!hit) return;
        let reflected = reflectedWm2Sr;
        if (sun && shape.albedoScale && shape.albedoScale > 0) {
          const hitM = scale(dir, hit.start);
          const normal = unit(sub(hitM, shape.centreM));
          const lit = Math.max(0, dot(normal, sun)) * shape.albedoScale;
          reflected = scale(reflectedWm2Sr, lit);
        }
        ray.add({ kind: 'surface', address, emitterId, distanceM: hit.start, emittedWm2Sr, reflectedWm2Sr: reflected, transmission, motionPx });
      }, box);
    } else {
      const box = projectCameraPoints(scene.view, [shape.aM, shape.bM, shape.cM]);
      picture.add((ray, x, y) => {
        const dir = cameraRayDir(scene.view, x, y);
        const distanceM = hitTriangle(dir, shape.aM, shape.bM, shape.cM);
        if (distanceM === undefined) return;
        ray.add({ kind: 'surface', address, emitterId, distanceM, emittedWm2Sr, reflectedWm2Sr, transmission, motionPx });
      }, box);
    }
  }
  for (const item of scene.volumes) {
    const { shape, address, emitterId, emissionWm3Sr, extinctionPerM, scatteringWm3Sr, scatteringPerM, asymmetryG, motionPx } = item;
    if (shape.type === 'box') {
      const part = frameOf(shape.frame);
      const leastRel = shape.frameLocal ? sub(shape.least, part.eye) : shape.least;
      const mostRel = shape.frameLocal
        ? each(k => (shape.most ? shape.most[k]! : shape.least[k]! + shape.edge) - part.eye[k]!)
        : shape.most;
      picture.add((ray, x, y) => {
        const hit = boxSpan(part.ray(scene.view, x, y), leastRel, shape.edge, mostRel);
        if (!hit) return;
        ray.add({
          kind: 'volume',
          address,
          emitterId,
          fromM: hit.start * shape.unitM,
          toM: hit.end * shape.unitM,
          emissionWm3Sr,
          extinctionPerM,
          scatteringWm3Sr,
          scatteringPerM,
          asymmetryG,
          motionPx,
        });
      }, bounds(scene.view, part, leastRel, shape.edge));
    } else if (shape.type === 'sphere') {
      const box = projectCameraBox(scene.view, shape.centreM, shape.radiusM);
      picture.add((ray, x, y) => {
        const hit = sphere(cameraRayDir(scene.view, x, y), shape.centreM, shape.radiusM);
        if (!hit) return;
        ray.add({
          kind: 'volume',
          address,
          emitterId,
          fromM: hit.start,
          toM: hit.end,
          emissionWm3Sr,
          extinctionPerM,
          scatteringWm3Sr,
          scatteringPerM,
          asymmetryG,
          motionPx,
        });
      }, box);
    } else {
      picture.add(ray => {
        ray.add({
          kind: 'volume',
          address,
          emitterId,
          fromM: shape.fromM,
          toM: shape.toM,
          emissionWm3Sr,
          extinctionPerM,
          scatteringWm3Sr,
          scatteringPerM,
          asymmetryG,
          motionPx,
        });
      }, shape.bounds);
    }
  }
  for (const item of scene.clouds) {
    cloud(picture, scene.channels, frameOf(item.frame), item.address, item.brick);
  }
  for (const air of scene.atmospheres) {
    addAtmosphere(picture, air);
  }
  for (const pt of scene.points) {
    disc(picture, pt);
  }
  const addFramePoint = (
    address: string,
    emitterId: number | undefined,
    frameIdx: number,
    position: Vector3,
    unitM: number,
    radiusM: number,
    powerW: Vec3,
    transparent: boolean,
    volumeWhenResolved: boolean,
    perSr: number,
    motionPx?: readonly [number, number],
  ) => {
    const part = frameOf(frameIdx);
    const centreM = scale(part.camera(sub(position, part.eye)), unitM);
    const distM = len(centreM);
    if (volumeWhenResolved && (radiusM * scene.view.focalPx >= 0.5 * distM || radiusM >= distM)) {
      const box = projectCameraBox(scene.view, centreM, radiusM);
      const emissionWm3Sr: Vec3 = each(c => (((powerW[c]! * perSr) / ((4 * Math.PI / 3) * radiusM)) / radiusM) / radiusM);
      picture.add((ray, x, y) => {
        const hit = sphere(cameraRayDir(scene.view, x, y), centreM, radiusM);
        if (!hit) return;
        ray.add({
          kind: 'volume',
          address,
          emitterId,
          fromM: hit.start,
          toM: hit.end,
          emissionWm3Sr,
          extinctionPerM: [0, 0, 0],
          scatteringWm3Sr: [0, 0, 0],
        });
      }, box);
    } else if (distM > radiusM) {
      disc(picture, {
        address,
        emitterId,
        centreM,
        radiusM,
        irradianceWm2: each(c => irradianceWm2(powerW[c]!, distM)),
        transparent,
        motionPx,
      });
    }
  };
  for (const fp of scene.framePoints) {
    addFramePoint(fp.address, fp.emitterId, fp.frame, fp.position, fp.unitM, fp.radiusM, fp.powerW, !!fp.transparent, !!fp.volumeWhenResolved, fp.perSr ?? 1 / (4 * Math.PI), fp.motionPx);
  }
  for (const batch of scene.framePointBatches) {
    const f = batch.data;
    const u = new Uint32Array(f.buffer, f.byteOffset, f.length);
    for (let i = 0; i < batch.count; i++) {
      const o = i * 12;
      const eId = u[o + 7]!;
      const frameIdx = u[o + 9]! & 0x3fffffff;
      const flags = u[o + 10]!;
      addFramePoint(
        `batch-point-${i}`,
        eId || undefined,
        frameIdx,
        [f[o]!, f[o + 1]!, f[o + 2]!],
        f[o + 8]!,
        f[o + 3]!,
        [f[o + 4]!, f[o + 5]!, f[o + 6]!],
        (flags & 1) !== 0,
        (flags & 2) !== 0,
        f[o + 11]!,
      );
    }
  }
  if (scene.far.length) {
    const sum: Vec3 = [0, 0, 0];
    for (const item of scene.far) for (let c = 0; c < 3; c++) sum[c]! += item.radianceWm2Sr[c]!;
    picture.add(ray => ray.add({ kind: 'far', address: scene.far[0]!.address, radianceWm2Sr: sum }));
  }
}

export function traceReference(scene: LightScene, view?: FlatView): Radiance {
  const picture = new Picture(scene.view, scene.bands);
  addSceneToPicture(picture, scene, frameSight(view));
  return picture.advance(Infinity)!;
}
