/**
 * Forward deformation maps from a galaxy's canonical emitter frame to world space
 * (RENDERER_ARCHITECTURE.md (b), "Deformation").
 *
 * Every galaxy is emitted once, isolated and face-on, in its canonical frame. A map then places it:
 *
 * - identity: an isolated galaxy. No post-pass runs at all, so the buffer is bit-identical.
 * - rigid: rotation, uniform scale and translation (static companions; hot components of a merger).
 * - tidal: rigid placement plus the flow-map displacement D of a merger simulation, measured against
 *   the unperturbed reference state. Covariances go through the Jacobian, Sigma' = J Sigma J^T.
 *
 * Nothing here builds a density or inverts the map.
 *
 * This is the G7 seam. Today the tidal map comes from the restricted merger simulation in
 * sim/merger-sim.ts (test-particle phase sheets and collisional gas rings moving in the two
 * progenitors' analytic potentials). A future self-consistent N-body + gas simulation replaces
 * that source without touching the emitters or the renderer: it must produce this same
 * DeformationMap (x, J, stretch, unbound per canonical point), plus the shock, compression and
 * star-formation fields that today come from the merger sim's shock proxy and gas-depletion
 * starburst gain. Emitters stay canonical and isolated; only the map and those fields change.
 */

import { Word, metaComponent, metaArchetype, withComponent } from '../generated/abi';
import type { MergerFlowLattice } from '../sim/merger-sim';
import { packHalf2x16AsU32, RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, SplatComponent } from '../types';

export type Vec3 = [number, number, number];
/** Row-major 3x3. */
export type Mat3 = Float64Array;

/** Kinematic class of a component: cold discs follow the flow map, hot spheroids move rigidly. */
export function isHotComponent(component: number): boolean {
  return component === SplatComponent.BULGE || component === SplatComponent.HALO;
}

/** G3 selects core motion, material flow or a rotating pattern per canonical sample. */
export type Transport = 'rigid' | 'material' | 'pattern';

/** G3 output in scene world units. G5 can supply local heating without changing transport. */
export interface MapSample {
  x: Vec3;
  /** d x_world / d p_canonical, row-major. */
  J: Mat3;
  /** Tidal stretch (current distance from the core over the initial radius) at the sample. */
  stretch: number;
  /** True once the sample has left its progenitor: beyond the Jacobi radius and stretched. */
  unbound: boolean;
  /** Dissipated orbital energy fraction [0, 1], when modelled. */
  shock?: number;
  /** Compression rate −d ln det J / dt in yr⁻¹, when modelled. */
  compressionPerYr?: number;
}

export function newMapSample(): MapSample {
  return { x: [0, 0, 0], J: new Float64Array(9), stretch: 1, unbound: false };
}

/**
 * G2/G3 forward map bound to one galaxy. Input is the unperturbed present position in
 * canonical Cartesian units, with identity represented by null in PlacedGalaxy. J carries
 * covariance as J Σ Jᵀ. Splitting redistributes the original mass and light, including
 * unbound material. In isolation there must be no differential shear from the map.
 */
export interface DeformationMap {
  readonly kind: 'rigid' | 'tidal';
  /** World length per canonical length for the rigid part (used to bound the deformation). */
  readonly scale: number;
  /**
   * Years since unbound material left its disc (0 = none). Diffuse stars younger than this cannot
   * have formed from the torn-off disc's arm wave, so their population is aged by it.
   */
  readonly tailAgeYr: number;
  map(px: number, py: number, pz: number, hot: boolean, out: MapSample): void;
}

/**
 * Proper rotation taking the canonical frame to a disc basis (e1, e2, n) with the disc spinning
 * about +n. The emitter's discs spin about -winding * z (`evalSpiralKinematics`: stars drift at
 * -winding * (Omega - Omega_p)), so canonical z goes to -winding * n and arms stay trailing.
 * Columns are the images of the canonical axes.
 */
export function canonicalToDiscBasis(e1: Vec3, e2: Vec3, n: Vec3, winding: 1 | -1): Mat3 {
  const sY = -winding;
  return new Float64Array([
    e1[0], sY * e2[0], sY * n[0],
    e1[1], sY * e2[1], sY * n[1],
    e1[2], sY * e2[2], sY * n[2],
  ]);
}

export class RigidMap implements DeformationMap {
  readonly kind = 'rigid' as const;
  readonly tailAgeYr = 0;
  constructor(
    private readonly origin: Vec3,
    /** Canonical -> world rotation (proper, row-major). */
    private readonly rot: Mat3,
    readonly scale: number,
  ) {}

  map(px: number, py: number, pz: number, _hot: boolean, out: MapSample): void {
    const R = this.rot;
    const s = this.scale;
    for (let a = 0; a < 3; a++) {
      out.x[a] = this.origin[a]! + s * (R[a * 3]! * px + R[a * 3 + 1]! * py + R[a * 3 + 2]! * pz);
    }
    for (let k = 0; k < 9; k++) out.J[k] = s * R[k]!;
    out.stretch = 1;
    out.unbound = false;
  }
}

/**
 * "Unbound" proxy (no energies are stored): the material sits beyond its progenitor's Jacobi radius
 * and has been carried out to well beyond its initial orbit.
 */
const UNBOUND_STRETCH = 1.8;
/** Corner displacements further apart than this many progenitor disc scale lengths are a tear. */
const TEAR_RD = 2.5;
/** Canonical half-step for the Jacobian's central differences (emitter units; disc scale 0.55). */
const FD_H = 0.05;

export interface TidalMapInputs {
  /** Progenitor core, simulation coordinates. */
  coreSim: Vec3;
  frameCentre: Vec3;
  /** world = (sim - frameCentre) * frameScale. */
  frameScale: number;
  /** Simulation length per canonical length. */
  simPerCanonical: number;
  /** Canonical -> simulation rotation (proper). */
  rot: Mat3;
  e1: Vec3;
  e2: Vec3;
  n: Vec3;
  flow: MergerFlowLattice;
  /** Jacobi radius (sim units). */
  jacobiR: number;
  /** Progenitor disc scale length (sim units), sets the tear threshold. */
  rd: number;
  /** See `DeformationMap.tailAgeYr`. */
  tailAgeYr: number;
}

export class TidalMap implements DeformationMap {
  readonly kind = 'tidal' as const;
  readonly scale: number;
  readonly tailAgeYr: number;
  private readonly tear2: number;
  private readonly dA: Vec3 = [0, 0, 0];
  private readonly mA: Vec3 = [0, 0, 0];
  private readonly mC: Vec3 = [0, 0, 0];
  private stretchScratch = 1;

  constructor(readonly m: TidalMapInputs) {
    this.scale = m.frameScale * m.simPerCanonical;
    this.tailAgeYr = Math.max(m.tailAgeYr, 0);
    this.tear2 = (TEAR_RD * m.rd) ** 2;
  }

  /** Flow displacement (sim units) at sim-frame disc-plane polar position (R, theta). */
  private flowAt(R: number, theta: number, out: Vec3): number {
    const f = this.m.flow;
    const nR = f.nR;
    let i0 = 0;
    let t = 0;
    let fade = 1;
    if (R <= f.refR[0]!) {
      // Inside the innermost ring the displacement fades to the core's own (zero by definition).
      fade = R / Math.max(f.refR[0]!, 1e-6);
    } else if (R >= f.refR[nR - 1]!) {
      i0 = nR - 1;
    } else {
      let lo = 0;
      let hi = nR - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (f.refR[mid]! <= R) lo = mid;
        else hi = mid;
      }
      i0 = lo;
      t = (R - f.refR[lo]!) / Math.max(f.refR[lo + Word.pos + 1]! - f.refR[lo]!, 1e-9);
    }
    const i1 = Math.min(i0 + 1, nR - 1);
    const sA = this.ringAt(i0, theta, this.mA);
    const sB = this.ringAt(i1, theta, this.mC);
    // Radial tear: the two rings disagree by more than the tear limit -> nearest ring only.
    const dx = this.mA[0] - this.mC[0];
    const dy = this.mA[1] - this.mC[1];
    const dz = this.mA[2] - this.mC[2];
    const torn = dx * dx + dy * dy + dz * dz > this.tear2;
    const w = torn ? (t < 0.5 ? 0 : 1) : t;
    for (let a = 0; a < 3; a++) out[a] = fade * ((1 - w) * this.mA[a]! + w * this.mC[a]!);
    return (1 - w) * sA + w * sB;
  }

  /** Displacement on ring `ir` at present azimuth theta into `out`; returns the stretch there. */
  private ringAt(ir: number, theta: number, out: Vec3): number {
    const f = this.m.flow;
    const nPhi = f.nPhi;
    let fj = ((theta - f.refPhase[ir]!) * nPhi) / (2.0 * Math.PI);
    fj -= Math.floor(fj / nPhi) * nPhi;
    const j0 = Math.min(Math.floor(fj), nPhi - 1);
    const j1 = (j0 + 1) % nPhi;
    const u = fj - j0;
    const o0 = (ir * nPhi + j0) * 3;
    const o1 = (ir * nPhi + j1) * 3;
    // Five stencil samples per point, two rings per sample. Keep both
    // endpoints local instead of round-tripping through scratch arrays.
    const x = f.disp[o0]!, y = f.disp[o0 + 1]!, z = f.disp[o0 + 2]!;
    const x1 = f.disp[o1]!, y1 = f.disp[o1 + 1]!, z1 = f.disp[o1 + 2]!;
    const dx = x - x1, dy = y - y1, dz = z - z1;
    const torn = dx * dx + dy * dy + dz * dz > this.tear2;
    const w = torn ? (u < 0.5 ? 0 : 1) : u;
    out[0] = (1 - w) * x + w * x1;
    out[1] = (1 - w) * y + w * y1;
    out[2] = (1 - w) * z + w * z1;
    return (1 - w) * f.stretch[ir * nPhi + j0]! + w * f.stretch[ir * nPhi + j1]!;
  }

  /** Deformed mid-plane point (sim units) of canonical (px, py, 0). */
  private midPlane(px: number, py: number, out: Vec3): void {
    const { rot: R, simPerCanonical: s, coreSim: c, e1, e2 } = this.m;
    const qx = s * (R[0]! * px + R[1]! * py);
    const qy = s * (R[3]! * px + R[4]! * py);
    const qz = s * (R[6]! * px + R[7]! * py);
    const a = qx * e1[0] + qy * e1[1] + qz * e1[2];
    const b = qx * e2[0] + qy * e2[1] + qz * e2[2];
    this.stretchScratch = this.flowAt(Math.hypot(a, b), Math.atan2(b, a), this.dA);
    out[0] = c[0] + qx + this.dA[0];
    out[1] = c[1] + qy + this.dA[1];
    out[2] = c[2] + qz + this.dA[2];
  }

  private readonly p0: Vec3 = [0, 0, 0];
  private readonly px0: Vec3 = [0, 0, 0];
  private readonly px1: Vec3 = [0, 0, 0];
  private readonly py0: Vec3 = [0, 0, 0];
  private readonly py1: Vec3 = [0, 0, 0];

  map(px: number, py: number, pz: number, hot: boolean, out: MapSample, positionOnly = false): void {
    const { rot: R, simPerCanonical: s, coreSim: c, frameCentre: fc, frameScale: sc } = this.m;
    if (hot) {
      // Hot spheroids phase-mix, so they ride the core rigidly (the "weak joint").
      for (let a = 0; a < 3; a++) {
        const q = s * (R[a * 3]! * px + R[a * 3 + 1]! * py + R[a * 3 + 2]! * pz);
        out.x[a] = (c[a]! + q - fc[a]!) * sc;
      }
      if (positionOnly) return;
      for (let k = 0; k < 9; k++) out.J[k] = sc * s * R[k]!;
      out.stretch = 1;
      out.unbound = false;
      return;
    }
    this.midPlane(px - FD_H, py, this.px0);
    this.midPlane(px + FD_H, py, this.px1);
    this.midPlane(px, py - FD_H, this.py0);
    this.midPlane(px, py + FD_H, this.py1);
    this.midPlane(px, py, this.p0);
    const stretch = this.stretchScratch;
    const inv = 1.0 / (2.0 * FD_H);
    const jx: Vec3 = [
      (this.px1[0] - this.px0[0]) * inv,
      (this.px1[1] - this.px0[1]) * inv,
      (this.px1[2] - this.px0[2]) * inv,
    ];
    const jy: Vec3 = [
      (this.py1[0] - this.py0[0]) * inv,
      (this.py1[1] - this.py0[1]) * inv,
      (this.py1[2] - this.py0[2]) * inv,
    ];
    // Third column: the deformed sheet's unit normal, thickness preserved. Oriented like the
    // rigid image of canonical z so a non-folded sheet keeps its handedness.
    let nx = jx[1] * jy[2] - jx[2] * jy[1];
    let ny = jx[2] * jy[0] - jx[0] * jy[2];
    let nz = jx[0] * jy[1] - jx[1] * jy[0];
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-12) {
      nx = R[2]!;
      ny = R[5]!;
      nz = R[8]!;
    } else {
      nx /= nl;
      ny /= nl;
      nz /= nl;
    }
    // Freeze the normal across each splat. The first two columns omit sc * s * pz times
    // dn/dpx and dn/dpy: differentiating the sampled normal would require a second stencil
    // across piecewise-interpolated flow cells. The omission vanishes in the mid-plane but
    // can under- or overestimate off-plane covariance where the sheet bends sharply.
    const zs = s * pz;
    out.x[0] = (this.p0[0] + nx * zs - fc[0]) * sc;
    out.x[1] = (this.p0[1] + ny * zs - fc[1]) * sc;
    out.x[2] = (this.p0[2] + nz * zs - fc[2]) * sc;
    if (positionOnly) return;
    const J = out.J;
    J[0] = sc * jx[0]; J[1] = sc * jy[0]; J[2] = sc * s * nx;
    J[3] = sc * jx[1]; J[4] = sc * jy[1]; J[5] = sc * s * ny;
    J[6] = sc * jx[2]; J[7] = sc * jy[2]; J[8] = sc * s * nz;
    out.stretch = stretch;
    const dr = Math.hypot(this.p0[0] - c[0], this.p0[1] - c[1], this.p0[2] - c[2]);
    out.unbound = stretch > UNBOUND_STRETCH && dr > this.m.jacobiR;
  }
}

// ---------------------------------------------------------------------------------------------
// Small dense linear algebra (3x3, row-major, f64).

function mul3(A: Mat3, B: Mat3, out: Mat3): Mat3 {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = A[r * 3]! * B[c]! + A[r * 3 + 1]! * B[3 + c]! + A[r * 3 + 2]! * B[6 + c]!;
    }
  }
  return out;
}

function transpose3(A: Mat3, out: Mat3): Mat3 {
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[c * 3 + r] = A[r * 3 + c]!;
  return out;
}

function det3(A: Mat3): number {
  return (
    A[0]! * (A[4]! * A[8]! - A[5]! * A[7]!) -
    A[1]! * (A[3]! * A[8]! - A[5]! * A[6]!) +
    A[2]! * (A[3]! * A[7]! - A[4]! * A[6]!)
  );
}

/**
 * Cyclic Jacobi eigendecomposition of a symmetric 3x3: S = V diag(w) V^T, columns of V are the
 * eigenvectors. S is overwritten.
 */
export function symEigen3(S: Mat3, V: Mat3, w: Float64Array): void {
  V.fill(0);
  V[0] = 1;
  V[4] = 1;
  V[8] = 1;
  for (let sweep = 0; sweep < 24; sweep++) {
    const off = S[1]! * S[1]! + S[2]! * S[2]! + S[5]! * S[5]!;
    const diag = S[0]! * S[0]! + S[4]! * S[4]! + S[8]! * S[8]!;
    if (off <= 1e-30 * Math.max(diag, 1e-300)) break;
    // Fixed Jacobi order (0,1), (0,2), (1,2), without per-sweep arrays.
    for (let pair = 0; pair < 3; pair++) {
      const p = pair === 2 ? 1 : 0;
      const q = pair === 0 ? 1 : 2;
      const apq = S[p * 3 + q]!;
      if (Math.abs(apq) < 1e-300) continue;
      const app = S[p * 4]!;
      const aqq = S[q * 4]!;
      const theta = (aqq - app) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const sn = t * c;
      for (let k = 0; k < 3; k++) {
        const skp = S[k * 3 + p]!;
        const skq = S[k * 3 + q]!;
        S[k * 3 + p] = c * skp - sn * skq;
        S[k * 3 + q] = sn * skp + c * skq;
      }
      for (let k = 0; k < 3; k++) {
        const spk = S[p * 3 + k]!;
        const sqk = S[q * 3 + k]!;
        S[p * 3 + k] = c * spk - sn * sqk;
        S[q * 3 + k] = sn * spk + c * sqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = V[k * 3 + p]!;
        const vkq = V[k * 3 + q]!;
        V[k * 3 + p] = c * vkp - sn * vkq;
        V[k * 3 + q] = sn * vkp + c * vkq;
      }
    }
  }
  w[0] = S[0]!;
  w[1] = S[4]!;
  w[2] = S[8]!;
}

/** Hamilton quaternion [x, y, z, w] -> rotation (row-major; columns are the local axes in world). */
export function quatToMat3(qx: number, qy: number, qz: number, qw: number, out: Mat3): Mat3 {
  const l = Math.hypot(qx, qy, qz, qw) || 1;
  const x = qx / l, y = qy / l, z = qz / l, w = qw / l;
  out[0] = 1 - 2 * (y * y + z * z); out[1] = 2 * (x * y - w * z); out[2] = 2 * (x * z + w * y);
  out[3] = 2 * (x * y + w * z); out[4] = 1 - 2 * (x * x + z * z); out[5] = 2 * (y * z - w * x);
  out[6] = 2 * (x * z - w * y); out[7] = 2 * (y * z + w * x); out[8] = 1 - 2 * (x * x + y * y);
  return out;
}

/** Proper rotation (row-major) -> Hamilton quaternion [x, y, z, w]. */
export function mat3ToQuatXyzw(m: Mat3): [number, number, number, number] {
  const m00 = m[0]!, m01 = m[1]!, m02 = m[2]!;
  const m10 = m[3]!, m11 = m[4]!, m12 = m[5]!;
  const m20 = m[6]!, m21 = m[7]!, m22 = m[8]!;
  const tr = m00 + m11 + m22;
  let x: number, y: number, z: number, w: number;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1.0) * 2;
    w = 0.25 * s; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s;
  }
  const l = Math.hypot(x, y, z, w) || 1;
  return [x / l, y / l, z / l, w / l];
}

/**
 * Bounds on the singular values of the deformation relative to the rigid placement. Folds compress
 * and tails stretch, but past these a single Gaussian becomes a needle (the old "hair") or a smear.
 * The anisotropy bound thickens the short axis instead of thinning it further, so a stretched tail
 * reads as a broad ribbon of overlapping splats. Flux is unchanged either way; only the footprint
 * is bounded.
 */
export const DEFORM_SIGMA_MIN = 0.5;
export const DEFORM_SIGMA_MAX = 3.0;
export const DEFORM_ANISOTROPY_MAX = 3.0;

/**
 * Archetypes younger than the encounter: H II regions, star clusters and resolved stars formed in
 * (or are points of) the present gas, so they ride the flow but are not sheared by its history.
 */
/**
 * Dust clouds are dissipative and self-gravitating: a molecular cloud lives 20-30 Myr, far shorter
 * than a tidal tail, so its shape is set by its present state, not stretched by the encounter's
 * history. Clouds ride the flow and turn with it (the polar rotation of F) but keep their emitted
 * shape. Shearing them through J was what turned filaments into hair and nuclear spray.
 */
function isTurnOnly(archetype: number): boolean {
  return archetype === SplatArchetype.FRACTAL_DUST;
}

function isPositionOnly(archetype: number): boolean {
  return (
    archetype === SplatArchetype.HII_NEBULA ||
    archetype === SplatArchetype.STAR_CLUSTER ||
    archetype === SplatArchetype.POINT_STAR
  );
}

// Reuse the polar decomposition workspace for a whole stream. Each
// accepted column is overwritten, including the rank-two completion.
function polarWorkspace() {
  return {
    F: new Float64Array(9), Ft: new Float64Array(9), FtF: new Float64Array(9),
    U: new Float64Array(9), V: new Float64Array(9), w: new Float64Array(3),
    sig: [0, 0, 0], sc: [0, 0, 0], ok: [false, false, false],
  };
}

/**
 * With `rotationOnly`, J becomes scale * (the rotation of F's polar decomposition, F = R U): the
 * local turn of the flow without its stretch.
 *
 * Clamp the singular values of F = J / scale to [DEFORM_SIGMA_MIN, DEFORM_SIGMA_MAX] in place:
 * F = U S V^T -> U clamp(S) V^T. Rank-deficient directions borrow U from the other two columns.
 */
export function clampDeformation(J: Mat3, scale: number, rotationOnly = false,
  workspace = polarWorkspace()): boolean {
  const { F, Ft, FtF, V, w, U, sig, sc, ok } = workspace;
  for (let k = 0; k < 9; k++) F[k] = J[k]! / scale;
  transpose3(F, Ft);
  mul3(Ft, F, FtF);
  symEigen3(FtF, V, w);
  // Forming FᵀF squares the condition number. Round-off in a null direction therefore
  // looks like a singular value of order sqrt(epsilon) times the largest stretch.
  const tolerance = 1e-7 * Math.max(1, Math.sqrt(Math.max(w[0]!, w[1]!, w[2]!)));
  let nOk = 0;
  for (let k = 0; k < 3; k++) {
    sig[k] = Math.sqrt(Math.max(w[k]!, 0));
    ok[k] = sig[k]! > tolerance;
    if (ok[k]) {
      for (let r = 0; r < 3; r++) {
        U[r * 3 + k] =
          (F[r * 3]! * V[k]! + F[r * 3 + 1]! * V[3 + k]! + F[r * 3 + 2]! * V[6 + k]!) / sig[k]!;
      }
      nOk++;
    }
  }
  if (nOk < 2) {
    // Collapsed to a line or a point: no usable shape left; the caller falls back to the rigid J.
    return false;
  }
  if (nOk === 2) {
    const m = ok.indexOf(false);
    const a = (m + 1) % 3;
    const b = (m + 2) % 3;
    U[m] = U[3 + a]! * U[6 + b]! - U[6 + a]! * U[3 + b]!;
    U[3 + m] = U[6 + a]! * U[b]! - U[a]! * U[6 + b]!;
    U[6 + m] = U[a]! * U[3 + b]! - U[3 + a]! * U[b]!;
  }
  if (rotationOnly && det3(U) * det3(V) < 0) {
    // Polar rotation must be proper: flip the weakest singular direction (a fold).
    const m = sig.indexOf(Math.min(...sig));
    for (let r = 0; r < 3; r++) U[r * 3 + m] = -U[r * 3 + m]!;
  }
  for (let k = 0; k < 3; k++) sc[k] = rotationOnly ? 1 : Math.min(Math.max(sig[k]!, DEFORM_SIGMA_MIN), DEFORM_SIGMA_MAX);
  const floor = Math.max(...sc) / DEFORM_ANISOTROPY_MAX;
  for (let k = 0; k < 3; k++) sc[k] = Math.max(sc[k]!, floor);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = 0; k < 3; k++) {
        const sk = sc[k]!;
        acc += U[r * 3 + k]! * sk * V[c * 3 + k]!;
      }
      J[r * 3 + c] = scale * acc;
    }
  }
  return true;
}

/**
 * Needle bound on the deformed shape: the major-to-middle axis ratio may not exceed the emitted
 * splat's own ratio or DEFORM_ANISOTROPY_MAX, whichever is larger. The clamp above bounds F, but an
 * already elongated splat (a dust filament) stretched along its length by F would still become a
 * hair; here the middle axis is thickened instead, keeping the major axis, orientation and flux.
 * Eigenvalues `w` are variances, modified in place.
 */
export function boundNeedle(w: Float64Array, sx: number, sy: number, sz: number): void {
  const lo = Math.min(sx, sy, sz);
  const hi = Math.max(sx, sy, sz);
  const mid = sx + sy + sz - lo - hi;
  const limit = Math.max(hi / Math.max(mid, 1e-12), DEFORM_ANISOTROPY_MAX);
  let kMax = 0;
  for (let k = 1; k < 3; k++) if (w[k]! > w[kMax]!) kMax = k;
  const a = (kMax + 1) % 3;
  const b = (kMax + 2) % 3;
  const kMid = w[a]! >= w[b]! ? a : b;
  const floor = w[kMax]! / (limit * limit);
  if (w[kMid]! < floor) w[kMid] = floor;
}

function f16BitsToF32(h: number): number {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >>> 10) & 0x1f;
  const m = h & 0x3ff;
  if (e === 0) return s * Math.pow(2, -14) * (m / 1024);
  if (e === 31) return m === 0 ? s * Infinity : NaN;
  return s * Math.pow(2, e - 15) * (1 + m / 1024);
}

/**
 * Push splats [start, end) of a canonical-frame buffer through `map`, in place: positions forward
 * mapped, covariances through J (Sigma' = J Sigma J^T), cold disc splats that have left their
 * progenitor relabelled TIDAL. Luminosity and every other word are untouched, so flux is conserved
 * exactly.
 */
export function deformSplatRange(
  buf: Float32Array,
  words: Uint32Array,
  start: number,
  end: number,
  map: DeformationMap,
): void {
  const smp = newMapSample();
  const workspace = polarWorkspace();
  const Rq = new Float64Array(9);
  const M = new Float64Array(9);
  const Mt = new Float64Array(9);
  const S = new Float64Array(9);
  const V = new Float64Array(9);
  const w = new Float64Array(3);
  for (let i = start; i < end; i++) {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS;
    const pop = words[o + Word.meta]!;
    const comp = metaComponent(pop);
    if (comp === SplatComponent.FOREGROUND_STAR) continue; // scene overlay, not part of the galaxy
    const archetype = metaArchetype(pop);
    const hot = isHotComponent(comp);
    const px = buf[o]!;
    const py = buf[o + Word.pos + 1]!;
    const pz = buf[o + Word.pos + 2]!;
    map.map(px, py, pz, hot, smp);
    buf[o] = smp.x[0];
    buf[o + Word.pos + 1] = smp.x[1];
    buf[o + Word.pos + 2] = smp.x[2];
    const unbound = smp.unbound;
    const rigidShape = map.kind === 'rigid' || hot || isPositionOnly(archetype) || isTurnOnly(archetype);
    if (map.kind !== 'rigid' && !hot) {
      if (isPositionOnly(archetype)) map.map(px, py, pz, true, smp); // rigid J only
      else if (isTurnOnly(archetype) && !clampDeformation(smp.J, map.scale, true, workspace)) map.map(px, py, pz, true, smp);
    }

    const sx = buf[o + Word.scale]!;
    const sy = buf[o + Word.scale + 1]!;
    const sz = buf[o + Word.scale + 2]!;
    quatToMat3(buf[o + Word.quat]!, buf[o + Word.quat + 1]!, buf[o + Word.quat + 2]!, buf[o + Word.quat + 3]!, Rq);

    if (rigidShape) {
      // J = s * R: rotate the quaternion and scale the axes, keeping axis order (boxy shapes).
      const s = map.scale;
      for (let k = 0; k < 9; k++) M[k] = smp.J[k]! / s;
      const q = mat3ToQuatXyzw(mul3(M, Rq, S));
      buf[o + Word.scale] = Math.max(sx * s, 1e-4);
      buf[o + Word.scale + 1] = Math.max(sy * s, 1e-4);
      buf[o + Word.scale + 2] = Math.max(sz * s, 1e-4);
      buf[o + Word.quat] = q[0];
      buf[o + Word.quat + 1] = q[1];
      buf[o + Word.quat + 2] = q[2];
      buf[o + Word.quat + 3] = q[3];
      continue;
    }

    if (!clampDeformation(smp.J, map.scale, false, workspace)) map.map(px, py, pz, true, smp);
    // A = J R diag(s); Sigma' = A A^T.
    mul3(smp.J, Rq, M);
    for (let r = 0; r < 3; r++) {
      M[r * 3] = M[r * 3]! * sx;
      M[r * 3 + 1] = M[r * 3 + 1]! * sy;
      M[r * 3 + 2] = M[r * 3 + 2]! * sz;
    }
    mul3(M, transpose3(M, Mt), S);
    symEigen3(S, V, w);
    boundNeedle(w, sx, sy, sz);
    if (det3(V) < 0) {
      V[2] = -V[2]!;
      V[5] = -V[5]!;
      V[8] = -V[8]!;
    }
    const q = mat3ToQuatXyzw(V);
    buf[o + Word.scale] = Math.max(Math.sqrt(Math.max(w[0]!, 0)), 1e-4);
    buf[o + Word.scale + 1] = Math.max(Math.sqrt(Math.max(w[1]!, 0)), 1e-4);
    buf[o + Word.scale + 2] = Math.max(Math.sqrt(Math.max(w[2]!, 0)), 1e-4);
    buf[o + Word.quat] = q[0];
    buf[o + Word.quat + 1] = q[1];
    buf[o + Word.quat + 2] = q[2];
    buf[o + Word.quat + 3] = q[3];

    if (unbound && comp === SplatComponent.DISC) {
      words[o + Word.meta] = withComponent(pop, SplatComponent.TIDAL);
      if (archetype === SplatArchetype.DIFFUSE_STELLAR && map.tailAgeYr > 0) {
        const packed = words[o + Word.spec01]!;
        const logAge = f16BitsToF32(packed & 0xffff);
        const logZ = f16BitsToF32(packed >>> 16);
        words[o + Word.spec01] = packHalf2x16AsU32(Math.log10(Math.pow(10, logAge) + map.tailAgeYr), logZ);
      }
    }
  }
}

/** Forward-map a single canonical point (anchors, donors). Returns the sample for its J. */
export function mapPoint(map: DeformationMap, p: Vec3, hot: boolean, out: MapSample = newMapSample()): MapSample {
  map.map(p[0], p[1], p[2], hot, out);
  return out;
}

/** A canonical base catalogue contains only point stars with identical
 * axes and identity rotation. Tidal placement moves their centres but
 * applies the same rigid transform to every shape, even for hot stars. */
export function placeBaseCatalogue(buf: Float32Array, count: number, map: DeformationMap): void {
  const words = new Uint32Array(buf.buffer, buf.byteOffset, buf.length);
  if (!(map instanceof TidalMap) || count < 2) {
    deformSplatRange(buf, words, 0, count, map);
    return;
  }
  // Compute the common axes and rotation with the normal packing path.
  deformSplatRange(buf, words, 0, 1, map);
  const sample = newMapSample();
  for (let i = 1; i < count; i++) {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS;
    const hot = isHotComponent(metaComponent(words[o + Word.meta]!));
    map.map(buf[o]!, buf[o+1]!, buf[o+2]!, hot, sample, true);
    buf[o] = sample.x[0];
    buf[o+1] = sample.x[1];
    buf[o+2] = sample.x[2];
    for (let j = 0; j < 3; j++) words[o + Word.scale + j] = words[Word.scale + j]!;
    for (let j = 0; j < 4; j++) words[o + Word.quat + j] = words[Word.quat + j]!;
  }
}
