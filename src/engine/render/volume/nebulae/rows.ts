import { parsecCm } from '../../../../core/physics/constants';
import { TAU_PER_H } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/map-parts';
import { ShellKind } from '../../../../makers/cosmos/galaxy/physics/remnant/shells';
import type { VolumeBlock } from '../../picture/volume-store';
import { GalaxyColour } from '../galaxies/layout';
import { NEBULA_FORM, type DrawnNebula, type DrawnNebulae, type NebulaShape } from './contract';
import { NebulaRow } from './layout';
import { reachOf, SHEET_LEAST, SHEET_MOST } from './reach';
import type { MadeSheet } from './sheet.gpu';

// source: makers/cosmos/galaxy/physics/dust/gas/grid/map-parts.ts, depth at V of one hydrogen atom a square centimetre
const DEPTH_PER_H = TAU_PER_H / parsecCm;
const TEXELS_A_ROW = 2;
const LEAST_HELD = 0.02;
const GLOWING = 4;

export interface NebulaPlaces { first(key: string): number | undefined; sheet(address: string): MadeSheet | undefined }

interface Laid { readonly unit: number; readonly least: number; readonly most: number; readonly shape: readonly number[]; readonly own: readonly number[]; readonly behind: number }

function laid({ shape: known, sheet, radius }: DrawnNebula, made?: MadeSheet): Laid {
  const shape: NebulaShape | undefined = known ?? made?.shape;
  if (shape?.form === NEBULA_FORM.front) return { unit: radius, least: shape.widest, most: 1, shape: [shape.n, 0, 0, 0], own: [...shape.edge, 0], behind: 0 };
  if (shape?.form === NEBULA_FORM.filled) return { unit: radius * shape.reach, least: shape.rms / shape.reach, most: 1 / shape.reach,
    shape: [shape.n, shape.m, shape.coarse ? 1 : 0, 0], own: [0, 0, 0, 0], behind: 0 };
  const shell = sheet?.shell, folds = shell && shell.kind !== ShellKind.THREADS && shell.kind !== ShellKind.EJECTA ? shell.slope : 0;
  return { unit: radius, least: shape?.least ?? SHEET_LEAST, most: shape?.most ?? SHEET_MOST,
    shape: [shape?.n ?? 0, folds, shape?.shapeN ?? 0, shape?.strands ?? 0], own: [...shell?.field ?? [0, 0, 1], shell?.along ?? 1], behind: shape?.behind ?? 0 };
}

export function nebulaRows({ list, stir }: DrawnNebulae, colour: Float32Array, perArea: number, places: NebulaPlaces): Float32Array {
  const rows = new Float32Array(4 * NebulaRow.rows * list.length), stirred = stir === undefined ? undefined : places.first(stir);
  const albedo = GalaxyColour.float('albedo'), phase = GalaxyColour.float('phase'), asymmetry = (colour[phase]! + colour[phase + 1]! + colour[phase + 2]!) / 3;
  list.forEach((nebula, i) => {
    const { at, radius, groupsW, dustToGas, sheet, map } = nebula, made = sheet && places.sheet(nebula.address);
    const first = places.first(made?.block.key ?? map ?? ''), shape = nebula.shape ?? made?.shape, missing = first === undefined && !sheet;
    const { unit, least, most, behind, own, shape: held } = laid(nebula, first === undefined ? undefined : made), perVolume = perArea / unit ** 3;
    const groups = new Float32Array(4 * groupsW.length), depth = DEPTH_PER_H * dustToGas;
    // source: OURS, the census counts the light of every photon that ionises, so gas that catches a part of them holds the whole of it
    const caught = shape?.form === NEBULA_FORM.front ? Math.max(LEAST_HELD, shape.holds) : 1;
    groupsW.forEach((watts, group) => watts.forEach((w, c) => { groups[4 * group + c] = w * perVolume / (group < GLOWING ? caught : 1); }));
    NebulaRow.write({
      groups,
      place: { x: at[0], y: at[1], z: at[2], reach: missing ? 0 : radius * (shape ? reachOf(shape) : 1) },
      what: { map: TEXELS_A_ROW * (first ?? 0), form: shape?.form ?? NEBULA_FORM.sheet, stir: TEXELS_A_ROW * (stirred ?? 0), eddies: stirred === undefined ? 0 : 1 },
      size: { unit, least, most, radiusPc: nebula.radiusPc },
      shape: { n: held[0]!, second: held[1]!, third: held[2]!, fourth: held[3]! },
      own: { x: own[0]!, y: own[1]!, z: own[2]!, along: own[3]! },
      more: { phaseX: nebula.phase[0], phaseY: nebula.phase[1], phaseZ: nebula.phase[2], behind },
      grains: { r: colour[0]! * depth, g: colour[1]! * depth, b: colour[2]! * depth },
      scatters: { r: colour[albedo]!, g: colour[albedo + 1]!, b: colour[albedo + 2]!, asymmetry },
    }, rows.subarray(4 * NebulaRow.rows * i, 4 * NebulaRow.rows * (i + 1)));
  });
  return rows;
}

export function nebulaBlock(key: string, revision: number, drawn: DrawnNebulae, colour: VolumeBlock, perArea: number, places: NebulaPlaces): VolumeBlock {
  return { key: key + '/nebulae', revision, data: nebulaRows(drawn, colour.data, perArea, places) };
}
