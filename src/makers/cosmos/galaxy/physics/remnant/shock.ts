// source: tools/build/tables/shock-lines.py
import { rbLines } from './front.twin';
import table from '../data/gas/shock-lines.json';

const L = table.lines, speeds = table.speedKms, dones = table.done;
// source: [N II] 6548/6584 doublet ratio 1/2.96
const N_PAIR = 1 + 1 / 2.96;
const ROWS = speeds.map((_, i) => dones.map((_, j) => [L.Ha[i]![j]!, L.OIII5007[i]![j]!, N_PAIR * L.NII6584[i]![j]!, L.SII6725[i]![j]! + L.OI6300[i]![j]!] as const));
const f = (x: number) => x.toFixed(4);
const lines = ROWS.flat().map(row => row.map(value => Math.fround(Number(f(value)))));

export const SHOCK_WGSL = `const RB_SPEEDS: u32 = ${speeds.length}u;
const RB_DONES: u32 = ${dones.length}u;
var<private> RB_SPEED: array<f32, ${speeds.length}> = array<f32, ${speeds.length}>(${speeds.map(f).join(', ')});
var<private> RB_DONE: array<f32, ${dones.length}> = array<f32, ${dones.length}>(${dones.map(f).join(', ')});
var<private> RB_LINES: array<vec4f, ${speeds.length * dones.length}> = array<vec4f, ${speeds.length * dones.length}>(${ROWS.flat().map(r => `vec4f(${r.map(f).join(', ')})`).join(', ')});
`;
export interface ShockLines { ha: number; o3: number; n2: number; s2: number }
export function shockLines(speedKms: number, logColumnRatio: number): ShockLines {
  const [ha, o3, n2, s2] = rbLines(speedKms / 100, logColumnRatio, speeds.length, dones.length, speeds, dones, lines);
  return { ha: ha!, o3: o3!, n2: n2!, s2: s2! };
}

type TableLine = keyof typeof L;
// source: the row of a shock that has just cooled, table.done = 1
const COOLED = dones.indexOf(1);
export function shockRatio(line: TableLine, over: TableLine, speedKms: number): number {
  const v = Math.min(speeds[speeds.length - 1]!, Math.max(speeds[0]!, speedKms));
  let i = 0;
  while (i < speeds.length - 2 && speeds[i + 1]! < v) i++;
  const part = (v - speeds[i]!) / (speeds[i + 1]! - speeds[i]!), at = (name: TableLine) => L[name][i]![COOLED]! * (1 - part) + L[name][i + 1]![COOLED]! * part;
  return at(line) / Math.max(at(over), 1e-30);
}
