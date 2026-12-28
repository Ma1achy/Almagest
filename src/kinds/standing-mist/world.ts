import { noteFault } from '../../core/spawn';
// source: living-ground/draw main.rs (beam)
import { worldKind } from '../../engine/things/kind';
import type { Item } from '../../makers/records/things';
import { madeCell } from '../../engine/things/made-land';
import { isLiving } from '../../makers/ground/makers';
import type { OldSky } from '../../makers/flora/sites/places';
import { keptOf } from '../../makers/ground/kept';
import works from '../../makers/made/works/views.json';
import { substance } from '../../makers/stuffs/substances';
import { materialRow } from '../../core/matter/types';
import type { Vector3 } from '../../core/matter/types';
import type { Mist } from '../../core/matter/mist';

export const MIST_M = 160, FOG_M = 4000;
/** `loss`: of light, for each metre; `ahead`: how much of what it throws goes on ahead, 0 to 1. */
export interface Standing { loss: number; ahead: number;   low?: { loss: number; upTo: number; falls: number } }
type Seen = { eye: readonly number[]; sky?: Pick<OldSky, 'mist' | 'mistg' | 'fog'> };
const seenAt = (maker: string): Seen | null => { const w = (works as unknown as Readonly<Record<string, { eye: number; fog?: [number, number, number] }>>)[maker]; return w ? { eye: [0, 0, w.eye], sky: { ...w.fog && { fog: w.fog } } } : groundRecord(maker); };
function groundRecord(maker: string) {
  const record = keptOf(maker);
  if (record.ok) return record.value;
  noteFault(`No ground record for '${record.error.id}'. Leaving out its mist.`);
  return null;
}
export function mistOfPlace(maker: string): Standing | null {
  const view = seenAt(maker);
  return view && mistOf(view);
}
function mistOf(view: Seen): Standing | null {
  const { eye, sky: { mist, mistg, fog } = {} } = view, each = typeof mist === 'number' ? [mist] : mist ?? [0], loss = each.reduce((a, b) => a + b, 0) / each.length;
  return loss > 0 || fog ? { loss, ahead: mistg ?? 0.72, ...fog && { low: { loss: fog[0]!, upTo: fog[1]! - eye[2]!, falls: Math.max(0.1, fog[2]!) } } } : null;
}

const GREY = materialRow({ sub: [substance('grey'), 0xffffffff, 0xffffffff, 0xffffffff], rough: 0.5 });
export const standingMist = worldKind({
  id: 'standing-mist',
  under: ['body'],
  wanted: s => s.spheres.some(x => { const m = x.land?.place?.maker; return !!m && isLiving(m) && !!mistOfPlace(m); }) ? {} : null,
  place: {
    layers: [{ cellM: 600, reachM: 1200 }],
    *items(ctx, cell): Iterable<Item<Standing, never>> {
      const made = ctx.body && madeCell(ctx.body, cell);
      if (!made || !isLiving(made.maker)) return;
      const view = seenAt(made.maker);
      if (!view) return;
      const mist = mistOf(view), [x, y, z] = view.eye, eye = made.there(x!, y!, z!);
      if (mist && made.uv(eye)) yield { n: 0, place: { frame: cell.frame, offset: [eye[0], eye[1], eye[2]], turn: made.turn }, data: mist };
    },
  },
  reachM: ({ data: m }) => m.low ? FOG_M : MIST_M,
  mist: (m: Standing): Mist[] => [
    ...m.loss > 0 ? [{ is: 'even' as const, at: [0, 0, 0] as Vector3, half: [MIST_M, MIST_M, MIST_M] as Vector3, loss: m.loss, g: m.ahead }] : [],
    ...m.low ? [{ is: 'low' as const, at: [0, 0, m.low.upTo] as Vector3, half: [FOG_M, FOG_M, Math.max(12, 6 * m.low.falls)] as Vector3, loss: m.low.loss, falls: m.low.falls }] : [],
  ],
  levels: [{ error: () => ({ lengthM: 0.001, light: 0 }), corners: 3, bytes: () => 0 }],
  row: { fixed: { mat: 'material' } },
  fixed: () => ({ mat: GREY }),
});
