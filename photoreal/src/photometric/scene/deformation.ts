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
import { hermiteWeights, type MergerFlowLattice } from '../sim/merger-sim';
import { columnArea } from '../physics/dust-budget';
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
  /** Graded version of `unbound` in [0, 1], continuous in position and time. */
  tidal?: number;
  /** Phase mixing into the remnant in [0, 1] (see `MergerFlowLattice.relax`). */
  relax?: number;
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
  /**
   * `role` and `seed` only matter once material has relaxed into a merger remnant: stars are
   * placed in the spheroid by their persistent seed, gas settles into the remnant's disc.
   */
  map(px: number, py: number, pz: number, hot: boolean, out: MapSample, positionOnly?: boolean,
    role?: RelaxRole, seed?: number): void;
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
 * and has been carried out to well beyond its initial orbit. Graded, not a switch, so a tail's
 * population ages continuously as it is torn off.
 */
const UNBOUND_STRETCH = [1.5, 2.2] as const;
/** Emitter disc scale length (canonical units, `EMITTER_DISC_SCALE`). */
const EMITTER_SCALE = 0.55;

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
  /** Progenitor disc scale length (sim units). */
  rd: number;
  /** See `DeformationMap.tailAgeYr`. */
  tailAgeYr: number;
  /** Unit orbital angular momentum (sim frame): the remnant's spin axis after coalescence. */
  orbitNormal?: Vec3;
}

/** Flattening of the relaxed stellar remnant (axis ratio of an E3-E4 spheroid). */
const REMNANT_FLATTENING = 0.65;
/** Thickening of a relaxed stellar splat across the former disc plane. */
const REMNANT_THICKEN = 2.5;
/** Settled gas contracts (it dissipates energy and keeps its angular momentum) into a thin disc. */
const SETTLED_GAS_CONTRACT = 0.6;
const SETTLED_GAS_THIN = 0.5;
/** Fraction of the outer settled gas plane still tilted to the progenitor disc: a warped lane. */
const SETTLED_GAS_WARP = 0.55;

/** Three uniforms in [0, 1) from a splat's persistent seed (integer avalanche hash). */
function seedUniforms(seed: number, out: number[]): void {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let k = 0; k < 3; k++) {
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    out[k] = h / 4294967296;
  }
}

/** How a relaxed sample is placed: stars join the spheroid, gas (and what forms in it) settles. */
export type RelaxRole = 'star' | 'gas';

function smooth01(e0: number, e1: number, x: number): number {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * The flow map of a disc progenitor, evaluated as one C1 interpolant with an analytic gradient.
 *
 * The lattice is sampled with Catmull-Rom cubics: periodic in label azimuth and non-uniform in
 * radius (`hermiteWeights`). Its Jacobian is therefore continuous across cells, so neighbouring
 * splats are sheared by nearly the same F and their shapes line up along the stream. The previous
 * bilinear lattice with nearest-node "tear" switches and a five-point finite-difference Jacobian
 * gave each splat in a torn cell an unrelated F (crossed dust needles, rows of identical copies)
 * and made splats jump as a switch flipped.
 *
 * A canonical point (R, theta) is the material element with label azimuth
 * theta + psi(R) - refPhase(R) (see `MergerFlowLattice.psi`): pattern transport in the bound disc,
 * material transport once a ring is torn, so a tail's splats each ride one tracer and move
 * continuously as the timeline plays.
 */
export class TidalMap implements DeformationMap {
  readonly kind = 'tidal' as const;
  readonly scale: number;
  readonly tailAgeYr: number;
  /** d(a, b)/d(px, py): canonical mid-plane to disc-plane simulation coordinates. */
  private readonly ab: Float64Array;
  private readonly cosPsi: Float64Array;
  private readonly sinPsi: Float64Array;
  private readonly idxR = new Int32Array(4);
  private readonly wR = new Float64Array(4);
  private readonly dwR = new Float64Array(4);
  private readonly P: Vec3 = [0, 0, 0];
  private readonly dPa: Vec3 = [0, 0, 0];
  private readonly dPb: Vec3 = [0, 0, 0];
  private readonly D: Vec3 = [0, 0, 0];
  private readonly dD: Vec3 = [0, 0, 0];
  private stretchScratch = 1;
  private relaxScratch = 0;
  private relaxAcc = 0;
  private readonly uni = [0, 0, 0];
  /** Remnant frame (sim): E1, E2 in the orbital plane, L the orbital spin; sY the canonical y sign. */
  private readonly remnant: { E1: Vec3; E2: Vec3; L: Vec3; sY: number };

  constructor(readonly m: TidalMapInputs) {
    this.scale = m.frameScale * m.simPerCanonical;
    this.tailAgeYr = Math.max(m.tailAgeYr, 0);
    const { rot: R, simPerCanonical: s, e1, e2 } = m;
    const col = (c: number, e: Vec3) => s * (R[c]! * e[0] + R[3 + c]! * e[1] + R[6 + c]! * e[2]);
    this.ab = new Float64Array([col(0, e1), col(1, e1), col(0, e2), col(1, e2)]);
    const psi = m.flow.psi ?? new Float64Array(m.flow.nR);
    this.cosPsi = psi.map(Math.cos);
    this.sinPsi = psi.map(Math.sin);
    const L: Vec3 = m.orbitNormal ? [...m.orbitNormal] : [...m.n];
    const d = e1[0] * L[0] + e1[1] * L[1] + e1[2] * L[2];
    let E1: Vec3 = [e1[0] - d * L[0], e1[1] - d * L[1], e1[2] - d * L[2]];
    let l1 = Math.hypot(E1[0], E1[1], E1[2]);
    if (l1 < 1e-6) {
      E1 = [...e2];
      l1 = 1;
    }
    E1 = [E1[0] / l1, E1[1] / l1, E1[2] / l1];
    const E2: Vec3 = [L[1] * E1[2] - L[2] * E1[1], L[2] * E1[0] - L[0] * E1[2], L[0] * E1[1] - L[1] * E1[0]];
    // Canonical y maps to sY e2 (see canonicalToDiscBasis): keep the same handedness when settled.
    const sY = R[1]! * e2[0] + R[4]! * e2[1] + R[7]! * e2[2] >= 0 ? 1 : -1;
    this.remnant = { E1, E2, L, sY };
  }

  /**
   * Relaxed placement (sim units) of canonical (px, py, pz) into out, its Jacobian per canonical
   * length into Jr. Stars: a flattened spheroid with the orbital phase and inclination mixed by the
   * splat's own seed (so the arm pattern dissolves, and the result is static in the remnant frame).
   * Gas: a contracted thin disc in the orbital plane, tilting towards the progenitor's plane outside
   * (a warped lane, Centaurus A), keeping the canonical azimuth so lanes stay coherent.
   */
  private relaxed(px: number, py: number, pz: number, role: RelaxRole, seed: number, out: Vec3, Jr: Mat3): void {
    const { simPerCanonical: s, coreSim: c, n } = this.m;
    const { E1, E2, L, sY } = this.remnant;
    if (role === 'star') {
      const u = this.uni;
      seedUniforms(seed, u);
      const r = Math.hypot(px, py, pz);
      const cz = 2 * u[0]! - 1;
      const sz = Math.sqrt(Math.max(0, 1 - cz * cz));
      const ph = 2 * Math.PI * u[1]!;
      const a = s * r * sz * Math.cos(ph);
      const b = s * r * sz * Math.sin(ph);
      const h = s * r * REMNANT_FLATTENING * cz;
      for (let k = 0; k < 3; k++) out[k] = c[k]! + a * E1[k]! + b * E2[k]! + h * L[k]!;
      // Shapes: the canonical axes turned into a randomly inclined orbital plane, thickened.
      const ci = 2 * u[2]! - 1;
      const si = Math.sqrt(Math.max(0, 1 - ci * ci));
      const ca = Math.cos(ph), sa = Math.sin(ph);
      const tz: Vec3 = [-si * sa, si * ca, ci];
      const tx: Vec3 = [ca, sa, 0];
      const ty: Vec3 = [tz[1] * tx[2] - tz[2] * tx[1], tz[2] * tx[0] - tz[0] * tx[2], tz[0] * tx[1] - tz[1] * tx[0]];
      for (let k = 0; k < 3; k++) {
        const col = (v: Vec3, f: number) => f * s * (v[0] * E1[k]! + v[1] * E2[k]! + v[2] * L[k]!);
        Jr[k * 3] = col(tx, 1);
        Jr[k * 3 + 1] = col(ty, sY);
        Jr[k * 3 + 2] = col(tz, sY * REMNANT_THICKEN);
      }
      return;
    }
    const R = Math.hypot(px, py);
    const rs = SETTLED_GAS_CONTRACT * R;
    const w = SETTLED_GAS_WARP * smooth01(1.0 * EMITTER_SCALE, 3.0 * EMITTER_SCALE, rs);
    // The progenitor normal in the canonical sense (canonical z -> sY n).
    let g: Vec3 = [L[0] + w * (sY * n[0] - L[0]), L[1] + w * (sY * n[1] - L[1]), L[2] + w * (sY * n[2] - L[2])];
    const gl = Math.hypot(g[0], g[1], g[2]) || 1;
    g = [g[0] / gl, g[1] / gl, g[2] / gl];
    const d = E1[0] * g[0] + E1[1] * g[1] + E1[2] * g[2];
    let f1: Vec3 = [E1[0] - d * g[0], E1[1] - d * g[1], E1[2] - d * g[2]];
    const fl = Math.hypot(f1[0], f1[1], f1[2]) || 1;
    f1 = [f1[0] / fl, f1[1] / fl, f1[2] / fl];
    const f2: Vec3 = [g[1] * f1[2] - g[2] * f1[1], g[2] * f1[0] - g[0] * f1[2], g[0] * f1[1] - g[1] * f1[0]];
    const kc = s * SETTLED_GAS_CONTRACT;
    const kz = s * SETTLED_GAS_THIN;
    for (let k = 0; k < 3; k++) {
      out[k] = c[k]! + kc * (px * f1[k]! + sY * py * f2[k]!) + kz * sY * pz * g[k]!;
      Jr[k * 3] = kc * f1[k]!;
      Jr[k * 3 + 1] = kc * sY * f2[k]!;
      Jr[k * 3 + 2] = kz * sY * g[k]!;
    }
  }

  /**
   * Displacement of ring `ir` at label azimuth `lambda` into this.D, its derivative with respect to
   * lambda into this.dD; returns the stretch there.
   */
  private ringAt(ir: number, lambda: number): number {
    const f = this.m.flow;
    const nPhi = f.nPhi;
    let fj = (lambda * nPhi) / (2.0 * Math.PI);
    fj -= Math.floor(fj / nPhi) * nPhi;
    const j0 = Math.min(Math.floor(fj), nPhi - 1);
    const t = fj - j0;
    const t2 = t * t;
    const t3 = t2 * t;
    const w0 = 0.5 * (-t3 + 2 * t2 - t);
    const w1 = 0.5 * (3 * t3 - 5 * t2 + 2);
    const w2 = 0.5 * (-3 * t3 + 4 * t2 + t);
    const w3 = 0.5 * (t3 - t2);
    const k = nPhi / (2.0 * Math.PI);
    const g0 = 0.5 * (-3 * t2 + 4 * t - 1) * k;
    const g1 = 0.5 * (9 * t2 - 10 * t) * k;
    const g2 = 0.5 * (-9 * t2 + 8 * t + 1) * k;
    const g3 = 0.5 * (3 * t2 - 2 * t) * k;
    const base = ir * nPhi;
    const n0 = base + ((j0 + nPhi - 1) % nPhi);
    const n1 = base + j0;
    const n2 = base + ((j0 + 1) % nPhi);
    const n3 = base + ((j0 + 2) % nPhi);
    const d = f.disp;
    for (let a = 0; a < 3; a++) {
      const v0 = d[n0 * 3 + a]!, v1 = d[n1 * 3 + a]!, v2 = d[n2 * 3 + a]!, v3 = d[n3 * 3 + a]!;
      this.D[a] = w0 * v0 + w1 * v1 + w2 * v2 + w3 * v3;
      this.dD[a] = g0 * v0 + g1 * v1 + g2 * v2 + g3 * v3;
    }
    const rx = f.relax;
    this.relaxScratch = rx ? w0 * rx[n0]! + w1 * rx[n1]! + w2 * rx[n2]! + w3 * rx[n3]! : 0;
    const st = f.stretch;
    return w0 * st[n0]! + w1 * st[n1]! + w2 * st[n2]! + w3 * st[n3]!;
  }

  /**
   * Deformed mid-plane point (sim units) of disc-plane coordinates (a, b) into this.P, with its
   * derivatives along a and b into this.dPa and this.dPb.
   */
  private midPlane(a: number, b: number): void {
    const f = this.m.flow;
    const { e1, e2, coreSim: c } = this.m;
    const nR = f.nR;
    const R = Math.hypot(a, b);
    const theta = Math.atan2(b, a);
    const invR = R > 1e-9 ? 1 / R : 0;
    const dRa = a * invR, dRb = b * invR;
    const dTa = -b * invR * invR, dTb = a * invR * invR;
    const idx = this.idxR;
    const w = this.wR;
    const dw = this.dwR;
    let fade = 1;
    let dFade = 0;
    let nRing = 4;
    if (R <= f.refR[0]!) {
      // Inside the innermost ring the displacement fades to the core's own (zero by definition).
      const r0 = Math.max(f.refR[0]!, 1e-6);
      fade = R / r0;
      dFade = 1 / r0;
      idx[0] = 0; w[0] = 1; dw[0] = 0;
      nRing = 1;
    } else if (R >= f.refR[nR - 1]!) {
      idx[0] = nR - 1; w[0] = 1; dw[0] = 0;
      nRing = 1;
    } else {
      let lo = 0;
      let hi = nR - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (f.refR[mid]! <= R) lo = mid;
        else hi = mid;
      }
      const t = (R - f.refR[lo]!) / Math.max(f.refR[lo + 1]! - f.refR[lo]!, 1e-9);
      hermiteWeights(lo, t, f.refR, nR, idx, w, dw);
    }
    // Each ring is sampled at its own label: the canonical azimuth advanced by that ring's material
    // phase psi_j, less its unperturbed rotation. The unperturbed point turns with it, so a torn
    // ring reproduces its tracers exactly and every splat keeps one label on every ring as time
    // advances (an interpolated psi would drift the label at the differential rotation rate).
    const psiArr = f.psi;
    let stretch = 0;
    let relax = 0;
    const P = this.P, dPa = this.dPa, dPb = this.dPb;
    for (let k = 0; k < 3; k++) {
      P[k] = c[k]!;
      dPa[k] = 0;
      dPb[k] = 0;
    }
    for (let j = 0; j < nRing; j++) {
      const ir = idx[j]!;
      const wj = w[j]!;
      const dwj = dw[j]!;
      const cp = psiArr ? this.cosPsi[ir]! : 1;
      const sp = psiArr ? this.sinPsi[ir]! : 0;
      const ar = cp * a - sp * b;
      const br = sp * a + cp * b;
      stretch += wj * this.ringAt(ir, theta + (psiArr ? psiArr[ir]! : 0) - f.refPhase[ir]!);
      relax += wj * this.relaxScratch;
      const D = this.D, dD = this.dD;
      const fw = fade * wj;
      const dfw = fade * dwj + dFade * wj;
      for (let k = 0; k < 3; k++) {
        const u = ar * e1[k]! + br * e2[k]!;
        P[k] = P[k]! + wj * u + fw * D[k]!;
        dPa[k] = dPa[k]! + dwj * dRa * u + wj * (cp * e1[k]! + sp * e2[k]!) + dfw * dRa * D[k]! + fw * dD[k]! * dTa;
        dPb[k] = dPb[k]! + dwj * dRb * u + wj * (-sp * e1[k]! + cp * e2[k]!) + dfw * dRb * D[k]! + fw * dD[k]! * dTb;
      }
    }
    this.stretchScratch = nRing === 1 && fade < 1 ? 1 + fade * (stretch - 1) : stretch;
    this.relaxAcc = Math.min(Math.max(relax, 0), 1);
  }

  private readonly xr: Vec3 = [0, 0, 0];
  private readonly Jr = new Float64Array(9);

  map(px: number, py: number, pz: number, hot: boolean, out: MapSample, positionOnly = false,
    role: RelaxRole = 'gas', seed = 0): void {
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
      out.tidal = 0;
      out.relax = 0;
      return;
    }
    const ab = this.ab;
    this.midPlane(ab[0]! * px + ab[1]! * py, ab[2]! * px + ab[3]! * py);
    const P = this.P, dPa = this.dPa, dPb = this.dPb;
    const stretch = this.stretchScratch;
    const jx: Vec3 = [
      dPa[0] * ab[0]! + dPb[0] * ab[2]!,
      dPa[1] * ab[0]! + dPb[1] * ab[2]!,
      dPa[2] * ab[0]! + dPb[2] * ab[2]!,
    ];
    const jy: Vec3 = [
      dPa[0] * ab[1]! + dPb[0] * ab[3]!,
      dPa[1] * ab[1]! + dPb[1] * ab[3]!,
      dPa[2] * ab[1]! + dPb[2] * ab[3]!,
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
    // Freeze the normal across each splat: the first two columns omit s * pz times dn/dpx and
    // dn/dpy, which vanish in the mid-plane.
    const zs = s * pz;
    const rho = this.relaxAcc;
    const xr = this.xr, Jr = this.Jr;
    if (rho > 0) this.relaxed(px, py, pz, role, seed, xr, Jr);
    const mx = P[0] + nx * zs, my = P[1] + ny * zs, mz = P[2] + nz * zs;
    out.x[0] = (mx + rho * (xr[0] - mx) - fc[0]) * sc;
    out.x[1] = (my + rho * (xr[1] - my) - fc[1]) * sc;
    out.x[2] = (mz + rho * (xr[2] - mz) - fc[2]) * sc;
    if (positionOnly) return;
    const J = out.J;
    J[0] = sc * jx[0]; J[1] = sc * jy[0]; J[2] = sc * s * nx;
    J[3] = sc * jx[1]; J[4] = sc * jy[1]; J[5] = sc * s * ny;
    J[6] = sc * jx[2]; J[7] = sc * jy[2]; J[8] = sc * s * nz;
    if (rho > 0) for (let k = 0; k < 9; k++) J[k] = J[k]! + rho * (sc * Jr[k]! - J[k]!);
    out.relax = rho;
    out.stretch = stretch;
    const dr = Math.hypot(P[0] - c[0], P[1] - c[1], P[2] - c[2]);
    const tidal = smooth01(UNBOUND_STRETCH[0], UNBOUND_STRETCH[1], stretch) *
      smooth01(0.8 * this.m.jacobiR, 1.2 * this.m.jacobiR, dr);
    // Material relaxed into the remnant is no longer a tail.
    out.tidal = tidal * (1 - rho);
    out.unbound = out.tidal > 0.5;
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
 * (or are points of) the present gas. They ride the flow and lie along it (their emitted axes are
 * carried by F, so a cluster complex born on an arm that became a tail runs along the tail) but
 * keep their emitted sizes: they are not sheared by the encounter's history. Keeping the
 * progenitor's original disc orientation instead left them as flat ellipses crossing the stream.
 */
function isConvected(archetype: number): boolean {
  return (
    archetype === SplatArchetype.HII_NEBULA ||
    archetype === SplatArchetype.STAR_CLUSTER ||
    archetype === SplatArchetype.POINT_STAR
  );
}

/**
 * Rotation (row-major, columns = new axes) that carries emitted axes Rq (columns, sizes sx, sy, sz)
 * along F = J / scale: the largest axis goes to F a, the next to the part of F b orthogonal to it.
 * Axes keep their column, so the sizes stay attached. False when F collapses them.
 */
export function convectAxes(J: Mat3, Rq: Mat3, sx: number, sy: number, sz: number, out: Mat3): boolean {
  const s = [sx, sy, sz];
  const k1 = s[0]! >= s[1]! ? (s[0]! >= s[2]! ? 0 : 2) : s[1]! >= s[2]! ? 1 : 2;
  const r1 = (k1 + 1) % 3;
  const r2 = (k1 + 2) % 3;
  const k2 = s[r1]! >= s[r2]! ? r1 : r2;
  const k3 = 3 - k1 - k2;
  const push = (k: number): Vec3 => [
    J[0]! * Rq[k]! + J[1]! * Rq[3 + k]! + J[2]! * Rq[6 + k]!,
    J[3]! * Rq[k]! + J[4]! * Rq[3 + k]! + J[5]! * Rq[6 + k]!,
    J[6]! * Rq[k]! + J[7]! * Rq[3 + k]! + J[8]! * Rq[6 + k]!,
  ];
  const u = push(k1);
  const lu = Math.hypot(u[0], u[1], u[2]);
  if (!(lu > 1e-12)) return false;
  for (let a = 0; a < 3; a++) u[a] = u[a]! / lu;
  const v = push(k2);
  const d = v[0] * u[0] + v[1] * u[1] + v[2] * u[2];
  for (let a = 0; a < 3; a++) v[a] = v[a]! - d * u[a]!;
  const lv = Math.hypot(v[0], v[1], v[2]);
  if (!(lv > 1e-9 * lu)) return false;
  for (let a = 0; a < 3; a++) v[a] = v[a]! / lv;
  // The third axis completes a proper rotation whatever the column order.
  const parity = (k2 - k1 + 3) % 3 === 1 ? 1 : -1;
  const w: Vec3 = [
    parity * (u[1] * v[2] - u[2] * v[1]),
    parity * (u[2] * v[0] - u[0] * v[2]),
    parity * (u[0] * v[1] - u[1] * v[0]),
  ];
  for (let a = 0; a < 3; a++) {
    out[a * 3 + k1] = u[a]!;
    out[a * 3 + k2] = v[a]!;
    out[a * 3 + k3] = w[a]!;
  }
  return true;
}

/**
 * Dust and gas share the stars' flow: Sigma' = J Sigma J^T within the bounds below, so dust packets
 * stretch along the tidal stream into lanes that curve with it. The optical depth is diluted by the
 * growth of the projected cross-section (dust mass is conserved) and may rise at most by this factor
 * where the flow compresses, so no cloud turns into an opaque chip.
 */
export const DUST_TAU_GAIN_MAX = 1.25;
/**
 * A dust packet's emitted elongation is the isolated disc's shear. Where the tidal flow takes over
 * that history is replaced: the packet is rounded (same cross-section) before F stretches it, so
 * its long axis is the flow's and neighbouring packets line up into a lane that curves with the
 * stream. Kept emitted needles crossed at random angles (straight dark sticks). A Gaussian cannot
 * bend, so dust is also stretched less than stars: a long straight stick would cut across the
 * stream's curvature, where several short packets follow it.
 */
export const DUST_FLOW_ASPECT = 1.3;
export const DUST_SIGMA_MAX = 2.0;

/** In-plane log anisotropy of F = J / scale (canonical x and y columns): 0 for a rotation. */
export function inPlaneShear(J: Mat3, scale: number): number {
  const a = (J[0]! ** 2 + J[3]! ** 2 + J[6]! ** 2) / (scale * scale);
  const b = (J[0]! * J[1]! + J[3]! * J[4]! + J[6]! * J[7]!) / (scale * scale);
  const c = (J[1]! ** 2 + J[4]! ** 2 + J[7]! ** 2) / (scale * scale);
  const h = Math.hypot(0.5 * (a - c), b);
  const hi = 0.5 * (a + c) + h;
  const lo = Math.max(0.5 * (a + c) - h, 1e-12 * hi);
  return 0.5 * Math.log(hi / lo);
}

/**
 * Disturbed gas is also thicker: shocks and the tide raise its dispersion, and a warped, folded
 * sheet seen edge-on is a line whose direction changes from packet to packet. Packets in disturbed
 * material keep at least this ratio of thickness to in-plane size.
 */
export const DUST_FLOW_THICKNESS = 0.35;

/**
 * Disturbance of the material at a sample in [0, 1]: in-plane shear of F or displacement from its
 * initial orbit (stretch). Zero for the rigid placement of an undisturbed disc.
 */
export function flowDisturbance(J: Mat3, scale: number, stretch: number): number {
  const a = Math.min(Math.max((inPlaneShear(J, scale) - 0.1) / 0.6, 0), 1);
  const b = Math.min(Math.max((stretch - 1.15) / 0.45, 0), 1);
  const t = Math.max(a, b);
  return t * t * (3 - 2 * t);
}

function roundDustForFlow(w: number, thick: number, sx: number, sy: number, sz: number): [number, number, number] {
  if (w <= 0) return [sx, sy, sz];
  const s = [sx, sy, sz];
  const k3 = sx <= sy ? (sx <= sz ? 0 : 2) : sy <= sz ? 1 : 2;
  const k1 = s[(k3 + 1) % 3]! >= s[(k3 + 2) % 3]! ? (k3 + 1) % 3 : (k3 + 2) % 3;
  const k2 = 3 - k1 - k3;
  const g = Math.sqrt(s[k1]! * s[k2]!);
  const la = Math.log(s[k1]! / s[k2]!);
  const r = Math.exp(0.5 * ((1 - w) * la + w * Math.min(la, Math.log(DUST_FLOW_ASPECT))));
  s[k1] = g * r;
  s[k2] = g / r;
  s[k3] = Math.max(s[k3]!, thick * DUST_FLOW_THICKNESS * g);
  return [s[0]!, s[1]!, s[2]!];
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
  workspace = polarWorkspace(), sigmaMax = DEFORM_SIGMA_MAX): boolean {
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
  for (let k = 0; k < 3; k++) sc[k] = rotationOnly ? 1 : Math.min(Math.max(sig[k]!, DEFORM_SIGMA_MIN), sigmaMax);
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
    const role: RelaxRole = archetype === SplatArchetype.FRACTAL_DUST || archetype === SplatArchetype.HII_NEBULA ||
      archetype === SplatArchetype.STAR_CLUSTER ? 'gas' : 'star';
    map.map(px, py, pz, hot, smp, false, role, words[o + Word.seed_id]!);
    buf[o] = smp.x[0];
    buf[o + Word.pos + 1] = smp.x[1];
    buf[o + Word.pos + 2] = smp.x[2];
    const tidal = smp.tidal ?? (smp.unbound ? 1 : 0);
    const rigidShape = map.kind === 'rigid' || hot;

    const sx = buf[o + Word.scale]!;
    const sy = buf[o + Word.scale + 1]!;
    const sz = buf[o + Word.scale + 2]!;
    quatToMat3(buf[o + Word.quat]!, buf[o + Word.quat + 1]!, buf[o + Word.quat + 2]!, buf[o + Word.quat + 3]!, Rq);

    // An isotropic splat has no axis to carry: the rigid turn gives the same covariance and keeps
    // the shared shape of a point-star catalogue (`placeBaseCatalogue`).
    const isotropic = sx === sy && sy === sz;
    if (!rigidShape && !isotropic && isConvected(archetype)) {
      // Carry the emitted axes by F, largest first, and re-orthonormalise; sizes scale rigidly.
      if (convectAxes(smp.J, Rq, sx, sy, sz, M)) {
        const q = mat3ToQuatXyzw(M);
        const s = map.scale;
        buf[o + Word.scale] = Math.max(sx * s, 1e-4);
        buf[o + Word.scale + 1] = Math.max(sy * s, 1e-4);
        buf[o + Word.scale + 2] = Math.max(sz * s, 1e-4);
        buf[o + Word.quat] = q[0];
        buf[o + Word.quat + 1] = q[1];
        buf[o + Word.quat + 2] = q[2];
        buf[o + Word.quat + 3] = q[3];
        continue;
      }
    }

    if (rigidShape || isConvected(archetype)) {
      if (!rigidShape) map.map(px, py, pz, true, smp);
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


    const dust = archetype === SplatArchetype.FRACTAL_DUST;
    let ex = sx, ey = sy, ez = sz;
    if (dust) {
      // Gas settling into the remnant has lost its disc's shear history too, but it is thin again.
      const disturbed = flowDisturbance(smp.J, map.scale, smp.stretch);
      const relax = smp.relax ?? 0;
      [ex, ey, ez] = roundDustForFlow(Math.max(disturbed, relax), disturbed * (1 - relax), sx, sy, sz);
    }
    if (!clampDeformation(smp.J, map.scale, false, workspace, dust ? DUST_SIGMA_MAX : DEFORM_SIGMA_MAX)) {
      map.map(px, py, pz, true, smp);
    }
    // A = J R diag(s); Sigma' = A A^T.
    mul3(smp.J, Rq, M);
    for (let r = 0; r < 3; r++) {
      M[r * 3] = M[r * 3]! * ex;
      M[r * 3 + 1] = M[r * 3 + 1]! * ey;
      M[r * 3 + 2] = M[r * 3 + 2]! * ez;
    }
    mul3(M, transpose3(M, Mt), S);
    symEigen3(S, V, w);
    boundNeedle(w, ex, ey, ez);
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

    if (archetype === SplatArchetype.FRACTAL_DUST) {
      // Conserve dust mass: tau times the projected cross-section (two largest axes) is fixed.
      const before = map.scale * map.scale * columnArea(sx, sy, sz);
      const after = columnArea(buf[o + Word.scale]!, buf[o + Word.scale + 1]!, buf[o + Word.scale + 2]!);
      const ratio = before / Math.max(after, 1e-30);
      if (ratio > DUST_TAU_GAIN_MAX) {
        // Compressed beyond the bound (gas settling into the remnant disc): the packet keeps its
        // mass by covering more of the sheet, not by turning opaque. Thickness is kept.
        const grow = Math.sqrt(ratio / DUST_TAU_GAIN_MAX);
        const a = buf[o + Word.scale]!, b = buf[o + Word.scale + 1]!, c = buf[o + Word.scale + 2]!;
        const k3 = a <= b ? (a <= c ? 0 : 2) : b <= c ? 1 : 2;
        for (let k = 0; k < 3; k++) if (k !== k3) buf[o + Word.scale + k] = buf[o + Word.scale + k]! * grow;
      }
      const gain = Math.min(ratio, DUST_TAU_GAIN_MAX);
      const packed = words[o + Word.spec23]!;
      words[o + Word.spec23] = packHalf2x16AsU32(f16BitsToF32(packed & 0xffff) * gain, f16BitsToF32(packed >>> 16));
    }

    if (tidal > 0 && comp === SplatComponent.DISC) {
      if (tidal > 0.5) words[o + Word.meta] = withComponent(pop, SplatComponent.TIDAL);
      if (archetype === SplatArchetype.DIFFUSE_STELLAR && map.tailAgeYr > 0) {
        // Stars torn off with the disc stop being replenished by its arm wave: age them by the
        // time since the tail formed, graded with how far the material has left.
        const packed = words[o + Word.spec01]!;
        const logAge = f16BitsToF32(packed & 0xffff);
        const logZ = f16BitsToF32(packed >>> 16);
        words[o + Word.spec01] = packHalf2x16AsU32(Math.log10(Math.pow(10, logAge) + tidal * map.tailAgeYr), logZ);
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
    map.map(buf[o]!, buf[o+1]!, buf[o+2]!, hot, sample, true, 'star', words[o + Word.seed_id]!);
    buf[o] = sample.x[0];
    buf[o+1] = sample.x[1];
    buf[o+2] = sample.x[2];
    for (let j = 0; j < 3; j++) words[o + Word.scale + j] = words[Word.scale + j]!;
    for (let j = 0; j < 4; j++) words[o + Word.quat + j] = words[Word.quat + j]!;
  }
}
