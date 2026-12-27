// source: app23.js (docs/reference-notes.md section 5)
import type { Params } from './params';

const f = Math.fround;

export const PLATE = 800;
export const UNIT_SCALE = 84;
export const ZOOM_MAX = 12;
export const CAM = 30;
export const SKY_RMIN = 40;
export const SKY_RMAX = 240;
export const R_FG = 42;

export interface Camera {
  incl: number;
  az: number;
  pa: number;
  winding: number;
  zoom: number;
}

export interface Orientation {
  incl: number;
  az: number;
  w: number;
  pa: number;
}

export function cameraOf(P: Params, zoom = 1): Camera {
  return { incl: P.incl, az: P.az || 0, pa: P.pa, winding: P.winding, zoom };
}

export function orientationOf(cam: Camera): Orientation {
  return { incl: cam.incl, az: cam.az || 0, w: cam.winding, pa: cam.pa };
}

export function viewScale(zoom: number): number {
  return UNIT_SCALE * zoom;
}

export interface Rotation {
  ci: number;
  si: number;
  cz: number;
  sz: number;
  cp: number;
  sp: number;
  w: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

export function rotation(o: Orientation): Rotation {
  const i = rad(o.incl);
  const az = rad(o.az || 0);
  const pa = rad(o.pa);
  return {
    ci: Math.cos(i),
    si: Math.sin(i),
    cz: Math.cos(az),
    sz: Math.sin(az),
    cp: Math.cos(pa),
    sp: Math.sin(pa),
    w: o.w,
  };
}

export const rotationOf = (cam: Camera): Rotation => rotation(orientationOf(cam));

export type Vec3 = [number, number, number];
export type Vec2 = [number, number];
/** A 2 × 2 matrix, column-major as GLSL `mat2` (app23.js:L89–92). */
export type Mat2 = [number, number, number, number];

export function rotFwd(p: readonly number[], R: Rotation): Vec3 {
  const x0 = (p[0] ?? 0) * R.w;
  const y0 = p[1] ?? 0;
  const z = p[2] ?? 0;
  const x = x0 * R.cz - y0 * R.sz;
  const ya = x0 * R.sz + y0 * R.cz;
  return [x, ya * R.ci - z * R.si, ya * R.si + z * R.ci];
}

export function rotInv(v: readonly number[], R: Rotation): Vec3 {
  const v0 = v[0] ?? 0;
  const v1 = v[1] ?? 0;
  const v2 = v[2] ?? 0;
  const ya = v1 * R.ci + v2 * R.si;
  const pz = -v1 * R.si + v2 * R.ci;
  const x0 = v0 * R.cz + ya * R.sz;
  const y0 = -v0 * R.sz + ya * R.cz;
  return [x0 / R.w, y0, pz];
}

export function toView(w: readonly number[], R: Rotation): Vec3 {
  return rotFwd(w, R.w === 1 ? R : { ...R, w: 1 });
}

export function toScreen(v: readonly number[], k: number, R: Rotation, scale: number): Vec2 {
  const fk = scale * k;
  const v0 = v[0] ?? 0;
  const v1 = v[1] ?? 0;
  return [PLATE / 2 + (v0 * R.cp - v1 * R.sp) * fk, PLATE / 2 + (v0 * R.sp + v1 * R.cp) * fk];
}

export function perspective(depth: number): number {
  return CAM / (CAM - depth);
}

export function project(p: readonly number[], cam: Camera, R: Rotation = rotationOf(cam)): Vec2 {
  const v = rotFwd(p, R);
  return toScreen(v, 1, R, viewScale(cam.zoom));
}

function Rm(t: number): Mat2 {
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [c, s, -s, c];
}
function Sm(x: number, y: number): Mat2 {
  return [x, 0, 0, y];
}
function mul(A: Mat2, B: Mat2): Mat2 {
  return [
    A[0] * B[0] + A[2] * B[1],
    A[1] * B[0] + A[3] * B[1],
    A[0] * B[2] + A[2] * B[3],
    A[1] * B[2] + A[3] * B[3],
  ];
}
export function chain(...ms: Mat2[]): Mat2 {
  let M: Mat2 = [1, 0, 0, 1];
  for (const m of ms) M = mul(M, m);
  return M;
}

export function discM(cam: Camera): Mat2 {
  return chain(
    Rm(rad(cam.pa)),
    Sm(1, Math.cos(rad(cam.incl))),
    Rm(rad(cam.az || 0)),
    Sm(cam.winding, 1),
  );
}

export function orient(
  nw: readonly number[],
  size: number,
  spin: number,
  flat: number | undefined,
  cam: Camera,
  R: Rotation = rotationOf(cam),
): Mat2 {
  const n = toView(nw, R);
  const cosI = Math.abs(n[2]);
  const phi = Math.atan2(n[1], n[0]) + Math.PI / 2 + rad(cam.pa);
  return chain(
    Rm(phi),
    Sm(size, size * Math.max(flat || 0.12, cosI)),
    Sm(n[2] < 0 ? -1 : 1, 1),
    Rm(spin),
  );
}

export function scenePoint(
  home: Orientation,
  sx: number,
  sy: number,
  depth: number,
  cam: Camera,
): Vec2 {
  const pa0 = rad(home.pa);
  const lx = sx * Math.cos(pa0) + sy * Math.sin(pa0);
  const ly = -sx * Math.sin(pa0) + sy * Math.cos(pa0);
  const R = rotationOf(cam);
  const v = rotFwd(rotInv([lx, ly, depth], rotation(home)), R);
  const pa = rad(cam.pa);
  const sc = viewScale(cam.zoom);
  return [
    PLATE / 2 + (v[0] * Math.cos(pa) - v[1] * Math.sin(pa)) * sc,
    PLATE / 2 + (v[0] * Math.sin(pa) + v[1] * Math.cos(pa)) * sc,
  ];
}

export function sceneGalaxyPoint(home: Orientation, sx: number, sy: number, depth: number): Vec3 {
  const pa0 = rad(home.pa);
  const lx = sx * Math.cos(pa0) + sy * Math.sin(pa0);
  const ly = -sx * Math.sin(pa0) + sy * Math.cos(pa0);
  return rotInv([lx, ly, depth], rotation(home));
}

export function srcNow(home: Orientation, bx: number, by: number, D: number, cam: Camera): Vec2 {
  const v = rotFwd(rotInv([bx, by, -D], rotation(home)), rotationOf(cam));
  return [v[0], v[1]];
}


export function incE(incl: number): number {
  let i = ((incl % 360) + 360) % 360;
  if (i > 180) i = 360 - i;
  return i > 90 ? 180 - i : i;
}

export function structuralIncl(
  P: Pick<Params, 'incl'> & Partial<Pick<Params, 'lineWorld'>>,
): number {
  return (P.lineWorld ?? 0) > 0 ? 0 : P.incl;
}

export type ViewDesc = Record<string, number>;

export const GALAXY_PERSP = 0.075;
export const perspOf = (P: { depthAuto?: number }) =>
  (P.depthAuto ?? 0) >= 2 ? GALAXY_PERSP : (P.depthAuto ?? 0) >= 1 ? -GALAXY_PERSP : 0;

export function viewDesc(cam: Camera, dust: number, n: number, cap: number, persp = 0): ViewDesc {
  const R = rotationOf(cam);
  return {
    cos_i: f(R.ci),
    sin_i: f(R.si),
    cos_az: f(R.cz),
    sin_az: f(R.sz),
    cos_pa: f(R.cp),
    sin_pa: f(R.sp),
    winding: f(cam.winding),
    scale: f(viewScale(cam.zoom)),
    cx: PLATE / 2,
    cy: PLATE / 2,
    dust: f(dust),
    persp: f(persp),
    n,
    cap,
    pad1: 0,
    pad2: 0,
  };
}
