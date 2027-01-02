import rayStep from '../../../../core/math/integration/ray-step.wgsl?raw';
import type { Vector3 } from '../../../../core/math/vec';
import { parsecM } from '../../../../core/physics/constants';
import { succeeded } from '../../../../core/result';
import type { FlatFrame, Host } from '../../../../engine/render/frame/hosts';
import type { Channels } from '../../../../engine/render/picture/bands';
import type { BodyShaderPart, LightScene } from '../../../../engine/render/picture/contract';
import { litBodies } from '../../../../engine/render/picture/lit-bodies';
import { contentMark } from '../../../../engine/render/picture/steady-blocks';
import { keptOf, placedRows } from '../../../../engine/render/picture/named-rows';
import cast from '../../../../engine/render/volume/rings/cast.wgsl?raw';
import type { RingedSpace } from '../../../../engine/render/volume/rings/gives';
import type { Answer } from '../../../../universe/address/faces';
import form from '../form.wgsl?raw';
import { SHEET_CONSTANTS } from './rows';
import sheet from './sheet.wgsl?raw';

export const sheetPart: BodyShaderPart = {
  id: 'ring-sheets', space: 'body', hookId: 5, modules: [rayStep, cast, form, SHEET_CONSTANTS, sheet],
  spanFn: 'sheet_span', goFn: 'sheet_go', beginFn: 'sheet_begin', readingFn: 'sheet_reading',
};

function giveLight({ scene }: FlatFrame, picture: LightScene, { wm2PerNmgy }: Channels): Answer<void> {
  for (const [frame, space] of scene.spaces.entries()) {
    const { rings } = space as RingedSpace;
    for (const { address, innerRadii, outerRadii, rows } of rings?.sheets ?? []) {
      const unitM = space.frame.unitPc * parsecM, radius = rings!.radiusM * outerRadii / unitM, kept = keptOf(rows, scene.volumes);
      if (!kept) { picture.comesLate(sheetPart.hookId, { address, what: 'its light', waitsFor: rows.points.map(({ key }) => key) }); continue; }
      picture.add({ kind: 'custom-volume', address, frame, emitterId: 0, hookId: sheetPart.hookId, unitM,
        least: [-radius, -radius, -radius], edge: 2 * radius, params: [rings!.radiusM, innerRadii, outerRadii, 0],
        blocks: [contentMark(rows.points.map(({ key }) => key))], kept, rows: first => placedRows(rows, wm2PerNmgy as Vector3, first) });
    }
  }
  return succeeded(undefined);
}

export function sheetHost(): Host<FlatFrame> {
  return { name: 'volume', needs: ['scene'], volumeShaderParts: () => [sheetPart], wouldLight: litBodies<RingedSpace>(sheetPart.hookId, ({ rings }) => rings?.sheets), expects: ({ ring }) => !!ring, giveLight,
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null };
}
