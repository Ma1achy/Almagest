import { noteFault } from '../../../core/workers/spawn';
// source: living-ground/draw main.rs (beam)
import { worldKind } from '../../../engine/run/things/kind';
import type { Item } from '../../../makers/shared/records/things';
import { madeCell } from '../../../engine/run/things/ground/made';
import { isLiving } from '../../../makers/land/local-ground/makers';
import type { OldSky } from '../../../makers/life/flora/sites/places';
import { keptOf } from '../../../makers/land/local-ground/kept';
import works from '../../../makers/built/towns/scenes/views.json';
import { substance } from '../../../core/physics/matter/substances/index';
import { materialRow } from '../../../core/physics/matter/types';
import type { Vector3 } from '../../../core/physics/matter/types';
import type { Mist, UnderCrowns } from '../../../makers/shared/records/air/mist';
import { grownAt } from '../../../makers/life/flora/sites/all';
import type { Maker } from '../../../makers/land/local-ground/makers';

type PerMetre = number;
type UnitInterval = number;

export const MIST_M = 160, FOG_M = 4000;
export interface Standing { loss: PerMetre; ahead: UnitInterval; under?: UnderCrowns; low?: { loss: PerMetre; upTo: number; falls: number } }
type Seen = { eye: readonly number[]; sky?: Pick<OldSky, 'mist' | 'mistg' | 'fog'> };
const WORKS: Readonly<Record<string, { eye: number; fog?: readonly number[] }>> = works;
const seenAt = (maker: string): Seen | null => {
  const w = WORKS[maker];
  if (!w) return groundRecord(maker);
  const fog = w.fog && w.fog.length >= 3 ? [w.fog[0]!, w.fog[1]!, w.fog[2]!] as [number, number, number] : undefined;
  return { eye: [0, 0, w.eye], sky: { ...(fog && { fog }) } };
};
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

// source: OURS, the sky seen from thirteen places a crown apart about the eye stands for the whole mist
const ABOUT_M = [-24, -12, 0, 12, 24] as const, WOOD_M = 30;
export function crownsOver(maker: Maker, x: number, y: number): UnderCrowns | undefined {
  const place = grownAt(maker);
  if (!place?.open) return undefined;
  const sky = ABOUT_M.flatMap(a => ABOUT_M.filter(b => Math.abs(a) + Math.abs(b) <= 24).map(b => place.open!(x + a, y + b)));
  const open = sky.reduce((sum, one) => sum + one, 0) / sky.length;
  if (open > 0.99) return undefined;
  let highM = 0;
  for (const { stem, E, size } of place.trees(x - WOOD_M, y - WOOD_M, x + WOOD_M, y + WOOD_M, true)) highM = Math.max(highM, stem.S.H * Math.min(1, E.age) * size);
  return highM > 0 ? { open, highM } : undefined;
}

const GREY = materialRow({ sub: [substance('grey'), 0xffffffff, 0xffffffff, 0xffffffff], rough: 0.5 });
export const standingMist = worldKind({
  id: 'standing-mist',
  matter: [],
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
      if (!mist || !made.uv(eye)) return;
      const under = crownsOver(made.maker, x!, y!);
      yield { n: 0, place: { frame: cell.frame, offset: [eye[0], eye[1], eye[2]], turn: made.turn }, data: { ...mist, ...under && { under } } };
    },
  },
  reachM: ({ data: m }) => m.low ? FOG_M : MIST_M,
  mist: (m: Standing): Mist[] => [
    ...m.loss > 0 ? [{ is: 'even' as const, at: [0, 0, 0] as Vector3, half: [MIST_M, MIST_M, MIST_M] as Vector3, loss: m.loss, g: m.ahead, ...m.under && { under: m.under } }] : [],
    ...m.low ? [{ is: 'low' as const, at: [0, 0, m.low.upTo] as Vector3, half: [FOG_M, FOG_M, Math.max(12, 6 * m.low.falls)] as Vector3, loss: m.low.loss, falls: m.low.falls, ...m.under && { under: m.under } }] : [],
  ],
  levels: [{ error: () => ({ lengthM: 0.001, light: 0 }), corners: 3, bytes: () => 0 }],
  row: { fixed: { mat: 'material' } },
  fixed: () => ({ mat: GREY }),
});
