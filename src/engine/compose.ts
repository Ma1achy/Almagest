/** Joins a kind's few functions with what the engine gives them. A kind is compiled by itself: a new one makes nobody else's shader again. */
import kindWgsl from './kind.wgsl?raw';
import type { Bands } from '../photometric/body/frame';
import type { Moment } from '../universe/clock';
import type { AnyKind } from './kind';
import { wgslName } from './kind';
import { matterCode } from './matter/compose';
import { RowLayout } from './rows';
import { headCode } from './surface/head';

/** Word 0 of a piece names its item's head; the kind's own fields come after. */
export const PIECE_LEAD = 1;
const rows = new WeakMap<AnyKind, { row: RowLayout; piece: RowLayout }>();
export function layoutsOf(k: AnyKind): { row: RowLayout; piece: RowLayout } {
  let l = rows.get(k);
  if (!l) rows.set(k, l = { row: new RowLayout(k.row), piece: new RowLayout(k.piece?.row ?? { fixed: {} }, PIECE_LEAD) });
  return l;
}

/** The shader text of one kind, without a host. It needs `var<storage, read> pool: array<u32>` and matter's own table. */
export function kindCode(k: AnyKind): string {
  const { row, piece } = layoutsOf(k), name = wgslName(k.id);
  return [kindWgsl, headCode(), matterCode(), row.wgsl(name), piece.fields.length ? piece.wgsl(`${name}_piece`) : '', k.gpu.wgsl].join('\n');
}

/** All values of an item's row at a moment, in these bands. */
export const rowValues = (k: AnyKind, data: object, t: Moment, bands: Bands): Record<string, unknown> =>
  ({ ...k.fixed(data) as object, ...k.time?.(data, t) as object | undefined, ...k.band?.(data, bands) as object | undefined });
