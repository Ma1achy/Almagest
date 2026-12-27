/**
 * The first engine's page, whole: its own program (whole/) makes the marks of a galaxy, of two in collision, of a lone star, of a lens with its images, for one turn of the eye, and here they are
 * hung in our space. In the view they were made for they stand where that page had them. What belongs to a disc hangs in the disc, each dot at its own depth, so that the drawing turns
 * with the galaxy until the next one is there; the rest hangs before the reader.
 */
import { UNIT_SCALE, rotFwd, rotInv, rotationOf, type Camera } from '../camera';
import { CAPSULE_WORDS } from '../../sheets/marks/ribbons';
import type { Vec3 } from '../curves';
import type { PageAsk } from './index';
import type { Quad, Placed, Stamp } from '../galaxy/placed';
import { inkOf } from '../galaxy/placed';
import { LIT_SPIKE_TILE } from '../sky/index';
import { PALETTES } from '../../sheets/palette';
import { metaOf, spikeTile, type FirstSheets } from '../galaxy/scene';
import { CpuMerger } from '../../sheets/merger/cpu';
import { CpuShellScene } from '../../sheets/shells/cpu';
import { CpuStipple } from '../../sheets/marks/cpu-stipple';
import type { Kept } from '../../sheets/kept';
import type { InkLayer } from '../../sheets/layers';
import { STIPPLE_LAYERS, buildScene } from '../../sheets/scene';
import { buildShellScene } from '../../sheets/shells/scene';

/** How many bright stars before a galaxy its sheet had; it draws them from dots (`skyLit`), but picks among as many. */
const FOREGROUND = 40;
const NONE = { n: 0, src: [], vec: [] }, SEG = 12, SAMPLE = 8;
/** Its sheets as we have them. Drawn arcs, shells, trails and the rest were switched off on its page (engine/drawn/sheets/page-overrides.ts). */
const pageMeta = (sheets: FirstSheets) => { const meta = metaOf(sheets); return { ...meta, fgstars: { count: FOREGROUND }, vectors: { arcs: NONE, shells: NONE, trails: NONE, misc: NONE, ...meta.vectors } } as never; };

/** One page of one scene. Made once; `view` is asked again when the eye has turned or time has gone on. */
export class PagePicture {
  private readonly disc?: CpuStipple; private readonly merger?: CpuMerger; private readonly shells?: CpuShellScene; private readonly ink: number[]; private readonly spike: { tile: number; k: number };
  /** `eye`: where things beside the galaxy are placed for, when the scene has no opening view of its own. */
  constructor(private readonly ask: PageAsk, sheets: FirstSheets, fill: readonly number[], eye: Camera, kept?: Kept) {
    const tile = spikeTile(sheets), meta = pageMeta(sheets), at = ask.home ?? eye, home = { incl: at.incl, az: at.az, pa: at.pa, winding: ask.P.winding, w: ask.P.winding } as never, P = { ...ask.P, incl: at.incl, az: at.az, pa: at.pa }, lens = P.lensOn ? { lens: { home } } : {};
    this.spike = { tile, k: 23.41 / 32 / (fill[tile] ?? 1) }; this.ink = sheets.dots.size.map(v => Math.max(4, v) / 32);
    if (P.merger) { this.merger = new CpuMerger(P, meta, lens, undefined, kept); return; }
    const scene = buildScene(P, meta, { home, ...lens }); this.disc = new CpuStipple(scene); if (P.shellsOn) this.shells = new CpuShellScene(buildShellScene(P, meta, scene.variation));
  }
  /** The first engine's own marks, on its plate of 800. */
  layers(cam: Camera, time: number, spare: readonly [number, number] = [0, 0]): { layers: readonly InkLayer[]; depths: Map<InkLayer, Float32Array>; /** How many of the last ones are not of the disc. */ apart: Set<InkLayer> } {
    const c = { ...cam, winding: this.ask.P.winding, zoom: cam.zoom * this.ask.k }, depths = new Map<InkLayer, Float32Array>();
    if (this.merger) { Object.assign(this.merger.scene.P, { az: c.az, incl: c.incl, pa: c.pa, winding: c.winding }); const { layers } = this.merger.view(c.zoom, time, spare); return { layers, depths, apart: new Set(layers) }; }
    const v = this.disc!.view(c, time, spare), P = this.ask.P; if (this.shells) { const layers = [...v.layers, ...this.shells.view(c.zoom, c).layers]; return { layers, depths, apart: new Set(layers) }; }
    if (P.lensOn || P.subject !== 'galaxy') return { layers: v.layers, depths, apart: new Set(v.layers) };
    const R = rotationOf(c), at = this.disc!.samples.f32, n = this.disc!.samples.n; let from = v.layers.findIndex(l => l.kind === 'sprites' && l.pop === 'old' && l.atlas === 'dots');
    for (const s of STIPPLE_LAYERS) { const of: number[] = []; for (let i = 0; i < n; i++) if (v.classes[i] === s.cls) of.push(rotFwd([at[SAMPLE * i]!, at[SAMPLE * i + 1]!, at[SAMPLE * i + 2]!], R)[2]); const i = v.layers.findIndex((l, j) => j >= from && l.kind === 'sprites' && l.atlas === s.atlas && l.pop === s.pop && l.instances.length === of.length); if (i >= 0) { depths.set(v.layers[i]!, Float32Array.from(of)); from = i + 1; } }
    return { layers: v.layers, depths, apart: new Set(v.skyLayers) };
  }
  /** `far`: how far off our eye is. */
  view(cam: Camera, spare: readonly [number, number], far: number, time = 1): Placed {
    const { layers, depths, apart } = this.layers(cam, time, spare); return hung(layers, UNIT_SCALE * cam.zoom, this.ink, this.spike, [500 + spare[0], 500 + spare[1]], { cam, far, depths, apart, inks: this.ask.inks });
  }
}
/** The eye a page was made for, the depth of each dot towards it, and which layers hang before the reader whatever the galaxy does. */
interface Seat { cam: Camera; far: number; depths: ReadonlyMap<InkLayer, Float32Array>; apart: ReadonlySet<InkLayer>; inks?: PageAsk['inks'] }
/** Marks of the old page (px, its middle at 400) hung in our space. `unit`: its px a unit. A dot keeps its width on every page; what the lens has drawn out grows with it. Lines farther than `reach` from the middle are off the page and are left out. */
export function hung(layers: readonly InkLayer[], unit: number, ink: readonly number[], spike: { tile: number; k: number }, reach: readonly [number, number], seat: Seat): Placed {
  const out: Placed = { pens: [], stamps: [], quads: [] }, R = rotationOf({ ...seat.cam, winding: 1 }), up = rotFwd([0, 0, 1], R), lies = Math.abs(up[2]) > .2, on = { group: 'base' as const, fades: false, centre: [0, 0, 0] as Vec3, normal: [0, 0, 0] as Vec3, least: 1 };
  for (const l of layers) {
    const flat = seat.apart.has(l) || !lies, depth = seat.depths.get(l), board = flat && !depth, off = (x: number, y: number) => Math.abs(x - 400) > reach[0] || Math.abs(y - 400) > reach[1];
    /** From the page, first turned back on the plate, into the galaxy's own frame, at the depth `z`, or where the line of sight meets the disc. */
    const at = (px: number, py: number, z?: number): Vec3 => { const X = (px - 400) / unit, Y = (py - 400) / unit; if (board) return [X, Y, 0]; const x = X * R.cp + Y * R.sp, y = Y * R.cp - X * R.sp, d = z ?? -(up[0] * x + up[1] * y) / (up[2] - (up[0] * x + up[1] * y) / seat.far), k = 1 - d / seat.far; return rotInv([x * k, y * k, d], R); };
    if (l.kind === 'capsules') { for (let i = 0; i < l.count; i++) { const o = CAPSULE_WORDS * i, c = l.caps; if (!(c[o + 4]! > 0) || off(c[o]!, c[o + 1]!)) continue; out.pens.push({ ...on, board, alpha: c[o + 5]!, a: at(c[o]!, c[o + 1]!), b: at(c[o + 2]!, c[o + 3]!), ps: c[o + 4]! / 1.2 }); } continue; }
    if (l.kind === 'ribbons') { for (let i = 0; i < l.count; i++) { const o = SEG * i, s = l.segs; if (!(s[o + 11]! > 0) || off(s[o]!, s[o + 1]!)) continue; out.quads!.push({ board, p: [0, 2, 4, 6].map(j => at(s[o + j]!, s[o + j + 1]!)) as Quad['p'], from: s[o + 8]!, to: s[o + 9]!, row: l.segsU[o + 10]!, alpha: s[o + 11]! }); } continue; }
    const sheet: Stamp['sheet'] | undefined = l.atlas === 'stars' ? 'sparks' : l.atlas === 'fgstars' || l.atlas === 'strokes' ? undefined : l.atlas; if (!sheet) continue;
    const box = seat.inks && PALETTES[seat.inks], group = box && l.pop && l.pop !== 'line' ? inkOf(box[l.pop]) : undefined, ramp = box?.ramp.map(inkOf);
    l.instances.forEach((q, i) => { const [a, b, c, d] = q.m, s = Math.hypot(a, b), t = Math.hypot(c, d); if (!(s > 0) || !(t > 0)) return; const tint = Math.floor(q.alpha / 2), alpha = q.alpha - 2 * tint, own = tint && ramp ? ramp[tint - 1] : group, z = depth?.[i], even = Math.abs(s - t) < .02 * s && sheet !== 'cores' && !(sheet === 'dots' && q.layer === LIT_SPIKE_TILE);
      const k = sheet === 'dots' ? ink[q.layer] ?? 1 : 1, g = sheet === 'dots' ? spike.k : 1, m = at(q.x, q.y, z), side = (x: number, y: number) => { const e = at(q.x + g * x, q.y + g * y, z); return [e[0] - m[0], e[1] - m[1], e[2] - m[2]] as Vec3; }; // only a star's core and spikes are dots drawn out, all of one tile
      out.stamps.push(even ? { ...on, board, alpha, own, at: m, u: [a / s, b / s, 0], v: [c / t, d / t, 0], sheet, tile: q.layer, wide: s * k, grow: 0 } : { ...on, board, alpha, own, at: m, u: side(a, b), v: side(c, d), sheet, tile: sheet === 'dots' ? spike.tile : q.layer, wide: 0, grow: -1 }); });
  }
  return out;
}
