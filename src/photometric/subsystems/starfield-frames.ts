import { cameraFrame, cameraRotationMatrix, type CameraState } from '../../core/camera';
import type { Vec3 } from '../scene/deformation';
import { CARRY_CELLS } from '../volume/carried';
import { VT_IDENTITY, vtLocal } from '../volume/placement';
import { carriedAt } from '../volume/sample-carried';
import type { VtGalaxy } from '../volume/scene';
import { evalDiscWarpZ, smoothstep01, type GalaxyStructureContext } from './galaxy-field';
import { evalLocalGalaxyDensity3D } from './stellar-density';

function height(ctx: GalaxyStructureContext, [x, y, z]: Vec3) {
  return z - evalDiscWarpZ(ctx, Math.hypot(x, y), Math.atan2(y, x));
}

function sheetAt(host: VtGalaxy, local: Vec3) {
  const { ctx, place, carried } = host;
  if (!carried || carried.starsStay) {
    return { distance: height(ctx, local) * place.scale, normal: place.rotation.slice(6) as Vec3 };
  }
  const sample = carriedAt(carried, local);
  if (!sample?.still) return;
  const distance = height(ctx, sample.at);
  const step = carried.edge / CARRY_CELLS;
  const gradient = local.map((_, k) => {
    const p: Vec3 = [...local];
    p[k]! += step;
    const above = carriedAt(carried, p);
    p[k]! -= 2 * step;
    const below = carriedAt(carried, p);
    return (above?.still ? height(ctx, above.at) : distance) - (below?.still ? height(ctx, below.at) : distance);
  });
  const length = Math.hypot(...gradient);
  if (!length) return;
  const normal = local.map((_, k) => gradient.reduce((s, v, i) => s + v * place.rotation[3 * i + k]!, 0) / length) as Vec3;
  return { distance: distance * place.scale, normal };
}

export function starCellPeak(ctx: GalaxyStructureContext, x: number, y: number, z: number, size: number) {
  const centre: Vec3 = [x, y, z];
  const limit = (d: number) => Math.min(size / 2, Math.max(-size / 2, d));
  const galaxies = ctx.galaxies;
  if (!galaxies) {
    const zMidplane = evalDiscWarpZ(ctx, Math.hypot(x, y), Math.atan2(y, x));
    const zProbe = Math.min(Math.max(zMidplane, z - size / 2), z + size / 2);
    return { peakDens: evalLocalGalaxyDensity3D(ctx, x, y, zProbe), zProbe, zMidplane };
  }
  let peakDens = evalLocalGalaxyDensity3D(ctx, x, y, z), zProbe = z;
  let host = galaxies[peakDens.system ?? 0]!;
  const probe = (point: Vec3) => {
    const candidate = evalLocalGalaxyDensity3D(ctx, ...point);
    if (candidate.totalDens > peakDens.totalDens) {
      peakDens = candidate;
      host = galaxies[candidate.system!]!;
      zProbe = point[2];
    }
  };
  for (const g of galaxies) {
    const sheet = sheetAt(g, vtLocal(g.place, ...centre));
    if (sheet) probe(centre.map((v, k) => v - limit(sheet.normal[k]! * sheet.distance)) as Vec3);
    else if (g.carried && size > g.place.scale * g.carried.edge / CARRY_CELLS) {
      for (let i = 0; i < 8; i++) probe(centre.map((v, k) => v + (i >> k & 1 ? 1 : -1) * size / 4) as Vec3);
    }
  }
  return { peakDens, zProbe, zMidplane: zProbe, host };
}

export function starInLayer(host: VtGalaxy | undefined, x: number, y: number, z: number, mid: number, draw: number, heightWorld: number): Vec3 | undefined {
  const u = draw * 2 - 1;
  const height = Math.sign(u) * heightWorld * .85 * Math.log(Math.max(1 - Math.abs(u) * .96, 1e-3));
  if (!host) return [x, y, mid + height];
  const sheet = sheetAt(host, vtLocal(host.place, x, y, z));
  if (!sheet) return;
  const offset = height - sheet.distance;
  return [x, y, z].map((v, k) => v + sheet.normal[k]! * offset) as Vec3;
}

export function starFocus(camera: CameraState, ctx: GalaxyStructureContext) {
  const { eye, axial } = cameraFrame(camera);
  const rotation = cameraRotationMatrix(camera);
  const forward = [-rotation[6]!, -rotation[7]!, -rotation[8]!];
  let nearestCore = Infinity, dGalEye = Infinity, tOrigin = 0, tRayTarget = 0, coreScale = 1, centre = VT_IDENTITY.centre;
  for (const g of ctx.galaxies ?? [{ ctx, place: VT_IDENTITY, carried: undefined }]) {
    const { place, carried } = g;
    const local = vtLocal(place, eye[0], eye[1], eye[2]);
    const [x, y, z] = local, radius = Math.hypot(x, y);
    const params = g.ctx.params, depth = Math.max(params.thick * 1.35, .085);
    const middle = evalDiscWarpZ(g.ctx, Math.min(radius, 4.5), Math.atan2(y, x));
    const disc = carried && !carried.starsStay
      ? Math.hypot(...local.map((v, k) => Math.max(0, carried.lo[k]! - v, v - carried.hi[k]!)))
      : Math.hypot(Math.max(radius - 3.4, 0), Math.max(Math.abs(z - middle) - depth, 0));
    const bulge = g.ctx.wEllip > .5 ? 2.4 : Math.max(params.bulgeSize * 1.4, .22);
    const core = Math.hypot(radius, z) * place.scale;
    const distance = Math.min(disc * place.scale, Math.max(core - bulge * place.scale, 0));
    if (distance > dGalEye || (distance === dGalEye && core >= nearestCore)) continue;
    dGalEye = distance;
    nearestCore = core;
    coreScale = place.scale;
    centre = place.centre;
    tOrigin = Math.max(0, ctx.galaxies ? forward.reduce((t, v, k) => t + (centre[k]! - eye[k]!) * v, 0) : axial);
    const rate = forward.reduce((s, v, k) => s + v * place.rotation[6 + k]!, 0);
    const plane = rate ? Math.max(0, -z * place.scale / rate) : tOrigin;
    tRayTarget = tOrigin + smoothstep01(.05, .35, Math.abs(rate)) * (plane - tOrigin);
  }
  return { dGalEye, tOrigin, tRayTarget, coreScale, centre };
}
