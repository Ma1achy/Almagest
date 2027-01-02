import rayStep from '../../../../core/math/integration/ray-step.wgsl?raw';
import type { Vector3 } from '../../../../core/math/vec';
import { parsecM } from '../../../../core/physics/constants';
import { succeeded } from '../../../../core/result';
import type { FlatSpace } from '../../../../engine/render/debug-picture/scene';
import type { FlatFrame, Host } from '../../../../engine/render/frame/hosts';
import type { Channels } from '../../../../engine/render/picture/bands';
import type { BodyShaderPart, LightScene } from '../../../../engine/render/picture/contract';
import { litBodies } from '../../../../engine/render/picture/lit-bodies';
import { keptOf, placedRows, type NamedRows } from '../../../../engine/render/picture/named-rows';
import { contentMark } from '../../../../engine/render/picture/steady-blocks';
import type { Answer } from '../../../../universe/address/faces';
import stored from '../stored.wgsl?raw';
import { BRICK_CONSTANTS } from './bricks';
import outflow from './outflow.wgsl?raw';
import { OUTFLOW_CONSTANTS } from './rows';

export interface FlowSpace extends FlatSpace {
  outflows?: { readonly address: string; readonly centre: Vector3; readonly halfUnits: number; readonly rows: NamedRows }[];
}

export const outflowPart: BodyShaderPart = {
  id: 'outflows', space: 'body', hookId: 9, modules: [rayStep, stored, BRICK_CONSTANTS, OUTFLOW_CONSTANTS, outflow],
  spanFn: 'outflow_span', goFn: 'outflow_go', beginFn: 'outflow_begin', readingFn: 'outflow_reading',
};

function giveLight({ scene }: FlatFrame, picture: LightScene, { wm2PerNmgy }: Channels): Answer<void> {
  for (const [frame, space] of scene.spaces.entries()) for (const { address, centre, halfUnits, rows } of (space as FlowSpace).outflows ?? []) {
    const kept = keptOf(rows, scene.volumes);
    if (!kept) { picture.comesLate(outflowPart.hookId, { address, what: 'its light', waitsFor: rows.points.map(({ key }) => key) }); continue; }
    picture.add({ kind: 'custom-volume', address, frame, emitterId: 0, hookId: outflowPart.hookId, unitM: space.frame.unitPc * parsecM,
      least: centre.map(x => x - halfUnits) as Vector3, edge: 2 * halfUnits, params: [0, 0, 0, 0],
      blocks: [contentMark(rows.points.map(({ key }) => key))], kept, rows: first => placedRows(rows, wm2PerNmgy as Vector3, first) });
  }
  return succeeded(undefined);
}

export function outflowHost(): Host<FlatFrame> {
  return { name: 'volume', needs: ['scene'], volumeShaderParts: () => [outflowPart], wouldLight: litBodies<FlowSpace>(outflowPart.hookId, ({ outflows }) => outflows), giveLight,
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null };
}
