/**
 * Per-system tables of the tree (BRICKS.md section 2.1): the system block of
 * vt_tables that the sampler reads (layout.ts VtSysRow) and the fill rows
 * that only the fill kernels read (vt-fill.wgsl). Computed once per system
 * version from the galaxy's field contracts, never from packets.
 */
import { defaultDustFieldParams, dustFieldUniform, inverseWeight } from '../physics/dust/field';
import { solarLayer } from '../physics/dust/density';
import { CALM_LOSS, GAS_PARAM_VEC4, HALPHA_PER_SFR, HALPHA_UNIT, GAS_TABLE } from '../physics/dust/gas-maps';
import { SFR_SUN } from '../physics/gas/disc-structure';
import { params as gasPriors } from '../physics/data/params';
import { columnSigma, fieldStretch } from '../physics/gas/turbulence';
import { localCavity } from '../subsystems/local-ism';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { VT_COMP_ROWS_SYS, VT_GAS_BLOCK_ROWS, VT_MAX_COMP, VT_SYSTEM_ROWS, VtSysRow } from './layout';

/** Fill rows per system (vt-fill.wgsl VT_FILL_ROWS). */
export const VT_FILL_ROWS = 8;
export const VtFillRow = { comps: 0, cavity: 1, solar: 2, halo: 3, cone: 4, misc: 5, solarPlane: 6 } as const;
/** vt-fill.wgsl VT_FILL_COMP_ROWS. */
export const VT_FILL_COMP_ROWS = 6;
/** VtFillComp: mat4x3f (16 floats) + info vec4u + geom vec4f = 24 floats. */
export const VT_FILL_COMP_FLOATS = 24;

export interface VtIsm { alfvenMach?: number; drivingB?: number; localIsm?: number; localBubble?: number; softHaloEdge?: boolean }

/**
 * Largest eddies over the rms height of the molecular layer: 350 pc (gamer.ts)
 * over the 95 pc of the Milky Way scene at the Sun. That the ratio holds at
 * other radii is assumed: a layer cannot hold eddies much wider than itself.
 */
const EDDY_PER_HEIGHT = 3.7;
/** Radius (scene units) at which the layer is high enough for the largest eddies, and their size at the centre over that, from the height a third of the way out. */
export function eddyDrive(g: Float32Array, topPeriod: number): [number, number] {
  const size = (i: number) => g[4 * (4 + 2 * i)]! * EDDY_PER_HEIGHT / topPeriod, radius = (i: number) => g[0]! * Math.exp(g[1]! * (i + .5) / GAS_TABLE);
  let k = 0;
  while (k < GAS_TABLE - 1 && size(k) < 1) k++;
  let j = k;
  while (j > 0 && radius(j) > radius(k) / 3) j--;
  const x = radius(j) / radius(k);
  return [radius(k), k ? Math.min(.9, Math.max(0, (size(j) - x) / (1 - x))) : 1];
}

/**
 * GAMER field parameters of a galaxy: the live march's rules (b scales the
 * log-column width, sub-Alfvenic fields move octaves to filaments, external
 * discs carry 1.4x contrast), as dust-field.wgsl's uniform.
 */
export function vtDustField(ctx: GalaxyStructureContext, ism: VtIsm, lutReady: boolean, gasParams?: Float32Array): Float32Array {
  const kpcPerUnit = ctx.gas?.tables.kpcPerUnit ?? 1;
  const fp = defaultDustFieldParams(kpcPerUnit, ctx.winding);
  const b = ism.drivingB ?? gasPriors.drivingB;
  const ma = ism.alfvenMach ?? gasPriors.alfvenMach;
  const external = ctx.gas && !ctx.gas.tables.profiles.ring;
  // Planck/Edenhofer high-pass gradients: structure about 9% flatter than wide.
  fp.vertical = 1 / Math.sqrt(.846);
  if (external) fp.strength *= 1.4;
  // The strain of one turnover of the layer's largest eddies, as in the one-sum noise this field was judged with. Eddies of
  // 350 pc at 7 km/s live 49 Myr, 3.7 turnovers at the Sun, which would give 2.4.
  fp.shear = 1.3;
  if (ctx.gas) {
    const g = ctx.gas.tables.profiles;
    fp.regime += inverseWeight(g.masses.stars, g.r25) ?? 0;
  }
  fp.regime *= fieldStretch(ma) / fieldStretch(gasPriors.alfvenMach);
  fp.strength *= columnSigma(10, b) / columnSigma(10, gasPriors.drivingB);
  if (gasParams && !lutReady) fp.drive = eddyDrive(gasParams, fp.topPeriod);
  if (!lutReady) fp.strength = 0;
  return dustFieldUniform(fp);
}

export interface VtSystemTableInput {
  ctx: GalaxyStructureContext;
  ism: VtIsm;
  lutReady: boolean;
  /** Primary component's GasMapParams (gas.ts layers[0].params). */
  gasParams: Float32Array;
  localPerWorld: number;
  rootLevel: number;
  maxLevel: number;
  /**
   * Circumgalactic dust: plane z (u_vol ambient_cfg.z, local), exponential scale height (local),
   * and its ellipsoid's semi-axes (local; halo_extent: max(bound, 4.8) in plane,
   * 1.15 + 1.10 smoothstep(0, .04, agn) vertical). The system frame is centred on its galaxy.
   */
  halo?: { z: number; height: number; r?: number; zExt?: number };
}

/** x the young-star weight of the gas map (unit integral over the disc, scene units): the exponent of gas-maps.ts CALM_LOSS. */
export const calmLoss = (g: Float32Array, k: number) =>
  CALM_LOSS * g[4 * (GAS_PARAM_VEC4 - 1) + 1]! * HALPHA_UNIT / HALPHA_PER_SFR / (SFR_SUN * 1e-3 * k * k);

/** The system block of vt_tables (VT_SYSTEM_ROWS vec4 rows). */
export function vtSystemRows(i: VtSystemTableInput): Float32Array {
  const rows = new Float32Array(4 * VT_SYSTEM_ROWS);
  const k = i.ctx.gas?.tables.kpcPerUnit ?? 1;
  rows.set(vtDustField(i.ctx, i.ism, i.lutReady, i.gasParams), 4 * VtSysRow.field);
  const shear = i.ctx.gas?.tables.shear;
  if (shear) rows.set(shear.turn.slice(0, 16), 4 * VtSysRow.shear);
  rows.set([i.ctx.winding, shear ? shear.maxR / k : 1, k, i.localPerWorld], 4 * VtSysRow.misc);
  const g = i.gasParams;
  // GasMapParams: geom, bubble0, bubble1, misc, rows[2 * GAS_TABLE], clouds.
  rows.set([g[0]!, g[1]!, g[2]!, g[12]!], 4 * VtSysRow.gas);
  rows.set([g[14]!, calmLoss(g, k), i.rootLevel, i.maxLevel], 4 * VtSysRow.misc2);
  rows.set(g.subarray(16, 16 + 8 * GAS_TABLE), 4 * VtSysRow.gasRows);
  if (i.halo) rows.set([i.halo.r ?? 0, i.halo.z, i.halo.height, i.halo.zExt ?? 0], 4 * VtSysRow.halo);
  return rows;
}

export interface VtFillRowInput {
  ctx: GalaxyStructureContext;
  ism: VtIsm;
  /** Total 12 + log(O/H); per system until the abundance contract lands (nothing reads it before S3). */
  ohTotal?: number;
  /** Volumetric uniform rows for the halo (u_vol cfg0.w, ambient_cfg, agn_cone, hii_if_tint.w). */
  halo: { strength: number; centre: [number, number, number]; agn: number; cone: [number, number, number, number]; bound: number };
  /** Wisp frequency per local unit (live: 0.34) and whether the wisp texture is bound. */
  wisp: { frequency: number; on: boolean };
}

/**
 * The live march's local plane-parallel layer (density.ts solarLayer): amplitudes per phase as
 * columns through the layer (A P(0)/h = its mid-plane density), its plane z and sech^2 heights.
 * The cavity prim carries it to the sampler (prims.ts cavityPrim); the fill uses it for bounds.
 */
export function vtSolarLayer(ctx: GalaxyStructureContext): { amp: number[]; plane: number; heights: number[] } | null {
  const s = ctx.gas?.solarLayer;
  if (!s || !((ctx.params.localBubble ?? 0) > 0)) return null;
  const amp = [0, 1, 2].map(c => s[c]! * 4 / (1.813799364 * s[4 + c]!));
  amp.push(s[3]! * 2 / s[7]!);
  return { amp, plane: s[8]!, heights: [0, 1, 2].map(c => 1 / s[4 + c]!) };
}

/** Fill rows of one system (VT_FILL_ROWS vec4 rows). */
export function vtFillRows(i: VtFillRowInput): Float32Array {
  const rows = new Float32Array(4 * VT_FILL_ROWS);
  rows[2] = i.ohTotal ?? 8.69;
  const gas = i.ctx.gas;
  const k = gas?.tables.kpcPerUnit ?? 1;
  if (gas?.solarLayer && (i.ctx.params.localBubble ?? 0) > 0) {
    // Solar blend: the live march's local plane-parallel layer within two
    // cavity radii, as amplitudes (A P(0)/h = the layer's mid-plane density).
    const cav = localCavity(k, i.ism.localIsm ?? 0, i.ism.localBubble);
    rows.set([cav[0]!, cav[1]!, cav[2]!, cav[3]!], 4 * VtFillRow.cavity);
    const l = vtSolarLayer(i.ctx)!;
    rows.set(l.amp, 4 * VtFillRow.solar);
    rows[4 * VtFillRow.solarPlane] = l.plane;
  }
  rows.set([...i.halo.centre, i.halo.strength], 4 * VtFillRow.halo);
  rows.set(i.halo.cone, 4 * VtFillRow.cone);
  rows.set([i.halo.agn, i.halo.bound, i.wisp.frequency, i.wisp.on ? 1 : 0], 4 * VtFillRow.misc);
  void solarLayer;
  return rows;
}

/** One rigid (or identity) preimage source: canonical = R (local - centre) / s. */
export function vtFillComp(out: Float32Array, i: number, c: { rotation: number[]; scale: number; centre: [number, number, number];
  layer: number; primary: boolean }) {
  const b = i * VT_FILL_COMP_FLOATS;
  const R = c.rotation, k = 1 / c.scale;
  // mat4x3f columns: column j = R[:, j] / s; translation = -R centre / s.
  for (let j = 0; j < 3; j++) for (let r = 0; r < 3; r++) out[b + 4 * j + r] = R[3 * r + j]! * k;
  for (let r = 0; r < 3; r++) {
    let v = 0;
    for (let j = 0; j < 3; j++) v -= R[3 * r + j]! * c.centre[j]! * k;
    out[b + 12 + r] = v;
  }
  const u = new Uint32Array(out.buffer, out.byteOffset);
  u[b + 16] = c.layer; u[b + 17] = c.primary ? 1 : 0;
  out[b + 20] = k; out[b + 21] = 1;
}

/**
 * The components into a system block (VtSysRow.comps; the sampler's
 * vt_gas_direct): the fill's VtFillComp packing with info.z = the absolute
 * vt_tables row of the component's gas block, and the count on component 0.
 */
export function vtSystemComps(sysRows: Float32Array, comps: Float32Array, gasBlockRow: (layer: number) => number) {
  const n = comps.length / VT_FILL_COMP_FLOATS;
  if (n > VT_MAX_COMP) throw Error(`vtSystemComps: ${n} components (max ${VT_MAX_COMP})`);
  const u = new Uint32Array(sysRows.buffer, sysRows.byteOffset, sysRows.length);
  const cu = new Uint32Array(comps.buffer, comps.byteOffset, comps.length);
  for (let c = 0; c < n; c++) {
    const b = 4 * (VtSysRow.comps + VT_COMP_ROWS_SYS * c);
    u.set(cu.subarray(c * VT_FILL_COMP_FLOATS, (c + 1) * VT_FILL_COMP_FLOATS), b);
    u[b + 18] = gasBlockRow(cu[c * VT_FILL_COMP_FLOATS + 16]!);
    u[b + 19] = c === 0 ? n : 0;
  }
}

/** One gas layer's block of vt_tables (VT_GAS_BLOCK_ROWS rows): its GasMapParams, then hydrogen per dust. */
export function vtGasBlock(gasParams: Float32Array, hydrogen: Float32Array): Float32Array {
  const out = new Float32Array(4 * VT_GAS_BLOCK_ROWS);
  out.set(gasParams.subarray(0, 4 * GAS_PARAM_VEC4));
  out.set(hydrogen, 4 * GAS_PARAM_VEC4);
  return out;
}

/**
 * f_data of vt-fill.wgsl: every system's fill rows, then its components
 * (VT_FILL_COMP_ROWS each), then the gas layers' GasMapParams. Row 0 of each
 * system gets (first comp row, comp count, -, first gas row) as u32 bits.
 */
export function vtFillData(systems: { rows: Float32Array; comps: Float32Array }[], gasLayers: Float32Array[]): Float32Array {
  const nComp = systems.reduce((s, x) => s + x.comps.length / VT_FILL_COMP_FLOATS, 0);
  const compRow0 = VT_FILL_ROWS * systems.length, gasRow0 = compRow0 + VT_FILL_COMP_ROWS * nComp;
  const out = new Float32Array(4 * (gasRow0 + GAS_PARAM_VEC4 * Math.max(1, gasLayers.length)));
  const u = new Uint32Array(out.buffer);
  let row = compRow0;
  systems.forEach((x, k) => {
    out.set(x.rows, 4 * VT_FILL_ROWS * k);
    u[4 * VT_FILL_ROWS * k] = row; u[4 * VT_FILL_ROWS * k + 1] = x.comps.length / VT_FILL_COMP_FLOATS; u[4 * VT_FILL_ROWS * k + 3] = gasRow0;
    out.set(x.comps, 4 * row);
    row += x.comps.length / 4;
  });
  gasLayers.forEach((g, l) => out.set(g.subarray(0, 4 * GAS_PARAM_VEC4), 4 * (gasRow0 + GAS_PARAM_VEC4 * l)));
  return out;
}
