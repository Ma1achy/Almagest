/**
 * The even mist of a living place's old picture, as its record has it (`mist`: light lost for each metre): in a ball about the eye of that picture, as far as the old program followed it
 * (living-ground/draw main.rs `beam`, 160 m). And the low fog of those that have one (`fog`, `fogged`). It has no body of its own to see; the march of the air takes it in (engine/surface/mist.ts).
 */
import { kind, type Item } from '../../engine/kind';
import { madeCell } from '../../engine/made-land';
import { isLiving, type Maker } from '../../ground/makers';
import type { OldSky } from '../../flora/sites/places';
import { keptOf } from '../../ground/kept';
import { pictureOf } from '../../ground/pictures/index';
import works from '../../made/works/views.json';
import { substance } from '../../engine/matter/substances';
import { materialRow } from '../../engine/matter/types';
import type { V3 } from '../../engine/matter/types';
import type { Mist } from '../../engine/surface/mist';
import wgsl from './mist.wgsl?raw';

/** The even mist goes so far; the low fog as far as a visitor sees it as a layer: the old one had no end. */
export const MIST_M = 160, FOG_M = 4000;
/** `loss`: of light, for each metre; `ahead`: how much of what it throws goes on ahead, 0 to 1. */
export interface Standing { loss: number; ahead: number; /** Low fog: light lost for each metre up to `upTo`, m from here, and e times less for each `falls` metres above. */ low?: { loss: number; upTo: number; falls: number; drift?: readonly [number, number] } }
/** What the page keeps of a place's camera and mist: the built places have a list of their own (src/made/works/stage.ts). */
const seenAt = (maker: string): { eye: readonly number[]; sky?: Pick<OldSky, 'mist' | 'mistg' | 'fog'> } => { const w = (works as unknown as Readonly<Record<string, { eye: number; fog?: [number, number, number] }>>)[maker]; return w ? { eye: [0, 0, w.eye], sky: { ...w.fog && { fog: w.fog } } } : keptOf(maker as Maker); };
/** Null where the record has none. A record with three numbers has one for each colour: their mean, as the old program took its steps. */
/** `picture`: the landscape picture that hangs its own sky over the place. */
export function mistOfPlace(maker: string, picture?: string): Standing | null {
  const shown = picture ? pictureOf(picture) : undefined, { eye, sky: { mist, mistg, fog = undefined } = {} } = shown ? { eye: seenAt(maker).eye, sky: { ...shown.fog && { fog: shown.fog }, ...shown.ahead !== undefined && { mistg: shown.ahead } } as Pick<OldSky, 'mist' | 'mistg' | 'fog'> } : seenAt(maker), each = typeof mist === 'number' ? [mist] : mist ?? [0], loss = each.reduce((a, b) => a + b, 0) / each.length;
  return loss > 0 || fog ? { loss, ahead: mistg ?? 0.72, ...fog && { low: { loss: fog[0]!, upTo: fog[1]! - eye[2]!, falls: Math.max(0.1, fog[2]!), ...shown?.drift && { drift: shown.drift } } } } : null;
}

const GREY = materialRow({ sub: [substance('grey'), 0xffffffff, 0xffffffff, 0xffffffff], rough: 0.5 });
export const standingMist = kind({
  id: 'standing-mist',
  under: ['body'],
  wanted: s => s.spheres.some(x => { const m = x.land?.place?.maker; return !!m && isLiving(m) && !!mistOfPlace(m, x.land?.place?.picture); }) ? {} : null,
  place: {
    layers: [{ cellM: 600, reachM: 1200 }],
    *items(ctx, cell): Iterable<Item<Standing, never>> {
      const made = ctx.body && madeCell(ctx.body, cell);
      if (!made || !isLiving(made.maker)) return;
      const mist = mistOfPlace(made.maker, ctx.body?.land?.place?.picture), [x, y, z] = seenAt(made.maker).eye, eye = made.there(x!, y!, z!);
      // It belongs to the cell its middle lies in.
      if (mist && made.uv(eye)) yield { n: 0, place: { frame: cell.frame, offset: [eye[0], eye[1], eye[2]], turn: made.turn }, data: mist };
    },
  },
  reachM: ({ data: m }) => m.low ? FOG_M : MIST_M,
  mist: (m: Standing): Mist[] => [
    ...m.loss > 0 ? [{ is: 'even' as const, at: [0, 0, 0] as V3, half: [MIST_M, MIST_M, MIST_M] as V3, loss: m.loss, g: m.ahead }] : [],
    ...m.low ? [{ is: 'low' as const, at: [0, 0, m.low.upTo] as V3, half: [FOG_M, FOG_M, Math.max(12, 6 * m.low.falls)] as V3, loss: m.low.loss, falls: m.low.falls, ...m.low.drift && { drift: m.low.drift } }] : [],
  ],
  levels: [{ error: () => ({ lengthM: 0.001, light: 0 }), corners: 3, bytes: () => 0 }],
  row: { fixed: { mat: 'material' } },
  fixed: () => ({ mat: GREY }),
  gpu: { wgsl },
});
