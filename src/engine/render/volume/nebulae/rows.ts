import { broken } from '../../../../core/result';
import { parsecCm } from '../../../../core/physics/constants';
import { TAU_PER_H } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/map-parts';
import { ShellKind } from '../../../../makers/cosmos/galaxy/physics/remnant/shells';
import { KMS_MYR } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/stir';
import type { VolumeBlock } from '../../picture/volume-store';
import { GalaxyColour } from '../galaxies/layout';
import { NEBULA_FORM, type DrawnNebula, type DrawnNebulae, type NebulaShape } from './contract';
import { CLOUD_KEEPS, CloudHead, NebulaRow } from './layout';
import { reachOf, SHEET_LEAST, SHEET_MOST } from './reach';
import type { MadeMap } from './maps.gpu';

// source: makers/cosmos/galaxy/physics/dust/gas/grid/map-parts.ts, depth at V of one hydrogen atom a square centimetre
const DEPTH_PER_H = TAU_PER_H / parsecCm;
const TEXELS_A_ROW = 2;
const LEAST_HELD = 0.02;
const NOTHING_TAKEN = new Float32Array(CLOUD_KEEPS).fill(1);

export interface NebulaPlaces { first(key: string): number | undefined; sheet(address: string): MadeMap | undefined; comes?(address: string): boolean }

interface Laid { readonly unit: number; readonly least: number; readonly most: number; readonly shape: readonly number[]; readonly own: readonly number[]; readonly behind: number }

function laid({ shape: known, sheet, filled, radius }: DrawnNebula, made?: MadeMap): Laid {
  const shape: NebulaShape | undefined = known ?? made?.shape;
  if (shape?.form === NEBULA_FORM.front) return { unit: radius, least: shape.widest, most: 1, shape: [shape.n, ...[shape.clouds?.peakCm3 ?? 0, shape.clouds?.giantCm3 ?? 0, shape.thinCm3].map(n => n * parsecCm * shape.meanPc)], own: [...shape.edge, KMS_MYR * shape.ageMyr * shape.eddyKmS], behind: shape.craftedAt };
  if (filled) return { unit: radius * filled.reach, least: 0, most: 1 / filled.reach,
    shape: shape?.form === NEBULA_FORM.filled ? [shape.n, shape.m, filled.globules.count, 0] : [0, 0, 0, 0], own: [filled.hot, filled.nitrogen, 0, 0], behind: 0 };
  if (shape?.form === NEBULA_FORM.filled) return broken('A ball of gas is drawn without its gas');
  const shell = sheet?.shell, folds = shell && shell.kind !== ShellKind.THREADS && shell.kind !== ShellKind.EJECTA ? shell.slope : 0;
  return { unit: radius, least: shape?.least ?? SHEET_LEAST, most: shape?.most ?? SHEET_MOST,
    shape: [shape?.n ?? 0, folds, shape?.shapeN ?? 0, shape?.strands ?? 0], own: [...shell?.field ?? [0, 0, 1], shell?.along ?? 1], behind: shape?.behind ?? 0 };
}

const placed = (at: readonly number[] = [0, 0, 0], sigma = 0, unitPc = 1) => ({ x: at[0]! / unitPc, y: at[1]! / unitPc, z: at[2]! / unitPc, sigma: sigma / unitPc });

export function nebulaRows({ list, stir }: DrawnNebulae, colour: Float32Array, perArea: number, places: NebulaPlaces): Float32Array {
  const rows = new Float32Array(4 * NebulaRow.rows * list.length), stirred = stir === undefined ? undefined : places.first(stir);
  const albedo = GalaxyColour.float('albedo'), phase = GalaxyColour.float('phase'), asymmetry = (colour[phase]! + colour[phase + 1]! + colour[phase + 2]!) / 3;
  list.forEach((nebula, i) => {
    const { at, radius, groupsW, dustToGas, share = 1, sheet, filled, map } = nebula, made = sheet || filled ? places.sheet(nebula.address) : undefined;
    const first = places.first(made?.block.key ?? map ?? ''), shape = nebula.shape ?? made?.shape, missing = first === undefined && (!sheet && !filled || !!places.comes?.(nebula.address));
    const { unit, least, most, behind, own, shape: held } = laid(nebula, first === undefined ? undefined : made), perVolume = share * perArea / unit ** 3;
    const clouds = shape?.form === NEBULA_FORM.front ? shape.clouds : undefined, groups = new Float32Array(4 * groupsW.length), depth = share * DEPTH_PER_H * dustToGas;
    // source: OURS, the census counts the light of every photon that ionises, so gas that catches a part of them holds the whole of it
    const caught = shape?.form === NEBULA_FORM.front ? Math.max(LEAST_HELD, shape.holds) : 1;
    // source: shaders/filled-build.wgsl fb_whole; the last lines of a ball are its helium, given for as much of it as of hydrogen
    const inMap = shape?.form === NEBULA_FORM.filled ? [shape.whole[0], shape.whole[1], shape.whole[2], shape.whole[1]] : filled ? [1, 1, 1, Infinity] : [caught, caught, caught, caught];
    groupsW.forEach((watts, group) => watts.forEach((w, c) => { groups[4 * group + c] = w * perVolume / (inMap[group] ?? 1); }));
    NebulaRow.write({
      groups,
      place: { x: at[0], y: at[1], z: at[2], reach: missing ? 0 : filled ? radius * filled.reach : radius * (shape ? reachOf(shape) : 1) },
      what: { map: TEXELS_A_ROW * (first ?? 0), form: shape?.form ?? (filled ? NEBULA_FORM.filled : NEBULA_FORM.sheet), stir: TEXELS_A_ROW * (stirred ?? 0), eddies: stirred === undefined ? 0 : shape?.form === NEBULA_FORM.front ? shape.eddyKmS : 1 },
      size: { unit, least, most, radiusPc: nebula.radiusPc },
      shape: { n: held[0]!, second: held[1]!, third: held[2]!, fourth: held[3]! },
      own: { x: own[0]!, y: own[1]!, z: own[2]!, along: own[3]! },
      cloud: placed(clouds?.atPc, clouds?.sigmaPc, nebula.radiusPc),
      giant: { ...placed(clouds?.giantAtPc, 0, nebula.radiusPc), wide: (clouds?.widePc ?? 0) / nebula.radiusPc },
      more: { phaseX: nebula.phase[0], phaseY: nebula.phase[1], phaseZ: nebula.phase[2], behind },
      grains: { r: colour[0]! * depth, g: colour[1]! * depth, b: colour[2]! * depth },
      scatters: { r: colour[albedo]!, g: colour[albedo + 1]!, b: colour[albedo + 2]!, asymmetry },
    }, rows.subarray(4 * NebulaRow.rows * i, 4 * NebulaRow.rows * (i + 1)));
  });
  return rows;
}

export function nebulaBlock(key: string, revision: number, drawn: DrawnNebulae, colour: VolumeBlock, perArea: number, places: NebulaPlaces): VolumeBlock {
  const rows = nebulaRows(drawn, colour.data, perArea, places), { clouds } = drawn, first = CloudHead.rows + rows.length / 4;
  const data = new Float32Array(4 * first + (clouds?.rows.length ?? 0));
  CloudHead.write({ counts: { nebulae: drawn.list.length, first, reach: clouds?.reach ?? 0 }, keeps: clouds?.keeps ?? NOTHING_TAKEN }, data);
  data.set(rows, 4 * CloudHead.rows);
  if (clouds) data.set(clouds.rows, 4 * first);
  return { key: key + '/nebulae', revision, data };
}
