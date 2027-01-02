import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Moment } from '../../../universe/time/clock';
import type { AnyKind } from '../../run/things/kind';
import { RowLayout } from './rows';

// source: makers/built/made/things.ts counts the words of a piece from one
const PIECE_LEAD = 1;
const layouts = new WeakMap<AnyKind, { row: RowLayout; piece: RowLayout }>();
export function layoutsOf(kind: AnyKind) {
  let known = layouts.get(kind);
  if (!known) layouts.set(kind, known = { row: new RowLayout(kind.row), piece: new RowLayout(kind.piece?.row ?? { fixed: {} }, PIECE_LEAD) });
  return known;
}

export const rowValues = (kind: AnyKind, data: object, time: Moment, bands: Bands): Record<string, unknown> =>
  ({ ...kind.fixed(data) as object, ...kind.time?.(data, time) as object | undefined, ...kind.band?.(data, bands) as object | undefined });
