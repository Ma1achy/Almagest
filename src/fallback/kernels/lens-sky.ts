/**
 * The deep field's lens as the CPU reads it (ADR 0097, 0101): the primary image of a plate point.
 * Twin of `lens_image` and `lens_pos` in common/lens-sky.wgsl; its own file so the vector kernel
 * (a lensed drawing's every vertex) and the sky kernel (the dots and rows) share it.
 */
import { PLATE } from '../../view/camera';
import { CAM_D, FAR_Z, lensDepthK, type SkyLens } from '../../sim/lens';
import { deflectF } from './lens';

const f = Math.fround;
const sqrt = (x: number) => f(Math.sqrt(x));
type M2 = [number, number, number, number];

/** The Newton steps and the floor on |det A| of `lensImage`; sky.wgsl `lens_image` carries the same. */
export const LENS_STEPS = 5;
export const LENS_STEPS_SIDE = 10;
export const LENS_DET_MIN = 0.15;
/** the floor of the image map's determinant with `lensAuto` (|mu| up to 20) */
export const LENS_DET_MAP_NAT = 0.05;
const LENS_STEP_MAX = 0.4;
const LENS_H = 0.01;

/** A counter-image is accepted when its lens equation holds to this (lens units) ... */
export const LENS_CONV = 0.005;
/** ... and it lies at least this far (lens units) from the primary image. */
export const LENS_SEP = 0.05;

interface Solved {
  /** the image θ, the source β, in lens units */
  t: [number, number];
  b: [number, number];
  defl: (x: number, y: number) => [number, number];
  jac: (
    x: number,
    y: number,
  ) => { a: [number, number]; A11: number; A12: number; A21: number; A22: number };
}

/** The lens equation at the plate point (px, py), for a source at depth factor `kz`. */
function lensSetup(L: SkyLens, px: number, py: number, kz: number) {
  const d = L.desc;
  // the deflection, scaled for the object's depth (`lensDepthK`); twin of `sky_deflect`'s `* kz`
  const d2 = L.desc2;
  const db = L.db ?? 0;
  const defl = (x: number, y: number): [number, number] => {
    const a = deflectF(d, x, y);
    const ga: [number, number] = kz === 1 ? a : [f(a[0] * kz), f(a[1] * kz)];
    if (!d2 || !(kz > 0)) return ga;
    // the second plane (ADR 0105), as sky_deflect traces it: the source's distance from its depth
    // factor, the ray carried to the second plane by the first's bend, and the second's bend scaled
    // by how far behind it the source lies
    const sFar = f(FAR_Z / (CAM_D + FAR_Z));
    const ds = f(CAM_D / f(1 - f(kz * sFar)));
    const dB = f(CAM_D + db);
    if (!(ds > dB)) return ga;
    const prop = f(f(dB - CAM_D) / dB);
    const xB = f(x - f(f(prop * a[0]) / sFar));
    const yB = f(y - f(f(prop * a[1]) / sFar));
    const b = deflectF(d2, xB, yB);
    const sB = f(f(ds - dB) / ds);
    const k2 = f(sB / f(f(FAR_Z - db) / f(CAM_D + FAR_Z)));
    return [f(ga[0] + f(b[0] * k2)), f(ga[1] + f(b[1] * k2))];
  };
  const cw = L.cos;
  const sw = L.sin;
  const dx = f(f(px - PLATE / 2) / L.scale);
  const dy = f(f(py - PLATE / 2) / L.scale);
  const b: [number, number] = [f(f(dx * cw) + f(dy * sw)), f(f(f(-dx) * sw) + f(dy * cw))];
  const jac = (x: number, y: number) => {
    const a = defl(x, y);
    const ax = defl(f(x + LENS_H), y);
    const ay = defl(x, f(y + LENS_H));
    return {
      a,
      A11: f(1 - f(f(ax[0] - a[0]) / LENS_H)),
      A12: f(-f(f(ay[0] - a[0]) / LENS_H)),
      A21: f(-f(f(ax[1] - a[1]) / LENS_H)),
      A22: f(1 - f(f(ay[1] - a[1]) / LENS_H)),
    };
  };
  return { b, defl, jac };
}

/** Damped Newton steps on θ − α(θ) = β from `start` (twin of `lens_newton`). */
function newton(
  S: Pick<Solved, 'b' | 'jac'>,
  start: [number, number],
  steps = LENS_STEPS,
): [number, number] {
  let tx = start[0];
  let ty = start[1];
  for (let i = 0; i < steps; i++) {
    const J = S.jac(tx, ty);
    const rx = f(f(tx - J.a[0]) - S.b[0]);
    const ry = f(f(ty - J.a[1]) - S.b[1]);
    let det = f(f(J.A11 * J.A22) - f(J.A12 * J.A21));
    if (Math.abs(det) < LENS_DET_MIN) det = det < 0 ? -LENS_DET_MIN : LENS_DET_MIN;
    let sx = f(f(f(J.A22 * rx) - f(J.A12 * ry)) / det);
    let sy = f(f(f(-f(J.A21 * rx)) + f(J.A11 * ry)) / det);
    const sl = sqrt(f(f(sx * sx) + f(sy * sy)));
    if (sl > LENS_STEP_MAX) {
      const k = f(LENS_STEP_MAX / sl);
      sx = f(sx * k);
      sy = f(sy * k);
    }
    tx = f(tx - sx);
    ty = f(ty - sy);
  }
  return [tx, ty];
}

/** The image at θ = `t` as the plate place and the plate-space map A⁻¹ (column-major). */
function imageAt(
  L: SkyLens,
  S: Pick<Solved, 'jac'>,
  t: [number, number],
  withMap: boolean,
): { x: number; y: number; m: M2 } {
  const cw = L.cos;
  const sw = L.sin;
  const at: [number, number] = [
    f(PLATE / 2 + f(L.scale * f(f(t[0] * cw) - f(t[1] * sw)))),
    f(PLATE / 2 + f(L.scale * f(f(t[0] * sw) + f(t[1] * cw)))),
  ];
  if (!withMap) return { x: at[0], y: at[1], m: [1, 0, 0, 1] };
  const J = S.jac(t[0], t[1]);
  let det = f(f(J.A11 * J.A22) - f(J.A12 * J.A21));
  const floor = L.natural ? LENS_DET_MAP_NAT : LENS_DET_MIN;
  if (Math.abs(det) < floor) det = det < 0 ? -floor : floor;
  const M11 = f(J.A22 / det);
  const M12 = f(-J.A12 / det);
  const M21 = f(-J.A21 / det);
  const M22 = f(J.A11 / det);
  const S11 = f(f(cw * f(f(M11 * cw) - f(M12 * sw))) - f(sw * f(f(M21 * cw) - f(M22 * sw))));
  const S12 = f(f(cw * f(f(M11 * sw) + f(M12 * cw))) - f(sw * f(f(M21 * sw) + f(M22 * cw))));
  const S21 = f(f(sw * f(f(M11 * cw) - f(M12 * sw))) + f(cw * f(f(M21 * cw) - f(M22 * sw))));
  const S22 = f(f(sw * f(f(M11 * sw) + f(M12 * cw))) + f(cw * f(f(M21 * sw) + f(M22 * cw))));
  return { x: at[0], y: at[1], m: [S11, S21, S12, S22] };
}

/**
 * The primary image of the plate point (px, py) seen through the lens (ADR 0097): the point is
 * a source β, its image θ solves θ − α(θ) = β by damped Newton steps from θ = β + α(β), and a
 * shape at the source is stretched by A⁻¹ there. `m` is the plate-space map (column-major) taking
 * a shape at the source to its image; the position is where the image sits. `kz` is the object's
 * share of the lens (`lensDepthK`, ADR 0102).
 */
export function lensImage(
  L: SkyLens,
  px: number,
  py: number,
  withMap = true,
  kz = 1,
): { x: number; y: number; m: M2 } {
  const S = lensSetup(L, px, py, kz);
  const a0 = S.defl(S.b[0], S.b[1]);
  const t = newton(S, [f(S.b[0] + a0[0]), f(S.b[1] + a0[1])]);
  return imageAt(L, S, t, withMap);
}

/**
 * The counter-image of the plate point (ADR 0103): the second root of the lens equation, on the
 * far side of the lens, which a source inside the caustic has (for a lens whose deflection has a
 * constant size, θ = β − α(β) is it exactly). Found by the same Newton steps from θ = β − α(β);
 * null when they do not reach a root (the lens equation to `LENS_CONV`) or reach the primary
 * image (within `LENS_SEP`): the source has no counter-image. Its map A⁻¹ has a negative
 * determinant, so a drawing there is mirrored, as it is.
 */
export function lensCounter(
  L: SkyLens,
  px: number,
  py: number,
  withMap = true,
  kz = 1,
): { x: number; y: number; m: M2 } | null {
  const S = lensSetup(L, px, py, kz);
  const a0 = S.defl(S.b[0], S.b[1]);
  const prim = newton(S, [f(S.b[0] + a0[0]), f(S.b[1] + a0[1])]);
  if (L.natural) {
    const r = otherRoots(S, a0, prim, 0)[0];
    return r ? imageAt(L, S, r, withMap) : null;
  }
  const t = newton(S, [f(S.b[0] - a0[0]), f(S.b[1] - a0[1])]);
  const a = S.defl(t[0], t[1]);
  const res = sqrt(f(f(f(t[0] - a[0] - S.b[0]) ** 2) + f(f(t[1] - a[1] - S.b[1]) ** 2)));
  const sep = sqrt(f(f(f(t[0] - prim[0]) ** 2) + f(f(t[1] - prim[1]) ** 2)));
  if (!(res < LENS_CONV) || !(sep > LENS_SEP)) return null;
  return imageAt(L, S, t, withMap);
}

/**
 * The side images of the plate point (`lensAuto`, ADR 0120): a source inside the caustic of a lens
 * with shear or ellipticity has four images, two on the cross at right angles to the primary and
 * counter pair. `which` 0 and 1 are the roots found by the same Newton steps from the two points
 * `±rot90(α(β))` (a quarter turn round the ring), kept when the lens equation holds to `LENS_CONV`
 * and the root is `LENS_SEP` from the primary image, from the counter-image when it has one, and
 * (for `which` 1) from the first side image. null otherwise. Twin of `lens_side`.
 */
export function lensSide(
  L: SkyLens,
  px: number,
  py: number,
  which: 0 | 1,
  withMap = true,
  kz = 1,
): { x: number; y: number; m: M2 } | null {
  const S = lensSetup(L, px, py, kz);
  const a0 = S.defl(S.b[0], S.b[1]);
  const prim = newton(S, [f(S.b[0] + a0[0]), f(S.b[1] + a0[1])]);
  const r = otherRoots(S, a0, prim, 1 + which)[1 + which];
  return r ? imageAt(L, S, r, withMap) : null;
}

/**
 * The roots of the lens equation other than the primary image, in a fixed order (`lensAuto`, ADR
 * 0120/0126): Newton from v21's counter seed β − α(β), straight across the ring from the primary
 * image (−θp), and a quarter turn either way round it (±rot90 θp); a root is kept when the lens
 * equation holds to `LENS_CONV` and it is `LENS_SEP` from the primary image and the roots kept
 * before it. Index 0 is the counter-image, 1 and 2 the side images. Stops once `need` + 1 roots are
 * kept. A source near the centre has β and α(β) small, so v21's seed alone missed the ring's far side
 * and a quad's cross: the primary image sits on the ring and seeds the rest. Twin of `lens_roots`.
 */
function otherRoots(
  S: Pick<Solved, 'b' | 'jac' | 'defl'>,
  a0: [number, number],
  prim: [number, number],
  need: number,
): [number, number][] {
  const seeds: [number, number][] = [
    [f(S.b[0] - a0[0]), f(S.b[1] - a0[1])],
    [f(-prim[0]), f(-prim[1])],
    [f(-prim[1]), prim[0]],
    [prim[1], f(-prim[0])],
  ];
  const out: [number, number][] = [];
  for (const sd of seeds) {
    const t = newton(S, sd, LENS_STEPS_SIDE);
    const a = S.defl(t[0], t[1]);
    const res = sqrt(f(f(f(t[0] - a[0] - S.b[0]) ** 2) + f(f(t[1] - a[1] - S.b[1]) ** 2)));
    const far = (o: [number, number]) =>
      sqrt(f(f(f(t[0] - o[0]) ** 2) + f(f(t[1] - o[1]) ** 2))) > LENS_SEP;
    if (!(res < LENS_CONV) || !far(prim) || !out.every(far)) continue;
    out.push(t);
    if (out.length > need) break;
  }
  return out;
}

/**
 * The central image of the plate point (`lensAuto`, ADR 0128): a lens with a core has an odd image
 * at its centre, strongly demagnified (|mu| much below 1). Newton from the lens centre; kept when the
 * lens equation holds to `LENS_CONV` and it is `LENS_SEP` from the primary image and from the other
 * roots. null otherwise. Twin of `lens_central`.
 */
export function lensCentral(
  L: SkyLens,
  px: number,
  py: number,
  withMap = true,
  kz = 1,
): { x: number; y: number; m: M2 } | null {
  const S = lensSetup(L, px, py, kz);
  const a0 = S.defl(S.b[0], S.b[1]);
  const prim = newton(S, [f(S.b[0] + a0[0]), f(S.b[1] + a0[1])]);
  const t = newton(S, [0, 0], LENS_STEPS_SIDE);
  const a = S.defl(t[0], t[1]);
  const res = sqrt(f(f(f(t[0] - a[0] - S.b[0]) ** 2) + f(f(t[1] - a[1] - S.b[1]) ** 2)));
  const far = (o: [number, number]) =>
    sqrt(f(f(f(t[0] - o[0]) ** 2) + f(f(t[1] - o[1]) ** 2))) > LENS_SEP;
  if (!(res < LENS_CONV) || !far(prim) || !otherRoots(S, a0, prim, 2).every(far)) return null;
  return imageAt(L, S, t, withMap);
}

/**
 * Root `idx` of the lens equation other than the primary image: 0 the counter-image, 1 and 2 the
 * side images (`lensAuto`); a drawing's rows at each go through it vertex by vertex (ADR 0126).
 */
export function lensRoot(
  L: SkyLens,
  px: number,
  py: number,
  idx: number,
  withMap = true,
  kz = 1,
): { x: number; y: number; m: M2 } | null {
  if (idx >= 3) return lensCentral(L, px, py, withMap, kz);
  return idx <= 0
    ? lensCounter(L, px, py, withMap, kz)
    : lensSide(L, px, py, idx >= 2 ? 1 : 0, withMap, kz);
}

export { lensDepthK };
