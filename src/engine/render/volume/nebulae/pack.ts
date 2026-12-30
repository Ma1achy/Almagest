import { ShellKind } from '../../../../makers/cosmos/galaxy/physics/remnant/shells';
import { parsecM } from '../../../../core/physics/constants';
import { unhandled } from '../../../../core/result';
import { NEBULA_FORM, type FrontPicture, type NebulaGiver, type NebulaMap } from './contract';
import type { NebulaStore } from './store';

// source: e0d9805e3 kinds/nebula/pn-gpu.ts: rms and outer radius over the catalogue radius until the map says better
export const PLAIN_RMS = .85;
// source: e0d9805e3 kinds/nebula/pn-gpu.ts: blurred over a pixel its light reaches 2.74 of them
export const PIXEL_REACH = 2.74;
// source: e0d9805e3 kinds/remnant/maps.gpu.ts shellRows: how far a shell may stand from its mean radius until it is made
const SHEET_LEAST = .4, SHEET_MOST = 1.8;
// source: sheet.wgsl neb_sheet, the room for folds round the shell
const FOLDS = .05;

// source: front.wgsl neb_front, light and wall end 1.3 of the widest front out
const FRONT_REACH = 1.3;
function reach(map: NebulaMap): number {
  switch (map.form) {
    case NEBULA_FORM.sheet: return map.most + FOLDS;
    case NEBULA_FORM.front: return FRONT_REACH * map.widest;
    case NEBULA_FORM.filled: return map.reach;
    default: return unhandled(map);
  }
}
export const reachM = ({ map, sheet, radiusM }: NebulaGiver) => radiusM * (map ? reach(map) : sheet ? SHEET_MOST : 1);
export const unitOf = (giver: NebulaGiver) => formOf(giver) === NEBULA_FORM.filled ? reachM(giver) : giver.radiusM;
export const formOf = ({ map, sheet }: NebulaGiver) => map?.form ?? (sheet ? NEBULA_FORM.sheet : NEBULA_FORM.filled);

export function nebulaRows(giver: NebulaGiver, store: NebulaStore, emitterId: number, bits: (word: number) => number): number[] {
  const { map, sheet, stir, centreM, frame, radiusM, phase, groupsWSr } = giver;
  const first = store.at(map?.texels), eddies = store.at(stir), form = formOf(giver), shown = first === undefined ? undefined : map;
  const unitM = unitOf(giver);
  const head = [...centreM, reachM(giver), bits(first ?? 0), bits(form), bits(frame), bits(emitterId)];
  const { grains } = giver, own = shown?.form === NEBULA_FORM.front ? frontRows(shown, bits(eddies ?? 0), eddies !== undefined, phase, radiusM) : form === NEBULA_FORM.sheet ? sheetRows(shown, sheet, bits(eddies ?? 0), phase)
    : filledRows(shown, radiusM / unitM, bits(eddies ?? 0), eddies !== undefined, phase);
  return [
    ...head, unitM, ...own,
    ...groupsWSr.flatMap((group, i) => [...group.map(wattsSr => wattsSr / unitM ** 3), i === 0 && eddies !== undefined ? 1 : 0]),
    ...grains?.depthPerColumn ?? NO_GRAINS, 0, ...grains?.albedo ?? NO_GRAINS, grains?.asymmetryG ?? 0,
  ];
}

const NO_GRAINS = [0, 0, 0];
function frontRows(map: FrontPicture, stir: number, eddies: boolean, phase: readonly number[], radiusM: number) {
  return [map.widest, 1, stir, map.n, 0, 0, eddies ? 1 : 0, ...phase, radiusM / parsecM, ...map.edge, 0];
}

function filledRows(map: NebulaMap | undefined, outer: number, stir: number, eddies: boolean, phase: readonly number[]) {
  const filled = map?.form === NEBULA_FORM.filled ? map : undefined;
  return [
    filled ? filled.rms / filled.reach : PLAIN_RMS, outer, stir,
    filled?.n ?? 0, filled?.m ?? 0, filled?.coarse ? 1 : 0, eddies ? 1 : 0,
    ...phase, 0,
    0, 0, 0, 0,
  ];
}

function sheetRows(map: NebulaMap | undefined, gas: NebulaGiver['sheet'], stir: number, phase: readonly number[]) {
  const sheet = map?.form === NEBULA_FORM.sheet ? map : undefined;
  return [
    sheet?.least ?? SHEET_LEAST, sheet?.most ?? SHEET_MOST, stir,
    sheet?.n ?? 0, gas && gas.shell.kind !== ShellKind.THREADS && gas.shell.kind !== ShellKind.EJECTA ? gas.shell.slope : 0, sheet?.shapeN ?? 0, sheet?.strands ?? 0,
    ...phase, sheet?.behind ?? 0,
    ...gas?.shell.field ?? [0, 0, 1], gas?.shell.along ?? 1,
  ];
}
