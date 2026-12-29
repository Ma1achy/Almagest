/**
 * Per-system tables of the tree (BRICKS.md section 2.1): the system block of
 * vt_tables that the sampler reads (layout.ts VtSysRow) and the fill rows
 * that only the fill kernels read (vt-fill.wgsl). Computed once per system
 * version from the galaxy's field contracts, never from packets.
 */
import { defaultDustFieldParams, dustFieldUniform, inverseWeight, RISE_KPC } from '../physics/dust/field';
import { solarLayer } from '../physics/dust/density';
import { CALM_LOSS, GAS_PARAM_VEC4, HALPHA_PER_SFR, HALPHA_UNIT, GAS_TABLE } from '../physics/dust/gas-maps';
import { SFR_SUN } from '../physics/gas/disc-structure';
import { params as gasPriors } from '../physics/data/params';
import { columnSigma, fieldStretch } from '../physics/gas/turbulence';
import { isAccepted } from '../generator';
import { localCavity } from '../subsystems/local-ism';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { VT_MAX_COMP, VT_SYSTEM_ROWS, VtGasBlock, VtPartRows, VtSysRow, VtSysRows } from './layout';
import { GasParams } from '../physics/dust/gas-rows';
import { Table } from '../../engine/table';

/** One galaxy's rows for the fill, in f_data of vt-fill.wgsl. */
export const VtFillRows = new Table('VT_FILL', {
  /** First row of its preimage parts, how many, total 12 + log(O/H), first row of the gas parameters. */
  head: ['parts:u32', 'count:u32', 'oh', 'gas:u32'],
  /** Local cavity: centre (local), radius in the plane (the solar blend is over one to two of them; 0 = off). */
  cavity: ['x', 'y', 'z', 'radius'],
  /** Amplitudes of the solar layer by phase: bounds only, the layer itself is on the cavity prim. */
  solar: ['h2', 'cold', 'warm', 'lifted'],
  /** Halo: centre (local), its dust (u_vol cfg0.w); the nucleus' cone, cos of its half angle; its strength, bound of the halo (u_vol hii_if_tint.w), wisps per local unit, on. */
  halo: ['x', 'y', 'z', 'strength'], cone: ['x', 'y', 'z', 'cos'], misc: ['agn', 'bound', 'wisp', 'wispOn'],
  /** Height of the solar layer's plane (local). */
  plane: ['z'],
  spare: 1,
} as const);
export const VT_FILL_ROWS = VtFillRows.rows;
/** One preimage source (VtPartRows; VtFillComp in vt-fill.wgsl). */
export const VT_FILL_COMP_ROWS = VtPartRows.rows, VT_FILL_COMP_FLOATS = 4 * VT_FILL_COMP_ROWS;

export interface VtIsm { alfvenMach?: number; drivingB?: number; localIsm?: number; localBubble?: number; softHaloEdge?: boolean }

/**
 * Largest eddies over the rms height of the molecular layer: 350 pc (gamer.ts)
 * over the 95 pc of the Milky Way scene at the Sun. That the ratio holds at
 * other radii is assumed: a layer cannot hold eddies much wider than itself.
 */
const EDDY_PER_HEIGHT = 3.7;
/** Radius (scene units) at which the layer is high enough for the largest eddies, and their size at the centre over that, from the height a third of the way out. */
export function eddyDrive(g: Float32Array, topPeriod: number): [number, number] {
  const size = (i: number) => g[GasParams.float('profile') + 8 * i]! * EDDY_PER_HEIGHT / topPeriod, radius = (i: number) => g[GasParams.float('geom', 'rMin')]! * Math.exp(g[GasParams.float('geom', 'lnSpan')]! * (i + .5) / GAS_TABLE);
  let k = 0;
  while (k < GAS_TABLE - 1 && size(k) < 1) k++;
  let j = k;
  while (j > 0 && radius(j) > radius(k) / 3) j--;
  const x = radius(j) / radius(k);
  return [radius(k), k ? Math.min(.9, Math.max(0, (size(j) - x) / (1 - x))) : 1];
}

/** The noise of cloud/galaxy-real: in a galaxy of the measured laws, but for the Milky Way, whose dust is fitted from within. */
export const hasLanes = (ctx: GalaxyStructureContext) => !isAccepted(ctx.params) && !!ctx.gas && !ctx.gas.tables.profiles.ring;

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
  fp.flat = isAccepted(ctx.params);
  if (hasLanes(ctx)) {
    // As cloud/galaxy-real has it: its noise (gamer.ts GAMER_LANES), drawn out above the plane; the largest eddies live 49 Myr, 3.7 turnovers of the layer at the
    // Sun, and are half that old on average, 1.85 times the strain of one; and none is larger than its layer.
    fp.rise = RISE_KPC / kpcPerUnit; fp.lanes = true; fp.shear = 2.4;
    if (gasParams) fp.drive = eddyDrive(gasParams, fp.topPeriod);
  }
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
  CALM_LOSS * g[GasParams.float('clouds', 'halpha')]! * HALPHA_UNIT / HALPHA_PER_SFR / (SFR_SUN * 1e-3 * k * k);

/** The system block of vt_tables (VT_SYSTEM_ROWS vec4 rows). */
export function vtSystemRows(i: VtSystemTableInput): Float32Array {
  const rows = new Float32Array(4 * VT_SYSTEM_ROWS);
  const k = i.ctx.gas?.tables.kpcPerUnit ?? 1;
  // The field's eight rows, fieldScale to fieldGamer, are DustFieldParams as it stands.
  rows.set(vtDustField(i.ctx, i.ism, i.lutReady, i.gasParams), 4 * VtSysRow.fieldScale);
  const shear = i.ctx.gas?.tables.shear;
  if (shear) rows.set(shear.turn.slice(0, 16), 4 * VtSysRow.shear);
  const g = i.gasParams, F = GasParams.float('profile');
  return VtSysRows.writeSome({
    misc: { winding: i.ctx.winding, shearRadius: shear ? shear.maxR / k : 1, kpcPerUnit: k, localPerWorld: i.localPerWorld },
    geom: { rMin: g[GasParams.float('geom', 'rMin')]!, lnSpan: g[GasParams.float('geom', 'lnSpan')]!, nR: g[GasParams.float('geom', 'nR')]!, lifted: g[GasParams.float('misc', 'lifted')]! },
    dig: { height: g[GasParams.float('misc', 'digHeight')]!, calmLoss: calmLoss(g, k), rootLevel: i.rootLevel, maxLevel: i.maxLevel },
    heights: g.subarray(F, F + 8 * GAS_TABLE),
    ...i.halo && { halo: { radius: i.halo.r ?? 0, plane: i.halo.z, height: i.halo.height, extent: i.halo.zExt ?? 0 } },
  }, rows);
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
  VtFillRows.writeSome({ head: { parts: 0, count: 0, oh: i.ohTotal ?? 8.69, gas: 0 } }, rows);
  const gas = i.ctx.gas;
  const k = gas?.tables.kpcPerUnit ?? 1;
  if (gas?.solarLayer && (i.ctx.params.localBubble ?? 0) > 0) {
    // Solar blend: the live march's local plane-parallel layer within two
    // cavity radii, as amplitudes (A P(0)/h = the layer's mid-plane density).
    const cav = localCavity(k, i.ism.localIsm ?? 0, i.ism.localBubble);
    const l = vtSolarLayer(i.ctx)!;
    VtFillRows.writeSome({ cavity: { x: cav[0]!, y: cav[1]!, z: cav[2]!, radius: cav[3]! }, solar: { h2: l.amp[0]!, cold: l.amp[1]!, warm: l.amp[2]!, lifted: l.amp[3]! }, plane: { z: l.plane } }, rows);
  }
  const [x, y, z] = i.halo.centre, [ax, ay, az, cos] = i.halo.cone;
  VtFillRows.writeSome({ halo: { x, y, z, strength: i.halo.strength }, cone: { x: ax, y: ay, z: az, cos }, misc: { agn: i.halo.agn, bound: i.halo.bound, wisp: i.wisp.frequency, wispOn: i.wisp.on ? 1 : 0 } }, rows);
  void solarLayer;
  return rows;
}

/** One rigid (or identity) preimage source: canonical = R (local - centre) / s. */
export function vtFillComp(out: Float32Array, i: number, c: { rotation: number[]; scale: number; centre: [number, number, number];
  layer: number; primary: boolean }) {
  const R = c.rotation, k = 1 / c.scale, from = new Float32Array(16);
  // mat4x3f columns: column j = R[:, j] / s; translation = -R centre / s.
  for (let j = 0; j < 3; j++) for (let r = 0; r < 3; r++) from[4 * j + r] = R[3 * r + j]! * k;
  for (let r = 0; r < 3; r++) {
    let v = 0;
    for (let j = 0; j < 3; j++) v -= R[3 * r + j]! * c.centre[j]! * k;
    from[12 + r] = v;
  }
  VtPartRows.write({ from, info: { layer: c.layer, flags: c.primary ? 1 : 0, block: 0, count: 0 }, geom: { length: k, amplitude: 1 } }, out, i * VtPartRows.rows);
}

/**
 * The components into a system block (VtSysRow.comp; the sampler's
 * vt_gas_direct): the fill's VtFillComp packing with info.z = the absolute
 * vt_tables row of the component's gas block, and the count on component 0.
 */
export function vtSystemComps(sysRows: Float32Array, comps: Float32Array, gasBlockRow: (layer: number) => number) {
  const n = comps.length / VT_FILL_COMP_FLOATS;
  if (n > VT_MAX_COMP) throw Error(`vtSystemComps: ${n} components (max ${VT_MAX_COMP})`);
  const u = new Uint32Array(sysRows.buffer, sysRows.byteOffset, sysRows.length);
  const cu = new Uint32Array(comps.buffer, comps.byteOffset, comps.length);
  for (let c = 0; c < n; c++) {
    const b = 4 * (VtSysRow.comp + VtPartRows.rows * c);
    u.set(cu.subarray(c * VT_FILL_COMP_FLOATS, (c + 1) * VT_FILL_COMP_FLOATS), b);
    u[b + VtPartRows.float('info', 'block')] = gasBlockRow(cu[c * VT_FILL_COMP_FLOATS + VtPartRows.float('info', 'layer')]!);
    u[b + VtPartRows.float('info', 'count')] = c === 0 ? n : 0;
  }
}

/** One gas layer's block of vt_tables (VT_GAS_BLOCK_ROWS rows): its GasMapParams, then hydrogen per dust. */
export function vtGasBlock(gasParams: Float32Array, hydrogen: Float32Array): Float32Array {
  return VtGasBlock.write({ params: gasParams.subarray(0, 4 * GAS_PARAM_VEC4), hydrogen });
}

/**
 * f_data of vt-fill.wgsl: every system's fill rows, then its components
 * (VT_FILL_COMP_ROWS each), then the gas layers' GasMapParams. Row 0 of each
 * system gets (first comp row, comp count, -, first gas row) as u32 bits.
 * `room`: galaxies of one component each to leave places for. A galaxy's rows then stay in place, whoever else is there.
 */
export function vtFillData(systems: { rows: Float32Array; comps: Float32Array }[], gasLayers: Float32Array[], room = 0): Float32Array {
  const nComp = Math.max(room, systems.reduce((s, x) => s + x.comps.length / VT_FILL_COMP_FLOATS, 0));
  const compRow0 = VT_FILL_ROWS * Math.max(room, systems.length), gasRow0 = compRow0 + VT_FILL_COMP_ROWS * nComp;
  const out = new Float32Array(4 * (gasRow0 + GAS_PARAM_VEC4 * Math.max(1, room, gasLayers.length)));
  const u = new Uint32Array(out.buffer);
  let row = compRow0;
  systems.forEach((x, k) => {
    out.set(x.rows, 4 * VT_FILL_ROWS * k);
    const head = 4 * VT_FILL_ROWS * k;
    u[head + VtFillRows.float('head', 'parts')] = row; u[head + VtFillRows.float('head', 'count')] = x.comps.length / VT_FILL_COMP_FLOATS; u[head + VtFillRows.float('head', 'gas')] = gasRow0;
    out.set(x.comps, 4 * row);
    row += x.comps.length / 4;
  });
  gasLayers.forEach((g, l) => out.set(g.subarray(0, 4 * GAS_PARAM_VEC4), 4 * (gasRow0 + GAS_PARAM_VEC4 * l)));
  return out;
}
