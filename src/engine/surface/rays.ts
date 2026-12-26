/**
 * What a ray may meet among the things, also outside the picture: one upright body for each thing, for the mirror in still water and for shadows alike (rays.wgsl).
 * The list does not depend on where the eye looks: those that look largest from where it is, first.
 */
import type { Entry, Seen } from '../items';
import type { PointForm } from '../kind';
import type { V3 } from '../../core/matter-types';
import { RowLayout, type MaterialRowOf } from '../rows';

/** 32 bytes. An upright spheroid: half its width and half its height, m; its middle from the eye on the view's axes. */
export const RAY_ROW = new RowLayout({ fixed: { at: 'vec3f', across: 'f32', along: 'f32', /** Share of its outline that is solid, times how far it has come in. */ filled: 'f32', mat: 'material', body: 'u32' } });
export const RAY_THINGS = 128;
export const rayRowCode = (): string => `const RAY_WORDS = ${RAY_ROW.words}u;\n${RAY_ROW.wgsl('ray', 'RayThing')}`;

export interface RayThing { seen: Seen; at: V3; across: number; along: number; form: PointForm; /** Reach over distance. */ size: number; /** 0 to 1: near 0 for the last of a full list, so that none is seen to enter or leave it. */ held: number }
const forms = new WeakMap<Entry, PointForm | null>();
function formOf(e: Entry): PointForm | null {
  let f = forms.get(e);
  if (f === undefined) forms.set(e, f = (e.kind.mean ?? e.kind.point)?.(e.item.data) ?? null);
  return f;
}
/** The largest as seen from the eye. A kind that says neither `mean` nor `point` is not among them. */
export function rayThings(all: Iterable<Seen>, most = RAY_THINGS): RayThing[] {
  const out: RayThing[] = [];
  for (const seen of all) {
    const form = formOf(seen.entry);
    if (!form) continue;
    const mid = form.at ?? [0, 0, 0], at = seen.at.map((x, k) => x + mid.reduce((a, m, i) => a + m * seen.axes[i]![k]!, 0)) as unknown as V3, across = Math.sqrt(form.halfM[0] * form.halfM[1]), along = form.halfM[2];
    out.push({ seen, at, across, along, form, size: Math.max(across, along) / Math.max(Math.hypot(...at), 1e-6), held: 1 });
  }
  out.sort((a, b) => b.size - a.size || (a.seen.entry.key < b.seen.entry.key ? -1 : 1));
  const least = out[most]?.size;
  if (least === undefined) return out;
  // Against the first that is left out: who takes its place begins at nothing.
  return out.slice(0, most).map(x => { const t = Math.min(1, Math.max(0, (x.size / least - 1) / 0.3)); return { ...x, held: t * t * (3 - 2 * t) }; });
}
/** Rows for the shader. `bodyOf`: the sphere it stands on; `there`: how far it has come in, 0 to 1. */
export function rayRows(list: readonly RayThing[], bodyOf: (s: Seen) => number, there: (s: Seen) => number, materialRow: MaterialRowOf): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(RAY_THINGS * RAY_ROW.words);
  list.forEach((x, i) => RAY_ROW.write({ at: x.at, across: x.across, along: x.along, filled: (x.form.filled ?? 1) * there(x.seen) * x.held, mat: x.form.material, body: bodyOf(x.seen) }, words, i * RAY_ROW.words, materialRow));
  return words;
}
