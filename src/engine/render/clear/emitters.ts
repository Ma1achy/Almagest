import { len, scale, unit, type Vector3 } from '../../../core/math/vec';
import { discArea } from '../camera/meter/subject';
import type { ClearScene } from './contract';
import { packU16Pair, u32AsF32, type PushVector } from './words';

export function writeEmitters(scene: ClearScene, pushVec4: PushVector, nextVec4: () => number) {
  const { width, height, focalPx } = scene.view;
  const lightSurfsOff = nextVec4();
  for (const surf of scene.light.surfaces) {
    const s = surf.shape;
    const eId = surf.emitterId ?? (surf.emittedWm2Sr.some(x => x > 0) ? scene.light.emitterId(surf.address) : 0);
    if (s.type === 'hit') {
      const lo = s.bounds ? packU16Pair(Math.max(0, Math.floor(s.bounds.left)), Math.max(0, Math.floor(s.bounds.top))) : 0;
      const hi = s.bounds ? packU16Pair(Math.min(width, Math.ceil(s.bounds.right)), Math.min(height, Math.ceil(s.bounds.bottom))) : packU16Pair(width, height);
      pushVec4(u32AsF32(0), s.distanceM, u32AsF32(lo), u32AsF32(hi));
      pushVec4(0, 0, 0, u32AsF32(eId));
      pushVec4(0, 0, 0, 0);
      pushVec4(0, 0, 0, 0);
      pushVec4(surf.emittedWm2Sr[0], surf.emittedWm2Sr[1], surf.emittedWm2Sr[2], 0);
      pushVec4(surf.reflectedWm2Sr[0], surf.reflectedWm2Sr[1], surf.reflectedWm2Sr[2], 0);
      pushVec4(surf.transmission[0], surf.transmission[1], surf.transmission[2], 0);
    } else if (s.type === 'sphere') {
      const sun = s.sunDir ? unit(s.sunDir) : [0, 0, 1] as Vector3;
      pushVec4(u32AsF32(1), s.radiusM, 0, 0);
      pushVec4(s.centreM[0], s.centreM[1], s.centreM[2], u32AsF32(eId));
      pushVec4(sun[0], sun[1], sun[2], s.albedoScale ?? 0);
      pushVec4(0, 0, 0, 0);
      pushVec4(surf.emittedWm2Sr[0], surf.emittedWm2Sr[1], surf.emittedWm2Sr[2], 0);
      pushVec4(surf.reflectedWm2Sr[0], surf.reflectedWm2Sr[1], surf.reflectedWm2Sr[2], 0);
      pushVec4(surf.transmission[0], surf.transmission[1], surf.transmission[2], 0);
    } else {
      pushVec4(u32AsF32(2), 0, 0, 0);
      pushVec4(s.aM[0], s.aM[1], s.aM[2], u32AsF32(eId));
      pushVec4(s.bM[0], s.bM[1], s.bM[2], 0);
      pushVec4(s.cM[0], s.cM[1], s.cM[2], 0);
      pushVec4(surf.emittedWm2Sr[0], surf.emittedWm2Sr[1], surf.emittedWm2Sr[2], 0);
      pushVec4(surf.reflectedWm2Sr[0], surf.reflectedWm2Sr[1], surf.reflectedWm2Sr[2], 0);
      pushVec4(surf.transmission[0], surf.transmission[1], surf.transmission[2], 0);
    }
  }

  const lightVolsOff = nextVec4();
  for (const vol of scene.light.volumes) {
    const s = vol.shape;
    const eId = vol.emitterId ?? (vol.emissionWm3Sr.some(x => x > 0) ? scene.light.emitterId(vol.address) : 0);
    const scat = vol.scatteringPerM ?? [0, 0, 0];
    if (s.type === 'slab') {
      const lo = s.bounds ? packU16Pair(Math.max(0, Math.floor(s.bounds.left)), Math.max(0, Math.floor(s.bounds.top))) : 0;
      const hi = s.bounds ? packU16Pair(Math.min(width, Math.ceil(s.bounds.right)), Math.min(height, Math.ceil(s.bounds.bottom))) : packU16Pair(width, height);
      pushVec4(u32AsF32(0), s.fromM, s.toM, vol.asymmetryG ?? 0);
      pushVec4(0, 0, 0, u32AsF32(lo));
      pushVec4(0, 0, 0, u32AsF32(hi));
    } else if (s.type === 'sphere') {
      pushVec4(u32AsF32(1), s.radiusM, 0, vol.asymmetryG ?? 0);
      pushVec4(s.centreM[0], s.centreM[1], s.centreM[2], 0);
      pushVec4(0, 0, 0, 0);
    } else {
      const most = s.most ?? [s.least[0] + s.edge, s.least[1] + s.edge, s.least[2] + s.edge] as Vector3;
      const leastM = scale(s.least, s.unitM);
      const mostM = scale(most, s.unitM);
      pushVec4(u32AsF32(2), 0, 0, vol.asymmetryG ?? 0);
      pushVec4(leastM[0], leastM[1], leastM[2], 0);
      pushVec4(mostM[0], mostM[1], mostM[2], 0);
    }
    pushVec4(
      vol.emissionWm3Sr[0] + vol.scatteringWm3Sr[0],
      vol.emissionWm3Sr[1] + vol.scatteringWm3Sr[1],
      vol.emissionWm3Sr[2] + vol.scatteringWm3Sr[2],
      u32AsF32(eId),
    );
    pushVec4(vol.extinctionPerM[0], vol.extinctionPerM[1], vol.extinctionPerM[2], 0);
    pushVec4(scat[0], scat[1], scat[2], 0);
  }

  const lightPtsOff = nextVec4();
  let lightPtCount = 0;
  for (const pt of scene.light.points) {
    if (pt.lampOnly) continue;
    const distM = len(pt.centreM);
    const eId = pt.emitterId ?? scene.light.emitterId(pt.address);
    let whole = 1;
    if (pt.centreM[2] > 0 && distM > pt.radiusM) {
      const radiusPx = ((focalPx * pt.radiusM) / pt.centreM[2]) * (distM / Math.sqrt((distM - pt.radiusM) * (distM + pt.radiusM)));
      const v = height / 2 + (focalPx * pt.centreM[1]) / pt.centreM[2];
      const top = Math.floor(v - radiusPx);
      const bottom = Math.floor(v + radiusPx) + 1;
      const single = bottom - top === 1 && Math.floor(width / 2 + (focalPx * pt.centreM[0]) / pt.centreM[2] + radiusPx) - Math.floor(width / 2 + (focalPx * pt.centreM[0]) / pt.centreM[2] - radiusPx) === 0;
      whole = Math.PI * radiusPx * radiusPx;
      if (!single && top >= 0 && bottom <= height) {
        whole = 0;
        for (let j = top; j < bottom; j++) whole += discArea(radiusPx, v - j, radiusPx, 2 * radiusPx, 1);
      }
    }
    const flags = pt.transparent ? 1 : 0;
    pushVec4(pt.centreM[0], pt.centreM[1], pt.centreM[2], pt.radiusM);
    pushVec4(pt.irradianceWm2[0], pt.irradianceWm2[1], pt.irradianceWm2[2], u32AsF32(eId));
    pushVec4(u32AsF32(flags), whole, pt.motionPx?.[0] ?? 0, pt.motionPx?.[1] ?? 0);
    lightPtCount++;
  }
  return { lightSurfsOff, lightVolsOff, lightPtsOff, lightPtCount };
}
