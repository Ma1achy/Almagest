import { VolumeKind } from '../types';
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
 * makers/galaxy/sim/merger-sim.ts (test-particle phase sheets and collisional gas rings moving in the two
 * progenitors' analytic potentials). A future self-consistent N-body + gas simulation replaces
 * that source without touching the emitters or the renderer: it must produce this same
 * DeformationMap (x, J, stretch, unbound per canonical point), plus the shock, compression and
 * star-formation fields that today come from the merger sim's shock proxy and gas-depletion
 * starburst gain. Emitters stay canonical and isolated; only the map and those fields change.
 */

import { Word, metaComponent, metaArchetype, withComponent } from '../../../generated/abi';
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
  /**
   * When `relax` > 0: the Jacobians of the flow and of the relaxed placement separately (J blends
   * them). Shapes are blended as covariances, never through a blend of two unrelated Jacobians.
   */
  Jflow?: Mat3;
  Jrelax?: Mat3;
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
  /**
   * World position of a cold canonical point under the flow alone (no relaxation). Lets a splat
   * measure how far the flow bends across its own footprint. Absent for linear maps.
   */
  flowPoint?(px: number, py: number, pz: number, out: Vec3): void;
  /**
   * Canonical size of the flow lattice cell at (px, py): structure finer than this is not resolved
   * by the map, so a splat's straightness is judged over at least this distance.
   */
  cellSize?(px: number, py: number): number;
  /** Old stars are not moved: only gas, and what is born in it. */
  readonly starsStay?: boolean;
  /** Its density runs smoothly in time, so births may follow it (engine/volume/carried.ts moveBirths). The strands of a torn disc pass through each other, and groups would flicker. */
  readonly smooth?: boolean;
  /** Gas column (solar masses a square parsec) at which half of it is molecular and bears stars, where something presses on it; 12 in a disc left alone. */
  readonly molecularAt?: number;
  /** Dust left after the starburst consumed its share of the gas (1 = all; see `gasFraction`). */
  readonly dustRemaining?: number;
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
  /** Coalesced remnant (see `EvaluatedMergerState`): clock, plunge axis and rotation curve. */
  remnant?: { timeSinceCoalescence: number; plungeAxis: Vec3; r: Float64Array; vc: Float64Array };
  /** See `DeformationMap.dustRemaining`. */
  dustRemaining?: number;
}

/** Flattening of the relaxed stellar remnant (axis ratio of an E3-E4 spheroid). */
const REMNANT_FLATTENING = 0.65;
/** Thickening of a relaxed stellar splat across the former disc plane (its volume grows by this). */
export const REMNANT_THICKEN = 2.5;
/**
 * Hernquist scale of the relaxed spheroid in emitter disc scale lengths: the remnant keeps the
 * progenitor's half-mass radius (1.68 h = 2.414 a). Its projected profile is close to r^1/4.
 */
const REMNANT_HERNQUIST_A = 0.7;
/**
 * Outer disc stars (beyond ~2 scale lengths) released on nearly radial orbits along the final
 * plunge: up to this fraction of them phase-wrap into shells instead of joining the smooth body.
 */
const SHELL_FRACTION = 0.55;
/** Half-opening angle (rad) of the cones the shell orbits fill about the plunge axis. */
const SHELL_OPENING = 0.75;
/** Tangential over volume-equivalent size of a shell star's splat (radially thin by its square). */
const SHELL_TANGENTIAL = 1.6;
/**
 * Spread of release phase (orbits) among shell stars. The phase is otherwise set by the apocentre
 * alone, so the caustics stay sharp; the spread only softens them by the release time.
 */
const SHELL_PHASE_SPREAD = 0.03;
/** Settled gas contracts (it dissipates energy and keeps its angular momentum) into a thin disc. */
const SETTLED_GAS_CONTRACT = 0.6;
const SETTLED_GAS_THIN = 0.5;
/** Fraction of the outer settled gas plane still tilted to the progenitor disc: a warped lane. */
const SETTLED_GAS_WARP = 0.55;

/** Uniforms in [0, 1) from a splat's persistent seed (integer avalanche hash), one per out slot. */
function seedUniforms(seed: number, out: number[]): void {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let k = 0; k < out.length; k++) {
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
  private readonly uni = [0, 0, 0, 0, 0];
  /** Unit vectors across the plunge axis (sim frame). */
  private readonly plunge?: { A: Vec3; B1: Vec3; B2: Vec3 };
  readonly dustRemaining: number;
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
    this.dustRemaining = Math.min(Math.max(m.dustRemaining ?? 1, 0), 1);
    if (m.remnant) {
      const A = m.remnant.plungeAxis;
      const t: Vec3 = Math.abs(A[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const dd = t[0] * A[0] + t[1] * A[1] + t[2] * A[2];
      let B1: Vec3 = [t[0] - dd * A[0], t[1] - dd * A[1], t[2] - dd * A[2]];
      const lb = Math.hypot(B1[0], B1[1], B1[2]);
      B1 = [B1[0] / lb, B1[1] / lb, B1[2] / lb];
      const B2: Vec3 = [A[1] * B1[2] - A[2] * B1[1], A[2] * B1[0] - A[0] * B1[2], A[0] * B1[1] - A[1] * B1[0]];
      this.plunge = { A: [...A], B1, B2 };
    }
  }

  /** Remnant circular speed at r (sim units), log-linear in the tabulated curve. */
  private remnantVc(r: number): number {
    const { r: rr, vc } = this.m.remnant!;
    const n = rr.length;
    if (r <= rr[0]!) return vc[0]!;
    if (r >= rr[n - 1]!) return vc[n - 1]! * Math.sqrt(rr[n - 1]! / r);
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (rr[mid]! <= r) lo = mid;
      else hi = mid;
    }
    const t = Math.log(r / rr[lo]!) / Math.log(rr[hi]! / rr[lo]!);
    return vc[lo]! + t * (vc[hi]! - vc[lo]!);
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
      const x = Math.hypot(px, py) / EMITTER_SCALE;
      const pl = this.plunge;
      const rem = this.m.remnant;
      const aH = REMNANT_HERNQUIST_A * EMITTER_SCALE * s;
      // Splat size follows the change of spacing between its place in the disc (surface density
      // e^-x, spacing e^(x/2)) and in the spheroid (Hernquist density, spacing r^1/3 (r + a)),
      // both normalised at the half-light radius, so the remnant's sparse outskirts stay smooth
      // instead of breaking into isolated balls.
      const spacing = (r: number) => Math.cbrt(Math.max(r, 1e-3 * aH)) * (r + aH);
      const sizeAt = (r: number) => Math.min(Math.max(
        (spacing(r) / spacing(2.414 * aH)) * Math.exp(-0.5 * (x - 1.68)), 0.6), 3.0) * Math.cbrt(REMNANT_THICKEN);
      // Columns of the relaxed shape (unit-volume canonical splat -> world), into Jr.
      const shape = (f1: Vec3, f2: Vec3, f3: Vec3, k1: number, k2: number, k3: number) => {
        for (let k = 0; k < 3; k++) {
          Jr[k * 3] = s * k1 * f1[k]!;
          Jr[k * 3 + 1] = s * k2 * f2[k]!;
          Jr[k * 3 + 2] = s * k3 * f3[k]!;
        }
      };
      if (pl && rem && u[3]! < SHELL_FRACTION * smooth01(1.5, 3.0, x)) {
        // A radial orbit through the centre, in a cone about the plunge axis. Its period grows with
        // its apocentre, so after coalescence the population phase-wraps: stars pile up at their
        // turning points in interleaved shells on alternate sides that move outward with time
        // (Quinn 1984). Each star moves continuously; nothing is re-drawn as time advances.
        const ra = s * Math.hypot(px, py) * (1.1 + 0.6 * u[4]!);
        const period = (2 * Math.PI * ra) / Math.max(this.remnantVc(ra), 1e-6);
        const phase = Math.max(rem.timeSinceCoalescence, 0) / period + SHELL_PHASE_SPREAD * u[2]!;
        const xs = ra * Math.sin(2 * Math.PI * phase);
        const th = SHELL_OPENING * Math.sqrt(u[0]!);
        const ps = 2 * Math.PI * u[1]!;
        const ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ps), sp = Math.sin(ps);
        const dir: Vec3 = [0, 0, 0], t1: Vec3 = [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          dir[k] = ct * pl.A[k]! + st * (cp * pl.B1[k]! + sp * pl.B2[k]!);
          t1[k] = -st * pl.A[k]! + ct * (cp * pl.B1[k]! + sp * pl.B2[k]!);
          out[k] = c[k]! + xs * dir[k]!;
        }
        const t2: Vec3 = [dir[1] * t1[2] - dir[2] * t1[1], dir[2] * t1[0] - dir[0] * t1[2], dir[0] * t1[1] - dir[1] * t1[0]];
        // A shell is a caustic in radius: stars of neighbouring energies bunch radially at their
        // turning points while the cone spreads them across it. The splat is a radially thin cap.
        const k = sizeAt(ra);
        shape(t1, t2, dir, k * SHELL_TANGENTIAL, k * SHELL_TANGENTIAL, k / (SHELL_TANGENTIAL * SHELL_TANGENTIAL));
      } else {
        // The smooth body: the disc's enclosed light fraction at the splat's radius mapped to a
        // fraction of a flattened Hernquist spheroid (violent relaxation keeps the ordering in
        // binding energy, not the orbits), at a direction drawn from its seed.
        const q = 0.93 * Math.sqrt(1 - (1 + x) * Math.exp(-x));
        const r = (aH * q) / (1 - q);
        const cz = 2 * u[0]! - 1;
        const sz = Math.sqrt(Math.max(0, 1 - cz * cz));
        const ph = 2 * Math.PI * u[1]!;
        const a = r * sz * Math.cos(ph);
        const b = r * sz * Math.sin(ph);
        const h = r * REMNANT_FLATTENING * cz;
        for (let k = 0; k < 3; k++) out[k] = c[k]! + a * E1[k]! + b * E2[k]! + h * L[k]!;
        // A phase-mixed spheroid has no local shear: relaxed body splats are round.
        const k = sizeAt(r);
        shape(E1, [sY * E2[0], sY * E2[1], sY * E2[2]], [sY * L[0], sY * L[1], sY * L[2]], k, k, k);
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
  private readonly jx: Vec3 = [0, 0, 0];
  private readonly jy: Vec3 = [0, 0, 0];
  private readonly nrm: Vec3 = [0, 0, 0];

  /**
   * The deformed sheet at canonical (px, py): mid-plane point into this.P, the images of the
   * canonical x and y axes into this.jx and this.jy, and the sheet's unit normal into this.nrm
   * (oriented like the rigid image of canonical z, so a non-folded sheet keeps its handedness).
   */
  private sheet(px: number, py: number): void {
    const ab = this.ab;
    this.midPlane(ab[0]! * px + ab[1]! * py, ab[2]! * px + ab[3]! * py);
    const dPa = this.dPa, dPb = this.dPb, jx = this.jx, jy = this.jy, R = this.m.rot;
    for (let k = 0; k < 3; k++) {
      jx[k] = dPa[k]! * ab[0]! + dPb[k]! * ab[2]!;
      jy[k] = dPa[k]! * ab[1]! + dPb[k]! * ab[3]!;
    }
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
    this.nrm[0] = nx;
    this.nrm[1] = ny;
    this.nrm[2] = nz;
  }

  cellSize(px: number, py: number): number {
    const f = this.m.flow;
    const s = this.m.simPerCanonical;
    const R = Math.hypot(px, py);
    const Rs = R * s;
    let k = 0;
    while (k < f.nR - 2 && f.refR[k + 1]! < Rs) k++;
    return Math.max((2 * Math.PI * R) / f.nPhi, (f.refR[k + 1]! - f.refR[k]!) / s);
  }

  flowPoint(px: number, py: number, pz: number, out: Vec3): void {
    const { simPerCanonical: s, frameCentre: fc, frameScale: sc } = this.m;
    this.sheet(px, py);
    const zs = s * pz;
    for (let k = 0; k < 3; k++) out[k] = (this.P[k]! + this.nrm[k]! * zs - fc[k]!) * sc;
  }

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
    this.sheet(px, py);
    const P = this.P, jx = this.jx, jy = this.jy;
    const [nx, ny, nz] = this.nrm;
    const stretch = this.stretchScratch;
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
    if (rho > 0) {
      const Jf = (out.Jflow ??= new Float64Array(9));
      const Jq = (out.Jrelax ??= new Float64Array(9));
      for (let k = 0; k < 9; k++) {
        Jf[k] = J[k]!;
        Jq[k] = sc * Jr[k]!;
        J[k] = J[k]! + rho * (Jq[k]! - J[k]!);
      }
    }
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

/**
 * Equal eigenvalues leave the basis of their eigenspace undetermined, and the Jacobi rotation
 * then picks it from rounding noise (theta is a ratio of near-zero terms), so the same shape gets
 * a different quaternion on another machine. Fix the basis from the distinct axis alone: the
 * covariance V diag(w) V^T is unchanged. Pairs closer than 1e-9 of the largest value count as
 * equal; the shape error that admits is far below f32.
 */
export function canonicalDegenerateBasis(V: Mat3, w: Float64Array): void {
  const tol = 1e-9 * Math.max(Math.abs(w[0]!), Math.abs(w[1]!), Math.abs(w[2]!), 1e-300);
  const eq = (a: number, b: number) => Math.abs(w[a]! - w[b]!) <= tol;
  if (eq(0, 1) && eq(1, 2)) {
    V.fill(0);
    V[0] = 1;
    V[4] = 1;
    V[8] = 1;
    return;
  }
  const u = eq(1, 2) ? 0 : eq(0, 2) ? 1 : eq(0, 1) ? 2 : -1;
  if (u < 0) return;
  const j = u === 0 ? 1 : 0;
  const k = u === 2 ? 1 : 2;
  const ux = V[u]!, uy = V[3 + u]!, uz = V[6 + u]!;
  // Project the world axis least aligned with u, chosen with a fixed tie order.
  const ax = Math.abs(ux), ay = Math.abs(uy), az = Math.abs(uz);
  const e = ax <= ay && ax <= az ? 0 : ay <= az ? 1 : 2;
  const d = e === 0 ? ux : e === 1 ? uy : uz;
  let vx = (e === 0 ? 1 : 0) - d * ux;
  let vy = (e === 1 ? 1 : 0) - d * uy;
  let vz = (e === 2 ? 1 : 0) - d * uz;
  const n = Math.hypot(vx, vy, vz);
  vx /= n;
  vy /= n;
  vz /= n;
  V[j] = vx;
  V[3 + j] = vy;
  V[6 + j] = vz;
  V[k] = uy * vz - uz * vy;
  V[3 + k] = uz * vx - ux * vz;
  V[6 + k] = ux * vy - uy * vx;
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
    archetype === VolumeKind.CLUSTER ||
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
 * A Gaussian cannot bend, so a splat may only be stretched along the flow as far as the flow is
 * straight across it. The flow is probed one canonical sigma either side of the splat along its
 * principal stretch; the curve's departure from its chord there grows with the square of the
 * length, and the stretch is cut so that departure stays within this fraction of the splat's own
 * width across the bend. Straight streams keep their full stretch (a tail is a smooth ribbon of
 * overlapping splats), curved lanes are drawn by short packets that each lie along the curve. A
 * fixed cap instead drew every sheared splat as the same 3:1 straight stick, which neither fits a
 * curved lane nor covers a long straight tail.
 */
export const FLOW_SAGITTA = 0.125;
/**
 * Safety bound on the flow stretch once it is straight enough (footprint, not physics). The needle
 * bound stays DEFORM_ANISOTROPY_MAX: a longer straight splat is thickened, never thinned further.
 */
export const FLOW_SIGMA_MAX = 6.0;
/**
 * Shortest cut of a splat's emitted length where the flow bends across it, as a fraction of its
 * other stretched axes. A dust packet that loses more area than DUST_TAU_GAIN_MAX allows grows
 * back in its plane, so cutting further only widens its opaque core (a chip).
 */
export const FLOW_CUT_MIN = 0.8;
export const FLOW_ANISOTROPY_MAX = DEFORM_ANISOTROPY_MAX;
/**
 * A dust packet's emitted elongation is the isolated disc's shear history. Where the tidal flow
 * takes over (`flowDisturbance`), its long axis is turned onto the flow's principal stretch with
 * its emitted sizes and thickness kept: covariances are blended, so the turn is continuous. Kept
 * emitted needles crossed at random angles (straight dark sticks); rounding them instead (the
 * previous fix) widened thin opaque filaments into opaque blobs ("chips").
 */
export const DUST_ALIGN = 1.0;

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
  if (!svdOfDeformation(J, scale, workspace, rotationOnly)) return false;
  const { sig, sc } = workspace;
  for (let k = 0; k < 3; k++) sc[k] = rotationOnly ? 1 : Math.min(Math.max(sig[k]!, DEFORM_SIGMA_MIN), sigmaMax);
  const floor = Math.max(...sc) / DEFORM_ANISOTROPY_MAX;
  for (let k = 0; k < 3; k++) sc[k] = Math.max(sc[k]!, floor);
  rebuildDeformation(J, scale, workspace);
  return true;
}

/** J = scale * U diag(workspace.sc) V^T. */
function rebuildDeformation(J: Mat3, scale: number, workspace: ReturnType<typeof polarWorkspace>): void {
  const { U, V, sc } = workspace;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = 0; k < 3; k++) acc += U[r * 3 + k]! * sc[k]! * V[c * 3 + k]!;
      J[r * 3 + c] = scale * acc;
    }
  }
}

/**
 * F = J / scale = U diag(sig) V^T into the workspace (columns of U and V; rank-deficient columns
 * of U completed from the other two). False when F collapses to a line or a point.
 */
function svdOfDeformation(J: Mat3, scale: number, workspace: ReturnType<typeof polarWorkspace>,
  rotationOnly = false): boolean {
  const { F, Ft, FtF, V, w, U, sig, ok } = workspace;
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
  return true;
}

/**
 * Needle bound on the deformed shape: the major-to-middle axis ratio may not exceed the emitted
 * splat's own ratio or DEFORM_ANISOTROPY_MAX, whichever is larger. The clamp above bounds F, but an
 * already elongated splat (a dust filament) stretched along its length by F would still become a
 * hair; here the middle axis is thickened instead, keeping the major axis, orientation and flux.
 * Eigenvalues `w` are variances, modified in place.
 */
export function boundNeedle(w: Float64Array, sx: number, sy: number, sz: number,
  anisotropyMax = DEFORM_ANISOTROPY_MAX): void {
  const lo = Math.min(sx, sy, sz);
  const hi = Math.max(sx, sy, sz);
  const mid = sx + sy + sz - lo - hi;
  const limit = Math.max(hi / Math.max(mid, 1e-12), anisotropyMax);
  let kMax = 0;
  for (let k = 1; k < 3; k++) if (w[k]! > w[kMax]!) kMax = k;
  const a = (kMax + 1) % 3;
  const b = (kMax + 2) % 3;
  const kMid = w[a]! >= w[b]! ? a : b;
  const floor = w[kMax]! / (limit * limit);
  if (w[kMid]! < floor) w[kMid] = floor;
}

/** out = R diag(sx^2, sy^2, sz^2) R^T. */
function covarianceOf(R: Mat3, sx: number, sy: number, sz: number, out: Mat3): Mat3 {
  const v0 = sx * sx, v1 = sy * sy, v2 = sz * sz;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = R[r * 3]! * v0 * R[c * 3]! + R[r * 3 + 1]! * v1 * R[c * 3 + 1]! + R[r * 3 + 2]! * v2 * R[c * 3 + 2]!;
    }
  }
  return out;
}

const sandwichTmp = new Float64Array(9);
/** out = J C J^T (out may not alias J or C). */
function sandwich(J: Mat3, C: Mat3, out: Mat3): Mat3 {
  mul3(J, C, sandwichTmp);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = sandwichTmp[r * 3]! * J[c * 3]! + sandwichTmp[r * 3 + 1]! * J[c * 3 + 1]! + sandwichTmp[r * 3 + 2]! * J[c * 3 + 2]!;
    }
  }
  return out;
}

/**
 * Turn a dust packet's emitted in-plane long axis onto the flow's principal stretch (the right
 * singular vector of F in the workspace), keeping its sizes and its thin axis, by blending the
 * canonical covariance C towards the aligned one with weight `weight` (see DUST_ALIGN).
 */
const alignT: Vec3 = [0, 0, 0];
const alignV: Vec3 = [0, 0, 0];
const alignU: Vec3 = [0, 0, 0];

function alignDustToFlow(C: Mat3, sx: number, sy: number, sz: number,
  workspace: ReturnType<typeof polarWorkspace>, weight: number): void {
  if (!(weight > 0)) return;
  const { V, sig } = workspace;
  const k1 = sig[0]! >= sig[1]! ? (sig[0]! >= sig[2]! ? 0 : 2) : sig[1]! >= sig[2]! ? 1 : 2;
  const k3 = sx <= sy ? (sx <= sz ? 0 : 2) : sy <= sz ? 1 : 2;
  const p = k3 === 0 ? sy : sx;
  const q = k3 === 2 ? sy : sz;
  const a = Math.max(p, q);
  const b = Math.min(p, q);
  const t = alignT, v = alignV, u = alignU;
  // The long axis goes onto the stretch, the thin one onto the sheet's normal (canonical z) made
  // orthogonal to it. Keeping the packet's own thin axis left packets emitted standing in the
  // disc (thin axis in the plane) unable to turn onto an in-plane stretch: they stayed up to
  // ~35 deg off the stream as straight sticks across curved lanes.
  v[0] = V[k1]!; v[1] = V[3 + k1]!; v[2] = V[6 + k1]!;
  t[0] = -v[2] * v[0]; t[1] = -v[2] * v[1]; t[2] = 1 - v[2] * v[2];
  const lt = Math.hypot(t[0], t[1], t[2]);
  if (lt < 1e-6) return;
  for (let k = 0; k < 3; k++) t[k] = t[k]! / lt;
  u[0] = t[1] * v[2] - t[2] * v[1]; u[1] = t[2] * v[0] - t[0] * v[2]; u[2] = t[0] * v[1] - t[1] * v[0];
  // Disturbed gas is thicker (DUST_FLOW_THICKNESS).
  const thin = Math.max(k3 === 0 ? sx : k3 === 1 ? sy : sz, DUST_FLOW_THICKNESS * Math.sqrt(a * b));
  const a2 = a * a, b2 = b * b, c2 = thin * thin;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const al = a2 * v[r]! * v[c]! + b2 * u[r]! * u[c]! + c2 * t[r]! * t[c]!;
      C[r * 3 + c] = C[r * 3 + c]! + weight * (al - C[r * 3 + c]!);
    }
  }
}

function flowProbe() {
  return {
    a: [0, 0, 0] as Vec3, b: [0, 0, 0] as Vec3, c: [0, 0, 0] as Vec3,
    t: [0, 0, 0] as Vec3, dv: [0, 0, 0] as Vec3, m: [0, 0, 0] as Vec3,
  };
}

/**
 * Singular values to draw a flow splat with (into workspace.sc), from F's (workspace.sig): bounded
 * to [DEFORM_SIGMA_MIN, FLOW_SIGMA_MAX], the principal stretch cut where the flow bends across the
 * splat (FLOW_SAGITTA), then the anisotropy bound. C is the canonical covariance.
 */
function boundFlowStretch(map: DeformationMap, px: number, py: number, pz: number, C: Mat3,
  workspace: ReturnType<typeof polarWorkspace>, probe: ReturnType<typeof flowProbe>, centre?: Vec3): void {
  const { sig, sc, U, V } = workspace;
  for (let k = 0; k < 3; k++) sc[k] = Math.min(Math.max(sig[k]!, DEFORM_SIGMA_MIN), FLOW_SIGMA_MAX);
  const k1 = sig[0]! >= sig[1]! ? (sig[0]! >= sig[2]! ? 0 : 2) : sig[1]! >= sig[2]! ? 1 : 2;
  if (map.flowPoint && sig[k1]! > 1.05) {
    const v0 = V[k1]!, v1 = V[3 + k1]!, v2 = V[6 + k1]!;
    // One canonical sigma of the splat along the principal stretch.
    const h = Math.sqrt(Math.max(
      v0 * (C[0]! * v0 + C[1]! * v1 + C[2]! * v2) +
      v1 * (C[3]! * v0 + C[4]! * v1 + C[5]! * v2) +
      v2 * (C[6]! * v0 + C[7]! * v1 + C[8]! * v2), 0));
    // Probe over at least one lattice cell: folds between nodes are not seen inside a cell.
    const hp = Math.max(h, map.cellSize?.(px, py) ?? 0);
    const { a, b, c, t, dv, m } = probe;
    map.flowPoint(px + hp * v0, py + hp * v1, pz + hp * v2, a);
    map.flowPoint(px - hp * v0, py - hp * v1, pz - hp * v2, b);
    if (centre) { c[0] = centre[0]; c[1] = centre[1]; c[2] = centre[2]; }
    else map.flowPoint(px, py, pz, c);
    // The splat is drawn straight along its tangent, the image of the principal stretch (U k1).
    // The flow's departure from that line at either probe end (the worse one) includes the
    // curve's asymmetric (cubic, S-bend) part, which the symmetric chord sagitta missed.
    t[0] = U[k1]!; t[1] = U[3 + k1]!; t[2] = U[6 + k1]!;
    let dev = 0;
    for (const e of [a, b]) {
      for (let k = 0; k < 3; k++) m[k] = e[k]! - c[k]!;
      const al = m[0] * t[0] + m[1] * t[1] + m[2] * t[2];
      for (let k = 0; k < 3; k++) m[k] = m[k]! - al * t[k]!;
      const d = Math.hypot(m[0], m[1], m[2]);
      if (d > dev) {
        dev = d;
        dv[0] = m[0]; dv[1] = m[1]; dv[2] = m[2];
      }
    }
    if (dev > 1e-12) {
      // Width of the splat across the bend: n^T (J1 C J1^T) n with J1 = scale U diag(sc) V^T.
      const n0 = dv[0] / dev, n1 = dv[1] / dev, n2 = dv[2] / dev;
      m[0] = 0; m[1] = 0; m[2] = 0;
      for (let k = 0; k < 3; k++) {
        const un = (U[k]! * n0 + U[3 + k]! * n1 + U[6 + k]! * n2) * sc[k]! * map.scale;
        for (let r = 0; r < 3; r++) m[r] = m[r]! + V[r * 3 + k]! * un;
      }
      const w2 = m[0] * (C[0]! * m[0] + C[1]! * m[1] + C[2]! * m[2]) +
        m[1] * (C[3]! * m[0] + C[4]! * m[1] + C[5]! * m[2]) +
        m[2] * (C[6]! * m[0] + C[7]! * m[1] + C[8]! * m[2]);
      // The departure grows at least as the square of the drawn length: cut it so that it stays
      // within FLOW_SAGITTA of the width at one sigma. An emitted filament is cut too, below its
      // own length if the flow bends across it (to FLOW_CUT_MIN of it), and never below its drawn
      // width (no axis swap): kept at its emitted length it was a straight stick across a curved
      // inner lane.
      const allowed = sig[k1]! * (hp / Math.max(h, 1e-12)) * Math.sqrt((FLOW_SAGITTA * Math.sqrt(Math.max(w2, 0))) / dev);
      let widest = 0;
      for (const j of [(k1 + 1) % 3, (k1 + 2) % 3]) {
        const x0 = V[j]!, x1 = V[3 + j]!, x2 = V[6 + j]!;
        const hj = Math.sqrt(Math.max(x0 * (C[0]! * x0 + C[1]! * x1 + C[2]! * x2) +
          x1 * (C[3]! * x0 + C[4]! * x1 + C[5]! * x2) + x2 * (C[6]! * x0 + C[7]! * x1 + C[8]! * x2), 0));
        widest = Math.max(widest, sc[j]! * hj);
      }
      sc[k1] = Math.min(sc[k1]!, Math.max(allowed, FLOW_CUT_MIN * Math.max(sc[(k1 + 1) % 3]!, sc[(k1 + 2) % 3]!, DEFORM_SIGMA_MIN), widest / Math.max(h, 1e-12)));
    }
  }
  const floor = Math.max(sc[0]!, sc[1]!, sc[2]!) / FLOW_ANISOTROPY_MAX;
  for (let k = 0; k < 3; k++) sc[k] = Math.max(sc[k]!, floor);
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
  /** Optional per-splat output (index i - start): how disturbed the gas flow is, for `collideDust`. */
  disturbance?: Float32Array,
): void {
  const smp = newMapSample();
  const workspace = polarWorkspace();
  const Rq = new Float64Array(9);
  const M = new Float64Array(9);
  const S = new Float64Array(9);
  const V = new Float64Array(9);
  const w = new Float64Array(3);
  const C0 = new Float64Array(9);
  const C = new Float64Array(9);
  const Jb = new Float64Array(9);
  const Sr = new Float64Array(9);
  const probe = flowProbe();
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
      archetype === VolumeKind.CLUSTER ? 'gas' : 'star';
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
    const relax = smp.relax ?? 0;
    const Jflow = relax > 0 && smp.Jflow ? smp.Jflow : smp.J;
    // Canonical covariance; dust in disturbed flow lies along the flow instead (DUST_ALIGN).
    covarianceOf(Rq, sx, sy, sz, C0);
    C.set(C0);
    // Fully relaxed material has no flow shape left (S = Sr below): its flow SVD, alignment and
    // curvature probes would be thrown away, so they are skipped. Late in an encounter this is
    // most of the remnant.
    const settled = relax >= 1 && smp.Jrelax !== undefined;
    if (settled) {
      if (dust && disturbance) disturbance[i - start] = 1;
    } else if (svdOfDeformation(Jflow, map.scale, workspace)) {
      if (dust) {
        const dis = flowDisturbance(Jflow, map.scale, smp.stretch);
        alignDustToFlow(C, sx, sy, sz, workspace, DUST_ALIGN * dis);
        // Gas settling into the remnant is as collisional as gas in a disturbed stream.
        if (disturbance) disturbance[i - start] = Math.max(dis, relax);
      }
      // The flow position is the mapped one unless the splat is relaxing.
      boundFlowStretch(map, px, py, pz, C, workspace, probe, relax > 0 ? undefined : smp.x);
      rebuildDeformation(Jb, map.scale, workspace);
    } else {
      map.map(px, py, pz, true, smp);
      Jb.set(smp.J);
    }
    if (!settled) sandwich(Jb, C, S);
    if (relax > 0 && smp.Jrelax) {
      // Phase-mixed material: blend the shapes as covariances. Relaxed stars are round with the
      // volume of their relaxed placement; settled gas keeps its emitted shape in the remnant disc.
      sandwich(smp.Jrelax, C0, Sr);
      if (role === 'star') {
        // Relaxed stars lose their disc shape: the relaxed Jacobian is the whole shape, applied
        // to the emitted splat's volume-equivalent sphere.
        const g2 = Math.cbrt(Math.max(det3(C0), 0));
        mul3(smp.Jrelax, transpose3(smp.Jrelax, Sr), M);
        for (let k = 0; k < 9; k++) Sr[k] = g2 * M[k]!;
      }
      if (settled) S.set(Sr);
      else for (let k = 0; k < 9; k++) S[k] = S[k]! + relax * (Sr[k]! - S[k]!);
    }
    symEigen3(S, V, w);
    boundNeedle(w, sx, sy, sz, FLOW_ANISOTROPY_MAX);
    canonicalDegenerateBasis(V, w);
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

    if (dust) {
      // Conserve dust mass: tau times the projected cross-section (two largest axes) is fixed,
      // less the dust the starburst consumed with its gas (astration, `dustRemaining`).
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
      const gain = Math.min(ratio, DUST_TAU_GAIN_MAX) * (map.dustRemaining ?? 1);
      const packed = words[o + Word.spec23]!;
      words[o + Word.spec23] = packHalf2x16AsU32(f16BitsToF32(packed & 0xffff) * gain, f16BitsToF32(packed >>> 16));
    }

    if (tidal > 0 && comp === SplatComponent.DISC) {
      if (tidal > 0.5) words[o + Word.meta] = withComponent(pop, SplatComponent.TIDAL);
      if (archetype === VolumeKind.STELLAR && map.tailAgeYr > 0) {
        // Stars torn off with the disc stop being replenished by its arm wave: age them by the
        // time since the tail formed, graded with how far the material has left (whole where it counts as tail).
        const packed = words[o + Word.spec01]!;
        const logAge = f16BitsToF32(packed & 0xffff);
        const logZ = f16BitsToF32(packed >>> 16);
        words[o + Word.spec01] = packHalf2x16AsU32(Math.log10(Math.pow(10, logAge) + Math.min(1, 2 * tidal) * map.tailAgeYr), logZ);
      }
    }
  }
}

/**
 * Gas is collisional. The flow map is the stars' (collisionless) one, so where it folds a disc over
 * itself, or carries one disc through the other, dust packets from distant parts of the discs end
 * up in the same place moving in different directions, and drawn as is they cross like straight
 * sticks. Real gas streams cannot interpenetrate: they shock and share one lane. Each dust packet
 * therefore takes the local mass-weighted mean shape of the dust around it (shape tensors
 * normalised to unit volume, cloud-in-cell over grid cells of DUST_COLLISION_CELL median packet
 * lengths), at its own volume. Coherent streams keep their lanes; where comparable streams cross,
 * the mean is round in the plane they share (thermalised gas) instead of picking either direction, so the result is
 * continuous as streams move through each other. Positions, light and dust mass are unchanged:
 * where the new shape covers less of the sky the packet grows in its plane, as for compression.
 */
export const DUST_COLLISION = 0.85;
/** Grid spacing of the collisional mean in median packet lengths (cloud-in-cell, so the kernel spans ~2 cells). Narrower grids (0.5-1.0) leave folds crossing and bent; 2 keeps lanes on the flow. */
export const DUST_COLLISION_CELL = 2.0;
/**
 * |cos| of the angle between a packet's long axis and the local lane's (the mean shape's): from
 * crossing the lane (fully collisional) to lying along it (untouched).
 */
export const DUST_LANE_AGREE = [0.85, 0.97] as const;

export function collideDust(parts: { splats: Float32Array; count: number; flowDisturbance?: Float32Array }[]): void {
  type P = { buf: Float32Array; words: Uint32Array; o: number; dis: number };
  const items: P[] = [];
  for (const part of parts) {
    const words = new Uint32Array(part.splats.buffer, part.splats.byteOffset, part.count * RADIATIVE_SPLAT_3D_FLOATS);
    for (let i = 0; i < part.count; i++) {
      const o = i * RADIATIVE_SPLAT_3D_FLOATS;
      if (metaArchetype(words[o + Word.meta]!) !== SplatArchetype.FRACTAL_DUST) continue;
      items.push({ buf: part.splats, words, o, dis: part.flowDisturbance?.[i] ?? 1 });
    }
  }
  const n = items.length;
  if (n < 2) return;
  const shape = new Float64Array(n * 6);
  const vol = new Float64Array(n);
  const mass = new Float64Array(n);
  const majors = new Float64Array(n);
  const R = new Float64Array(9);
  for (let k = 0; k < n; k++) {
    const { buf, words, o } = items[k]!;
    const a = buf[o + Word.scale]!, b = buf[o + Word.scale + 1]!, c = buf[o + Word.scale + 2]!;
    quatToMat3(buf[o + Word.quat]!, buf[o + Word.quat + 1]!, buf[o + Word.quat + 2]!, buf[o + Word.quat + 3]!, R);
    const g = Math.cbrt(a * b * c);
    vol[k] = g;
    // Unit-volume shape tensor (upper triangle: xx, xy, xz, yy, yz, zz).
    const va = (a / g) ** 2, vb = (b / g) ** 2, vc = (c / g) ** 2;
    let t = k * 6;
    for (let r = 0; r < 3; r++) {
      for (let q = r; q < 3; q++) {
        shape[t++] = R[r * 3]! * va * R[q * 3]! + R[r * 3 + 1]! * vb * R[q * 3 + 1]! + R[r * 3 + 2]! * vc * R[q * 3 + 2]!;
      }
    }
    mass[k] = Math.max(f16BitsToF32(words[o + Word.spec23]! & 0xffff), 0) * columnArea(a, b, c);
    majors[k] = Math.max(a, b, c);
  }
  // One collision length per scene: the median packet length (continuous as packets move). The
  // local mean is a cloud-in-cell deposit of mass-weighted shapes on a grid of that spacing,
  // gathered back trilinearly: a smooth kernel about two cells wide that changes continuously as
  // packets move, in time linear in the number of packets.
  const ell = Float64Array.from(majors).sort()[n >> 1]!;
  if (!(ell > 0)) return;
  const inv = 1 / (DUST_COLLISION_CELL * ell);
  // Cells live in an open-addressing hash (at most 8n of them); each packet keeps its 8 slots.
  let cap = 16;
  while (cap < 16 * n) cap <<= 1;
  const keys = new Int32Array(cap * 3);
  const slotOf = new Int32Array(cap).fill(-1);
  const grid = new Float64Array(8 * n * 7);
  let used = 0;
  const cells = new Int32Array(n * 8);
  const wts = new Float64Array(n * 8);
  for (let k = 0; k < n; k++) {
    const { buf, o } = items[k]!;
    let bx = 0, by = 0, bz = 0, fx = 0, fy = 0, fz = 0;
    for (let a = 0; a < 3; a++) {
      const u = buf[o + a]! * inv - 0.5;
      const f = Math.floor(u);
      if (a === 0) { bx = f; fx = u - f; } else if (a === 1) { by = f; fy = u - f; } else { bz = f; fz = u - f; }
    }
    for (let c = 0; c < 8; c++) {
      const ix = bx + (c & 1), iy = by + ((c >> 1) & 1), iz = bz + ((c >> 2) & 1);
      let h = (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & (cap - 1);
      while (slotOf[h]! >= 0 && (keys[h * 3] !== ix || keys[h * 3 + 1] !== iy || keys[h * 3 + 2] !== iz)) h = (h + 1) & (cap - 1);
      if (slotOf[h]! < 0) {
        slotOf[h] = used++;
        keys[h * 3] = ix;
        keys[h * 3 + 1] = iy;
        keys[h * 3 + 2] = iz;
      }
      cells[k * 8 + c] = slotOf[h]!;
      wts[k * 8 + c] = (c & 1 ? fx : 1 - fx) * ((c >> 1) & 1 ? fy : 1 - fy) * ((c >> 2) & 1 ? fz : 1 - fz);
    }
  }
  for (let k = 0; k < n; k++) {
    for (let c = 0; c < 8; c++) {
      const wk = mass[k]! * wts[k * 8 + c]!;
      if (!(wk > 0)) continue;
      const at = cells[k * 8 + c]! * 7;
      for (let t = 0; t < 6; t++) grid[at + t] = grid[at + t]! + wk * shape[k * 6 + t]!;
      grid[at + 6] = grid[at + 6]! + wk;
    }
  }
  const M = new Float64Array(9);
  const V = new Float64Array(9);
  const w = new Float64Array(3);
  const out = new Float64Array(n * 6);
  const acc = new Float64Array(6);
  for (let k = 0; k < n; k++) {
    if (!(items[k]!.dis > 0)) continue;
    acc.fill(0);
    let wsum = 0;
    for (let c = 0; c < 8; c++) {
      const at = cells[k * 8 + c]!;
      const wc = wts[k * 8 + c]!;
      for (let t = 0; t < 6; t++) acc[t] = acc[t]! + wc * grid[at * 7 + t]!;
      wsum += wc * grid[at * 7 + 6]!;
    }
    if (!(wsum > 0)) {
      out.set(shape.subarray(k * 6, k * 6 + 6), k * 6);
      continue;
    }
    // Mean shape at unit volume, blended with the packet's own. A single undisturbed stream has
    // nothing to collide with: the pull scales with the packet's disturbance.
    for (let t = 0; t < 6; t++) acc[t] = acc[t]! / wsum;
    const det = acc[0]! * (acc[3]! * acc[5]! - acc[4]! * acc[4]!) - acc[1]! * (acc[1]! * acc[5]! - acc[4]! * acc[2]!) +
      acc[2]! * (acc[1]! * acc[4]! - acc[3]! * acc[2]!);
    const nrm = Math.cbrt(Math.max(det, 1e-30));
    // A packet already running along the local lane is part of it: it has nothing to collide
    // with and keeps its own shape. Averaging it too (the orientation spread of a curved or
    // braided lane within the kernel makes the mean rounder than any of its packets) rounded every
    // filament where streams meet into wide, faint packets: a brown haze instead of lanes.
    M.set([acc[0]!, acc[1]!, acc[2]!, acc[1]!, acc[3]!, acc[4]!, acc[2]!, acc[4]!, acc[5]!]);
    symEigen3(M, V, w);
    const e1 = w[0]! >= w[1]! ? (w[0]! >= w[2]! ? 0 : 2) : w[1]! >= w[2]! ? 1 : 2;
    const { buf, o } = items[k]!;
    quatToMat3(buf[o + Word.quat]!, buf[o + Word.quat + 1]!, buf[o + Word.quat + 2]!, buf[o + Word.quat + 3]!, R);
    const sa = buf[o + Word.scale]!, sb = buf[o + Word.scale + 1]!, sc = buf[o + Word.scale + 2]!;
    const k1 = sa >= sb ? (sa >= sc ? 0 : 2) : sb >= sc ? 1 : 2;
    const agree = Math.abs(R[k1]! * V[e1]! + R[3 + k1]! * V[3 + e1]! + R[6 + k1]! * V[6 + e1]!);
    // Both axes are undefined where their shapes are round: the exemption fades out there, so
    // the result stays continuous as packets and lanes move.
    const s2 = [sa * sa, sb * sb, sc * sc].sort((x, y) => y - x);
    const wl = [...w].sort((x, y) => y - x);
    const order = (x: number, y: number) => smooth01(0, 0.2, (x - y) / Math.max(x + y, 1e-30));
    const keep = smooth01(DUST_LANE_AGREE[0], DUST_LANE_AGREE[1], agree) * order(s2[0]!, s2[1]!) * order(wl[0]!, wl[1]!);
    const pull = DUST_COLLISION * items[k]!.dis * (1 - keep);
    for (let t = 0; t < 6; t++) out[k * 6 + t] = shape[k * 6 + t]! + pull * (acc[t]! / nrm - shape[k * 6 + t]!);
  }
  for (let k = 0; k < n; k++) {
    const { buf, words, o, dis } = items[k]!;
    if (!(dis > 0)) continue;
    const t = out.subarray(k * 6, k * 6 + 6);
    const g2 = vol[k]! * vol[k]!;
    M.set([t[0]! * g2, t[1]! * g2, t[2]! * g2, t[1]! * g2, t[3]! * g2, t[4]! * g2, t[2]! * g2, t[4]! * g2, t[5]! * g2]);
    symEigen3(M, V, w);
    if (det3(V) < 0) {
      V[2] = -V[2]!;
      V[5] = -V[5]!;
      V[8] = -V[8]!;
    }
    const before = columnArea(buf[o + Word.scale]!, buf[o + Word.scale + 1]!, buf[o + Word.scale + 2]!);
    const sz = [0, 1, 2].map((i) => Math.max(Math.sqrt(Math.max(w[i]!, 0)), 1e-4));
    const after = columnArea(sz[0]!, sz[1]!, sz[2]!);
    if (after < before) {
      // Keep the mass at the same optical depth: cover the lost area in the packet's plane.
      const grow = Math.sqrt(before / after);
      const k3 = sz[0]! <= sz[1]! ? (sz[0]! <= sz[2]! ? 0 : 2) : sz[1]! <= sz[2]! ? 1 : 2;
      for (let i = 0; i < 3; i++) if (i !== k3) sz[i] = sz[i]! * grow;
    } else {
      const packed = words[o + Word.spec23]!;
      words[o + Word.spec23] = packHalf2x16AsU32(f16BitsToF32(packed & 0xffff) * (before / after), f16BitsToF32(packed >>> 16));
    }
    const qn = mat3ToQuatXyzw(V);
    for (let i = 0; i < 3; i++) buf[o + Word.scale + i] = sz[i]!;
    for (let i = 0; i < 4; i++) buf[o + Word.quat + i] = qn[i]!;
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
