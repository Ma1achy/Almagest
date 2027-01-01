import radiationRatio from '../../../../core/physics/light/emission/ratio.wgsl?raw';
import crowded from '../../../../core/math/geometry/crowded.wgsl?raw';
import erf from '../../../../core/math/integration/erf.wgsl?raw';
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
import { boiledPart, giveFronts } from '../boiled/part';
import disc from './disc.wgsl?raw';
import { HOLLOW, NEAR_AU } from './winds';

const WIND_CONSTANTS = Object.entries({ ...HOLLOW, near: NEAR_AU }).map(([name, value]) => `const BIRTH_WIND_${name.toUpperCase()}: f32 = ${value.toFixed(4)};`).join('\n');

export interface DiscSpace extends FlatSpace {
  boiledFronts?: { readonly address: string; readonly centre: Vector3; readonly halfUnits: number; readonly rows: NamedRows }[];
  birthDiscs?: { readonly address: string; readonly centre: Vector3; readonly halfUnits: number; readonly rows: NamedRows }[];
}

export const birthPart: BodyShaderPart = {
  id: 'birth-discs', space: 'body', hookId: 8, modules: [rayStep, erf, crowded, radiationRatio, WIND_CONSTANTS, disc],
  spanFn: 'birth_span', goFn: 'birth_go', beginFn: 'birth_begin', readingFn: 'birth_reading',
};

function giveLight({ scene }: FlatFrame, picture: LightScene, { wm2PerNmgy }: Channels): Answer<void> {
  for (const [frame, space] of scene.spaces.entries()) for (const { address, centre, halfUnits, rows } of (space as DiscSpace).birthDiscs ?? []) {
    const kept = keptOf(rows, scene.volumes);
    if (!kept) { picture.comesLate(birthPart.hookId, { address, what: 'its dust', waitsFor: rows.points.map(({ key }) => key) }); continue; }
    picture.add({ kind: 'custom-volume', address, frame, emitterId: 0, hookId: birthPart.hookId, unitM: space.frame.unitPc * parsecM,
      least: centre.map(x => x - halfUnits) as Vector3, edge: 2 * halfUnits, params: [0, 0, 0, 0],
      blocks: [contentMark(rows.points.map(({ key }) => key))], kept, rows: first => placedRows(rows, wm2PerNmgy as Vector3, first) });
  }
  giveFronts(scene.spaces, picture, wm2PerNmgy as Vector3);
  return succeeded(undefined);
}

const discs = litBodies<DiscSpace>(birthPart.hookId, ({ birthDiscs }) => birthDiscs), fronts = litBodies<DiscSpace>(boiledPart.hookId, ({ boiledFronts }) => boiledFronts);

export function birthHost(): Host<FlatFrame> {
  return { name: 'volume', needs: ['scene'], volumeShaderParts: () => [birthPart, boiledPart], wouldLight: frame => [...discs(frame), ...fronts(frame)], giveLight,
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null };
}
