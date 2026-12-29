import { Places } from '../visible';
/**
 * Small lamps of things: glowing plants, midges, windows. A kind says where its own are (`Kind.lamps`); they light the ground and all things near, a face by how it is turned to each. Of those
 * that say so the strongest few near the eye have a view of their own and throw shadows (engine/light/lamp-view.ts). Those that are far off stand together as one, where the strongest of them is. The list lies behind that of the mist (mist.ts) in the air's buffer.
 */
import { AIR_FLOATS, MOST_LAMPS, AirRows } from '../body/air';
import type { Bands } from '../body/frame';
import { perMicron } from '../../core/planck';
import { planckFloats, PLANCK, substanceFloats } from '../matter/table';
import { SUBSTANCES, substance } from '../matter/substances';
import type { V3 } from '../../core/matter-types';
import type { Seen } from '../items';
import { LAMP_REACH_M, LAMP_VIEWS, lookAxes, slotsOf, type LampView } from '../light/lamp-view';

/** On the thing's own axes, m: place, width, and the light it sends each way as W sr-1 at 610, 550 and 465 nm on the old makers' scale, where the Sun over the Earth is 19.6 on a face turned to it. */
export interface Lamp { p: V3; r: number; i: V3; /** Where it points, and the half angles of its bright middle and of its edge, rad; left out: it shines all round. */ cone?: { to: V3; hot: number; edge: number }; /** It sends one wavelength alone, um, and so much of it straight ahead, W sr-1; `i` then only says how strong it counts among lamps. */ line?: { um: number; watts: number }; /** Things near it throw shadows, if it is one of the strongest near the eye. Told, not guessed: a lamp that stands inside its own plant or shade would go dark. */ casts?: true }
export interface Group { at: [number, number, number]; r2: number; i: [number, number, number]; w: number; cone?: number; line?: Lamp['line']; /** Of the strongest in it: how much it gives, and how it would see. */ top: number; view?: () => LampView }
const OLD_SUN = 19.6, OLD_SUN_OMEGA = 6.794e-5 * 0.959;
/** Steps of a cone's edge, rad, 15 at most: a number with all of them would be none. */
const EDGE = 0.09, bits = new Float32Array(1), word = new Uint32Array(bits.buffer);
/** Where a lamp points on the view's axes and how wide it shines, in one number that is not 0 (mist.wgsl `lamp_aims`). */
export function coneOf(to: V3, hot: number, edge: number): number {
  const n = Math.abs(to[0]) + Math.abs(to[1]) + Math.abs(to[2]), [x, y] = [to[0] / n, to[1] / n], q = to[2] < 0 ? [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)] : [x, y], [a, b] = q.map(v => Math.round((v + 1) * 1023.5)) as [number, number];
  const e = Math.min(14, Math.max(1, Math.round(edge / EDGE))); word[0] = a | b << 11 | Math.min(31, Math.max(1, Math.round(31 * hot / (e * EDGE)))) << 22 | e << 27; return bits[0]!;
}
/** Lamps in one box a seventh as wide as it is far off count as one. */
const TOGETHER = 7;
/** Rows of the list from the eye on the view's axes, those that give most light first; `at`: where lights of three colours go in the bands. */
export function lampsOf(all: Iterable<Seen>, most = MOST_LAMPS, places = new Places(), focalPx = 1): Group[] {
  const boxes = new Map<string, Group>();
  for (const { entry, at, axes } of all) for (const l of entry.kind.lamps?.(entry.item.data) ?? []) {
    const p = [0, 1, 2].map(k => at[k]! + l.p[0] * axes[0][k]! + l.p[1] * axes[1][k]! + l.p[2] * axes[2][k]!) as Group['at'], d = Math.hypot(...p), wide = 2 ** Math.floor(Math.log2(Math.max(d, 0.5) / TOGETHER)), w = l.i[0] + l.i[1] + l.i[2];
    // Boxes lie still on the thing's axes, and do not swim with the view.
    const key = `${entry.key}|${wide}|${l.p.map(x => Math.floor(x / wide)).join()}`, g = boxes.get(key);
    if (w <= 0) continue;
    if (l.cone) { const c = l.cone, z = [0, 1, 2].map(k => c.to[0] * axes[0][k]! + c.to[1] * axes[1][k]! + c.to[2] * axes[2][k]!) as unknown as V3; boxes.set(`${key}|${boxes.size}`, pointed(`${entry.key}|${l.p.join()}|${c.to.join()}`, p, l, z)); continue; }
    // Its picture turns with the thing, so that it holds while the eye moves.
    const view = !l.casts ? undefined : (): LampView => ({ key: `${entry.key}|${l.p.join()}`, at: p, x: axes[0] as V3, y: axes[1] as V3, z: axes[2] as V3, tan: 0, near: nearOf(l.r) });
    if (!g) { boxes.set(key, { at: p, r2: l.r * l.r, i: [...l.i], w, top: w, ...view && { view } }); continue; }
    const s = w / (g.w + w), off = Math.hypot(p[0] - g.at[0], p[1] - g.at[1], p[2] - g.at[2]);
    g.r2 = g.r2 * (1 - s) + l.r * l.r * s + s * (1 - s) * off * off; g.w += w;
    for (let k = 0; k < 3; k++) g.i[k]! += l.i[k]!;
    // A mean place may lie in a wall or a house (cloud/one-light: a town came out a fifth too dark).
    if (w > g.top) { g.top = w; g.at = p; if (view) g.view = view; else delete g.view; }
  }
  const worth = (g: Group) => g.w / (g.at[0] ** 2 + g.at[1] ** 2 + g.at[2] ** 2 + g.r2 + 1);
  const chosen = places.take([...boxes], most, ([key, g]) => ({
    key, radiusPx: focalPx * Math.sqrt(g.r2) / Math.max(Math.hypot(...g.at), Math.sqrt(g.r2)),
  }));
  return chosen.map(([, group]) => group).sort((a, b) => worth(b) - worth(a));
}
/** So near a lamp nothing is drawn into its picture: what holds the flame does not hide it. */
const nearOf = (r: number) => Math.max(0.05, 2.5 * r);
/** A lamp that points along z, both on the view's axes. */
export function pointed(key: string, at: [number, number, number], l: Lamp, z: V3): Group { const w = l.i[0] + l.i[1] + l.i[2], c = l.cone!, e = Math.max(1, Math.min(14, Math.round(c.edge / EDGE))) * EDGE; return { at, r2: l.r * l.r, i: [...l.i], w, top: w, cone: coneOf(z, c.hot, c.edge), ...l.line && { line: l.line }, ...l.casts && { view: () => ({ key, at, ...lookAxes(z), tan: Math.tan(e), near: nearOf(l.r) }) } }; }
/** The list with the lamps that have a view first, each in its slot, and their views. `before`: the keys of the last picture's, by slot. */
export function viewed(list: readonly Group[], before: readonly string[]): { list: Group[]; views: LampView[] } {
  // One of many far together stands for all of them; a group with none that leads has no one place to look from.
  const chosen = list.filter(g => g.view && Math.hypot(...g.at) < LAMP_REACH_M && g.top > 0.6 * g.w).slice(0, LAMP_VIEWS), seen = chosen.map(g => g.view!()), slot = slotsOf(seen, before), first: Group[] = [], views: LampView[] = [];
  chosen.forEach((g, i) => { first[slot[i]!] = g; views[slot[i]!] = seen[i]!; });
  return { list: [...first, ...list.filter(g => !chosen.includes(g))], views };
}
const LAMPS = AirRows.float('lamps') - AIR_FLOATS, bandsOf = new WeakMap<Bands, number[][]>();
/** What one unit of each of the three colours is in the bands. */
function coloursIn(bands: Bands): number[][] {
  let c = bandsOf.get(bands);
  if (!c) {
    const p = planckFloats(bands), x = Math.log(5772 / PLANCK.from) / Math.log(PLANCK.to / PLANCK.from) * (PLANCK.steps - 1), i = Math.floor(x), sun = [0, 1, 2].map(k => Math.exp(p[4 * i + k]! + (p[4 * i + 4 + k]! - p[4 * i + k]!) * (x - i)) * OLD_SUN_OMEGA / OLD_SUN);
    bandsOf.set(bands, c = [1, 2, 3].map(n => substanceFloats(SUBSTANCES[substance(`maker colour ${n}`)]!, bands).slice(0, 3).map((s, k) => s * sun[k]!)));
  }
  return c;
}
/** What one watt at one wavelength is in a channel, over a watt a micrometre all across it. A channel without a filter of its own is told by where it is read. */
export function lineIn(bands: Bands, c: number, um: number): number {
  const at = um * (1 + bands.z), width = bands.widths?.[c], nodes = [...bands.channels[c]!].sort((a, b) => a[0] - b[0]);
  if (width != null) return Math.abs(Math.log(nodes[nodes.length >> 1]![0] / at)) <= width / 2 ? 1 / (width * at) : 0;
  if (nodes.length === 1) return Math.abs(Math.log(nodes[0]![0] / at)) <= BROAD / 2 ? 1 / (BROAD * at) : 0;
  const dense = nodes.map(([x, w], i) => w / ((i + 1 < nodes.length ? nodes[i + 1]![0] : 2 * x - nodes[i - 1]![0]) - (i ? nodes[i - 1]![0] : 2 * x - nodes[1]![0])) * 2), last = nodes.length - 1, lap = (i: number) => (nodes[Math.min(i + 1, last)]![0] - nodes[Math.max(i - 1, 0)]![0]) / (i && i < last ? 4 : 2);
  if (at < nodes[0]![0] - lap(0) || at > nodes[last]![0] + lap(last)) return 0;
  const j = nodes.findIndex(n => n[0] >= at); if (j < 0) return dense[last]!; if (!j) return dense[0]!;
  const t = (at - nodes[j - 1]![0]) / (nodes[j]![0] - nodes[j - 1]![0]); return dense[j - 1]! * (1 - t) + dense[j]! * t;
}
/** Width of a channel that is read in one place, ln(wavelength). */
const BROAD = 0.25;
/** Into the list that mist.ts `mistRows` began. */
export function lampRows(f: Float32Array, list: readonly Group[], bands: Bands): void {
  const c = coloursIn(bands);
  f[2] = list.length;
  list.forEach((g, n) => f.set([...g.at, Math.sqrt(g.r2), ...[0, 1, 2].map(k => g.line ? g.line.watts * lineIn(bands, k, g.line.um) * perMicron(g.line.um) : g.i[0] * c[0]![k]! + g.i[1] * c[1]![k]! + g.i[2] * c[2]![k]!), g.cone ?? 0], LAMPS + 8 * n));
}
