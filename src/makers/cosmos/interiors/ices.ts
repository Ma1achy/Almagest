import * as det from '../../../core/math/det';
import type { RadialGrid } from '../../../core/physics/dynamics/hydrostatic';
import type { Mineral, ShellZone } from './records';

// source: Millot et al. 2019 Nature 569, 251, superionic water ice above about 50 GPa and 2000 K.
const SUPERIONIC_PA = 5e10, SUPERIONIC_K = 2000;
// source: Goncharov et al. 1996 Science 273, 218, ice VII turns to symmetric ice X near 62 GPa.
const ICE_X_PA = 6.2e10;
// source: Wagner et al. 2011 J. Phys. Chem. Ref. Data 40, 043103, ice VI from 0.63 GPa, ice VII from 2.2 GPa.
const ICE_VI_PA = 6.3e8, ICE_VII_PA = 2.2e9;

// source: Frank, Fei & Hu 2004 Geochim. Cosmochim. Acta 68, 2781, melting of ice VII, T = 355 K (1 + (P - 2.17 GPa) / 0.764 GPa)^(1/4.32)
export const iceSevenMeltingK = (pressurePa: number) => 355 * det.pow(1 + Math.max(0, pressurePa - 2.17e9) / 7.64e8, 1 / 4.32);

export type IceMineral = Extract<Mineral, 'ice-iii-v' | 'ice-vi' | 'ice-vii' | 'ice-x' | 'superionic-ice' | 'ionic-water'>;

export function iceAt(pressurePa: number, warmthK: number): IceMineral {
  if (pressurePa >= SUPERIONIC_PA && warmthK >= SUPERIONIC_K) return 'superionic-ice';
  if (pressurePa >= ICE_X_PA) return 'ice-x';
  if (pressurePa >= ICE_VII_PA) return warmthK < iceSevenMeltingK(pressurePa) ? 'ice-vii' : 'ionic-water';
  return pressurePa >= ICE_VI_PA ? 'ice-vi' : 'ice-iii-v';
}

export const ICE_NAMES: Readonly<Record<IceMineral, string>> = {
  'ice-iii-v': 'Ice III and V', 'ice-vi': 'Ice VI', 'ice-vii': 'Ice VII', 'ice-x': 'Ice X',
  'superionic-ice': 'Superionic ice', 'ionic-water': 'Hot dense water',
};

// source: Millot et al. 2018 Nature Phys. 14, 297 superionic water conducts about 3e3 S/m; Hand & Chyba 2007 for the others.
const conductivitySm = (mineral: IceMineral) => mineral === 'superionic-ice' ? 3e3 : mineral === 'ionic-water' ? 2e3 : 1e-2;

export function splitIces(zones: readonly ShellZone[], grid: RadialGrid, massKg: number): ShellZone[] {
  return zones.flatMap(zone => zone.matter === 'high-pressure-ice' && !zone.mineral ? iceShells(zone, grid, massKg) : [zone]);
}

function iceShells(zone: ShellZone, grid: RadialGrid, massKg: number): ShellZone[] {
  const nodes: number[] = [];
  for (let i = 0; i < grid.count; i++) {
    const r = grid.radiusM[i]!;
    if (r > zone.innerRadiusM && r < zone.outerRadiusM) nodes.push(i);
  }
  const mineralAt = (i: number) => iceAt(grid.pressurePa[i]!, grid.warmthK[i]!);
  const runs: { mineral: IceMineral; fromM: number; toM: number }[] = [];
  for (const i of nodes) {
    const mineral = mineralAt(i), last = runs[runs.length - 1];
    if (last?.mineral === mineral) continue;
    const fromM = last ? (grid.radiusM[i - 1]! + grid.radiusM[i]!) / 2 : zone.innerRadiusM;
    if (last) last.toM = fromM;
    runs.push({ mineral, fromM, toM: zone.outerRadiusM });
  }
  if (!runs.length) return [zone];
  const enclosedKg = (radiusM: number) => {
    const at = (radiusM / grid.radiusM[grid.count - 1]!) * (grid.count - 1), low = Math.min(grid.count - 2, Math.max(0, Math.floor(at)));
    return grid.enclosedMassKg[low]! + (grid.enclosedMassKg[low + 1]! - grid.enclosedMassKg[low]!) * Math.min(1, Math.max(0, at - low));
  };
  return runs.map(({ mineral, fromM, toM }) => {
    const held = Math.max(0, enclosedKg(toM) - enclosedKg(fromM));
    return {
      ...zone, name: ICE_NAMES[mineral], mineral, innerRadiusM: fromM, outerRadiusM: toM,
      phase: mineral === 'ionic-water' ? 'supercritical' : 'solid', massShare: held / massKg,
      meanDensityKgM3: held / (4 * Math.PI / 3 * (det.whole(toM, 3) - det.whole(fromM, 3))),
      electricalConductivitySm: conductivitySm(mineral),
    };
  });
}

export function labelZones(zones: readonly ShellZone[], radiusM: Float64Array, zoneIndex: Uint8Array) {
  for (let i = 0; i < radiusM.length; i++) {
    const r = radiusM[i]!, at = zones.findIndex(z => r >= z.innerRadiusM && r <= z.outerRadiusM + 1e-3);
    zoneIndex[i] = at < 0 ? zones.length - 1 : at;
  }
}
