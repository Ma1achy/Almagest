import { broken } from '../../../core/result';
import { noteFault } from '../../../core/workers/spawn';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Moment } from '../../../universe/time/clock';
import { wgslName, type AnyDrawnKind, type AnyKind } from '../../run/things/kind';
import { FAMILIES } from '../../simulate/matter/families/index';
import { matterCode } from '../matter/compose';
import kindWgsl from '../shaders/kind.wgsl?raw';
import phaseWgsl from '../shaders/phase.wgsl?raw';
import srgbWgsl from '../shaders/srgb.wgsl?raw';
import sunlightWgsl from '../matter/surface/sunlight.wgsl?raw';
import thinWgsl from '../crowds/thin.wgsl?raw';
import headWgsl from './head.wgsl?raw';
import drawWgsl from './draw.wgsl?raw';
import shadeWgsl from './shade.wgsl?raw';
import { RowLayout, type MaterialRowOf } from './rows';

// source: makers/built/made/things.ts counts the words of a piece from one
const PIECE_LEAD = 1;
const layouts = new WeakMap<AnyKind, { row: RowLayout; piece: RowLayout }>();
export function layoutsOf(kind: AnyKind) {
  let known = layouts.get(kind);
  if (!known) layouts.set(kind, known = { row: new RowLayout(kind.row), piece: new RowLayout(kind.piece?.row ?? { fixed: {} }, PIECE_LEAD) });
  return known;
}

export function kindCode(kind: AnyDrawnKind): string {
  // source: matter/families/section.wgsl reads the bedded rock that a fragment was cut from
  const { row, piece } = layoutsOf(kind), name = wgslName(kind.id);
  return [`const PIECE_WORDS = ${piece.words}u;`, kindWgsl, headWgsl, matterCode(FAMILIES, new Set(['layered', 'crystal', ...kind.matter ?? []])), row.wgsl(name),
    piece.fields.length ? piece.wgsl(name + '_piece') : '', kind.gpu.wgsl].join('\n');
}

const PLACE = /\bKIND_/g;
export function programCode(kind: AnyDrawnKind): string {
  const text = kindCode(kind);
  const films = /\bposed_film\b/.test(text);
  return [srgbWgsl, phaseWgsl, sunlightWgsl, thinWgsl, text, shadeWgsl,
    `fn film_posed() -> bool { return ${films ? 'posed_film' : 'false'}; }`,
    drawWgsl.replace(PLACE, wgslName(kind.id) + '_')].join('\n');
}

export const rowValues = (kind: AnyKind, data: object, time: Moment, bands: Bands): Record<string, unknown> =>
  ({ ...kind.fixed(data) as object, ...kind.time?.(data, time) as object | undefined, ...kind.band?.(data, bands) as object | undefined });

const told = new Set<string>();
export const materialsOf = (kind: AnyKind, row: MaterialRowOf): MaterialRowOf => material => {
  const family = FAMILIES[material.family] ?? broken(`Name the material family ${material.family} in the table`);
  const text = `Kind '${kind.id}' uses the family '${family.id}'. Name it in its 'matter'.`;
  if (material.family && !kind.matter?.includes(family.id) && !told.has(text)) { told.add(text); noteFault(text); }
  return row(material);
};
