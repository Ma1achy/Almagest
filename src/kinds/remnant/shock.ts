/**
 * Lines of a cooling shock by its speed and by how far it has cooled: tools/shocks/shock.py's table, for the light laws here
 * and, written out as constants, for the maps (kinds/remnant/build.wgsl rb_lines).
 */
import table from '../../makers/galaxy/physics/data/gas/shock-lines.json';

const L = table.lines, speeds = table.speedKms, dones = table.done;
/** [N II] 6548 comes with 6584 at 1/2.96 [P]. */
const N_PAIR = 1 + 1 / 2.96;
/** Over the H-beta of the complete shock: H-alpha, [O III] 5007, [N II] pair, [S II] pair with [O I]. */
const ROWS = speeds.map((_, i) => dones.map((_, j) => [L.Ha[i]![j]!, L.OIII5007[i]![j]!, N_PAIR * L.NII6584[i]![j]!, L.SII6725[i]![j]! + L.OI6300[i]![j]!] as const));
const f = (x: number) => x.toFixed(4);
export const SHOCK_WGSL = `const RB_SPEEDS: u32 = ${speeds.length}u;
const RB_DONES: u32 = ${dones.length}u;
var<private> RB_SPEED: array<f32, ${speeds.length}> = array<f32, ${speeds.length}>(${speeds.map(f).join(', ')});
var<private> RB_DONE: array<f32, ${dones.length}> = array<f32, ${dones.length}>(${dones.map(f).join(', ')});
var<private> RB_LINES: array<vec4f, ${speeds.length * dones.length}> = array<vec4f, ${speeds.length * dones.length}>(${ROWS.flat().map(r => `vec4f(${r.map(f).join(', ')})`).join(', ')});
`;
export interface ShockLines { ha: number; o3: number; n2: number; s2: number }
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** v: km/s; x: log10 of swept column over what cooling takes (surroundings.ts cooled). Twin of rb_lines. */
export function shockLines(v: number, x: number): ShockLines {
  const at = (g: number[], y: number) => {
    const z = Math.min(g[g.length - 1]!, Math.max(g[0]!, y)); let i = 0;
    while (i < g.length - 2 && z >= g[i + 1]!) i++;
    return [i, (z - g[i]!) / (g[i + 1]! - g[i]!)] as const;
  };
  const [i, a] = at(speeds, v), [j, b] = at(dones, 10 ** x), s = step(-0.6, -0.3, x);
  const [ha, o3, n2, s2] = [0, 1, 2, 3].map(c => s * ((1 - a) * ((1 - b) * ROWS[i]![j]![c]! + b * ROWS[i]![j + 1]![c]!) + a * ((1 - b) * ROWS[i + 1]![j]![c]! + b * ROWS[i + 1]![j + 1]![c]!)));
  return { ha: ha!, o3: o3!, n2: n2!, s2: s2! };
}
