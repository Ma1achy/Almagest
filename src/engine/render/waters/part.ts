import erf from '../../../core/math/integration/erf.wgsl?raw';
import type { FlatView } from '../debug-picture/view';
import { immersion, type Immersion } from './immersion';
import { parsecM } from '../../../core/physics/constants';
import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import grains from '../clear/grains.wgsl?raw';
import focus from '../clear/focus.wgsl?raw';
import harmonic from '../clear/harmonic.wgsl?raw';
import glitter from '../clear/glitter.wgsl?raw';
import attenuation from '../clear/attenuation.wgsl?raw';
import { BUBBLE_ROWS } from '../../../makers/land/waters/light/bubbles';
import { RIPPLE_BANDS } from '../../../makers/land/sea/ripples';
import { waterRows, type FlatScene } from '../debug-picture/scene';
import type { LightScene, BodyShaderPart } from '../picture/contract';
import { airPart } from '../volume/air/part';
import lace from './foam/lace.wgsl?raw';
import laceStore from './foam/store.wgsl?raw';
import froth from './foam/froth.wgsl?raw';
import surface from './surface/shade.wgsl?raw';
import waves from './surface/waves.wgsl?raw';
import ripples from './surface/ripples.wgsl?raw';
import column from './column.wgsl?raw';

const water = { space: 'body', hookId: 3, spanFn: 'waterSpan', goFn: 'waterGo', beginFn: 'waterBegin', readingFn: 'waterReading' } as const;
const under = (air: readonly string[]) => [...air, grains, focus, erf, harmonic, glitter, attenuation, laceStore, lace, froth, surface, waves, ripples, waterRows.wgsl(),
  `const WATER_AIR_HOOK = ${airPart.hookId}u;\nconst BUBBLE_ROWS = ${BUBBLE_ROWS}u;\nconst RIPPLE_BANDS = ${RIPPLE_BANDS}u;`, column];
export const waterPart = { ...water, id: 'waters', modules: under(airPart.modules),
  steamy: { ...water, id: 'waters with steam', modules: under(airPart.steamy.modules) },
  cloudless: { ...water, id: 'waters without clouds', modules: under(airPart.cloudless.modules) } } satisfies BodyShaderPart;

export const ripplesKey = (frame: number) => 'waters/ripples/' + frame;

export function waterVolumes({ water, waves, spaces, volumes }: FlatScene, picture: LightScene, revision: { readonly corners: number; readonly modes: number }, view?: Pick<FlatView, 'eye'>): Answer<void> {
  const immersed = new Map<number, Immersion>();
  const radii = new Map<number, number>();
  for (let i = 0; i < water.count; i++) {
    const start = i * water.stride;
    const frame = water.words[start + waterRows.float('low') + 3]!;
    const radiusM = water.floats[start + waterRows.float('boundary') + 2]!;
    if (!spaces[frame] || !(radiusM > 0)) return failed({ kind: 'outside-law', law: 'waters', says: 'Supply the body frame and water radius in metres' });
    if (view && i % 3 === 0) {
      const crossing = immersion(water, start, view.eye(frame));
      if (crossing && (immersed.get(frame)?.[3] ?? 0) < crossing[3]) immersed.set(frame, crossing);
    }
    radii.set(frame, Math.max(radii.get(frame) ?? 0, radiusM));
  }
  const laceMap = volumes.get('waters/lace');
  const blocks = [
    { key: 'waters/corners', revision: revision.corners, data: water.floats.subarray(0, water.count * water.stride) },
    { key: 'waters/modes', revision: revision.modes, data: waves.floats.subarray(0, waves.count * waves.stride) },
  ];
  for (const [frame, radiusM] of radii) {
    const { id, unitPc } = spaces[frame]!.frame;
    const unitM = unitPc * parsecM;
    const radius = radiusM / unitM, shortWaves = volumes.get(ripplesKey(frame));
    if (!shortWaves) return failed({ kind: 'part-not-in-yet', what: 'Short waves' });
    picture.add({
      kind: 'custom-volume', address: id + '>water', frame, hookId: waterPart.hookId, unitM,
      bySurface: true, least: [-radius, -radius, -radius], edge: 2 * radius, blocks: [...blocks, shortWaves, ...laceMap ? [laceMap] : []],
      more: immersed.get(frame),
      params: [...picture.channels.wm2PerNmgy, water.count / (laceMap ? 3 : -3)],
    });
  }
  return succeeded(undefined);
}
