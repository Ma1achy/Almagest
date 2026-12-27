import { defaultDustFieldParams, dustFieldUniform, inverseWeight } from '../../makers/galaxy/physics/dust/field';
import { solarLayer } from '../../makers/galaxy/physics/dust/density';
import { CALM_LOSS, GAS_PARAM_VEC4, HALPHA_PER_SFR, HALPHA_UNIT, GAS_TABLE } from '../../makers/galaxy/physics/dust/gas/maps';
import { SFR_SUN } from '../../makers/galaxy/physics/gas/flow/disc-structure';
import { params as gasPriors } from '../../makers/galaxy/physics/data/params';
import { columnSigma, fieldStretch } from '../../makers/galaxy/physics/gas/flow/turbulence';
import { isAccepted } from '../../makers/galaxy/generator';
import { localCavity } from '../../makers/galaxy/subsystems/local-ism';
import type { GalaxyStructureContext } from '../../makers/galaxy/subsystems/galaxy-field';
import { VT_MAX_COMP, VT_SYSTEM_ROWS, VtGasBlock, VtPartRows, VtSysRow, VtSysRows } from './layout';
import { GasParams } from '../../makers/galaxy/physics/dust/gas/rows';
import { Table } from '../memory/table';

export const VtFillRows = new Table('VT_FILL', {
  head: ['parts:u32', 'count:u32', 'oh', 'gas:u32'],
  /** Local cavity: centre (local), radius in the plane (the solar blend is over one to two of them; 0 = off). */
  cavity: ['x', 'y', 'z', 'radius'],
  solar: ['h2', 'cold', 'warm', 'lifted'],
  halo: ['x', 'y', 'z', 'strength'], cone: ['x', 'y', 'z', 'cos'], misc: ['agn', 'bound', 'wisp', 'wispOn'],
  plane: ['z'],
  spare: 1,
} as const);
export const VT_FILL_ROWS = VtFillRows.rows;
export const VT_FILL_COMP_ROWS = VtPartRows.rows, VT_FILL_COMP_FLOATS = 4 * VT_FILL_COMP_ROWS;

export interface VtIsm { alfvenMach?: number; drivingB?: number; localIsm?: number; localBubble?: number; softHaloEdge?: boolean }

// source: gamer.ts (350 pc eddy / 95 pc MW H2 rms height)
const EDDY_PER_HEIGHT = 3.7;
export function eddyDrive(g: Float32Array, topPeriod: number): [number, number] {
  const size = (i: number) => g[GasParams.float('profile') + 8 * i]! * EDDY_PER_HEIGHT / topPeriod, radius = (i: number) => g[GasParams.float('geom', 'rMin')]! * Math.exp(g[GasParams.float('geom', 'lnSpan')]! * (i + .5) / GAS_TABLE);
  let k = 0;
  while (k < GAS_TABLE - 1 && size(k) < 1) k++;
  let j = k;
  while (j > 0 && radius(j) > radius(k) / 3) j--;
  const x = radius(j) / radius(k);
  return [radius(k), k ? Math.min(.9, Math.max(0, (size(j) - x) / (1 - x))) : 1];
}

export function vtDustField(ctx: GalaxyStructureContext, ism: VtIsm, lutReady: boolean, gasParams?: Float32Array): Float32Array {
  const kpcPerUnit = ctx.gas?.tables.kpcPerUnit ?? 1;
  const fp = defaultDustFieldParams(kpcPerUnit, ctx.winding);
  const b = ism.drivingB ?? gasPriors.drivingB;
  const ma = ism.alfvenMach ?? gasPriors.alfvenMach;
  const external = ctx.gas && !ctx.gas.tables.profiles.ring;
  // source: Planck/Edenhofer dust gradients (~9% flatter than wide)
  fp.vertical = 1 / Math.sqrt(.846);
  if (external) fp.strength *= 1.4;
  // source: ESTIMATE, 1 eddy turnover (350 pc at 7 km/s = 49 Myr)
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
  return dustFieldUniform(fp);
}

export interface VtSystemTableInput {
  ctx: GalaxyStructureContext;
  ism: VtIsm;
  lutReady: boolean;
  gasParams: Float32Array;
  localPerWorld: number;
  rootLevel: number;
  maxLevel: number;
  halo?: { z: number; height: number; r?: number; zExt?: number };
}

export const calmLoss = (g: Float32Array, k: number) =>
  CALM_LOSS * g[GasParams.float('clouds', 'halpha')]! * HALPHA_UNIT / HALPHA_PER_SFR / (SFR_SUN * 1e-3 * k * k);

export function vtSystemRows(i: VtSystemTableInput): Float32Array {
  const rows = new Float32Array(4 * VT_SYSTEM_ROWS);
  const k = i.ctx.gas?.tables.kpcPerUnit ?? 1;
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
  ohTotal?: number;
  halo: { strength: number; centre: [number, number, number]; agn: number; cone: [number, number, number, number]; bound: number };
  wisp: { frequency: number; on: boolean };
}

export function vtSolarLayer(ctx: GalaxyStructureContext): { amp: number[]; plane: number; heights: number[] } | null {
  const s = ctx.gas?.solarLayer;
  if (!s || !((ctx.params.localBubble ?? 0) > 0)) return null;
  const amp = [0, 1, 2].map(c => s[c]! * 4 / (1.813799364 * s[4 + c]!));
  amp.push(s[3]! * 2 / s[7]!);
  return { amp, plane: s[8]!, heights: [0, 1, 2].map(c => 1 / s[4 + c]!) };
}

export function vtFillRows(i: VtFillRowInput): Float32Array {
  const rows = new Float32Array(4 * VT_FILL_ROWS);
  VtFillRows.writeSome({ head: { parts: 0, count: 0, oh: i.ohTotal ?? 8.69, gas: 0 } }, rows);
  const gas = i.ctx.gas;
  const k = gas?.tables.kpcPerUnit ?? 1;
  if (gas?.solarLayer && (i.ctx.params.localBubble ?? 0) > 0) {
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
  for (let j = 0; j < 3; j++) for (let r = 0; r < 3; r++) from[4 * j + r] = R[3 * r + j]! * k;
  for (let r = 0; r < 3; r++) {
    let v = 0;
    for (let j = 0; j < 3; j++) v -= R[3 * r + j]! * c.centre[j]! * k;
    from[12 + r] = v;
  }
  VtPartRows.write({ from, info: { layer: c.layer, flags: c.primary ? 1 : 0, block: 0, count: 0 }, geom: { length: k, amplitude: 1 } }, out, i * VtPartRows.rows);
}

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

export function vtGasBlock(gasParams: Float32Array, hydrogen: Float32Array): Float32Array {
  return VtGasBlock.write({ params: gasParams.subarray(0, 4 * GAS_PARAM_VEC4), hydrogen });
}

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
