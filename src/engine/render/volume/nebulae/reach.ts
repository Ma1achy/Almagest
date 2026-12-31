import { unhandled } from '../../../../core/result';
import { NEBULA_FORM, type DrawnNebula, type FilledShape, type FrontShape, type SheetShape } from './contract';

// source: e0d9805e3 kinds/remnant/maps.gpu.ts shellRows: how far a shell may stand from its mean radius until it is made
export const SHEET_LEAST = .4, SHEET_MOST = 1.8;
// source: shaders/front.wgsl neb_front, light and wall end 1.3 of the widest front out, and the giant cloud at its own edge
const FRONT_REACH = 1.3;
// source: shaders/sheet.wgsl neb_sheet, room for folds, and for two pixels where a shell of three pixels first shows
const SHEET_ROOM = .05, SHEET_BLUR = .7;

// source: farthest that light or dust stands from the middle, in radii of the catalogue
export function reachOf(shape: FilledShape | FrontShape | SheetShape): number {
  switch (shape.form) {
    case NEBULA_FORM.sheet: return shape.most + SHEET_ROOM + SHEET_BLUR;
    case NEBULA_FORM.front: return Math.max(FRONT_REACH * shape.widest, shape.clouds ? (shape.clouds.widePc + Math.hypot(...shape.clouds.giantAtPc)) / shape.meanPc : 0);
    case NEBULA_FORM.filled: return Math.max(1, shape.reach);
    default: return unhandled(shape);
  }
}

export const farthest = ({ radius, shape, filled }: DrawnNebula) => radius * (shape ? reachOf(shape) : filled ? Math.max(1, filled.reach) : SHEET_MOST + SHEET_ROOM + SHEET_BLUR);
