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
import { LONG_OCTAVES, OCTAVES } from '../../../makers/land/sea/octaves';
import { waterRows, type FlatScene } from '../debug-picture/scene';
import type { LightScene, BodyShaderPart } from '../picture/contract';
import { airPart } from '../volume/air/part';
import froth from './foam/froth.wgsl?raw';
import surface from './surface/shade.wgsl?raw';
import waves from './surface/waves.wgsl?raw';
import tileRows from './surface/tiles/rows.wgsl?raw';
import corner from './surface/corner.wgsl?raw';
import cornerRow from './surface/corner-row.wgsl?raw';
import { CORNERS_KEY } from './plain';
import plain from './surface/plain.wgsl?raw';
import arc from './surface/arc.wgsl?raw';
import levelUp from './surface/level-up.wgsl?raw';
import found from './surface/found.wgsl?raw';
import { WATER_FOUND_ROWS } from './surface/found';
import { needsSearch } from './surface/search-need';
import { len } from '../../../core/math/vec';
import { SHORE_ROWS } from '../../../makers/land/waters/shore/solve';
import { KNOT_M, KNOTS } from '../../../makers/land/waters/shore/known';
import { SHORE_HEAD_FLOATS, SHORE_KNOWN, SHORES, shoreKey, shoresKey, shoreWavesKey } from './shores';
import column from './column.wgsl?raw';

export const seaWords = (places: string) => `const SEA_OCTAVES = ${OCTAVES}u;\nconst SEA_LONG = ${LONG_OCTAVES}u;\nconst SEA_PLACES = ${places};`;

export const foundWords = `const WATER_FOUND_ROWS = ${WATER_FOUND_ROWS}u;`;
export const shoreWords = `const SHORE_ROWS = ${SHORE_ROWS}u;\nconst SHORE_HEAD = ${SHORE_HEAD_FLOATS / 4}u;\nconst SHORE_KNOTS = ${KNOTS};\nconst SHORE_KNOT_M = ${KNOT_M}.0;`;

const water = { space: 'body', hookId: 3, spanFn: 'waterSpan', goFn: 'waterGo', beginFn: 'waterBegin', readingFn: 'waterReading' } as const;
const under = (air: readonly string[]) => [...air, grains, focus, erf, harmonic, glitter, attenuation, froth, surface, waves, tileRows, waterRows.wgsl(), arc, levelUp, cornerRow, corner, plain, foundWords, found,
  `const WATER_AIR_HOOK = ${airPart.hookId}u;\nconst BUBBLE_ROWS = ${BUBBLE_ROWS}u;\n${seaWords('CUSTOM_VOLS')}`, column];
export const waterPart = { ...water, id: 'waters', modules: under(airPart.modules),
  steamy: { ...water, id: 'waters with steam', modules: under(airPart.steamy.modules) },
  cloudless: { ...water, id: 'waters without clouds', modules: under(airPart.cloudless.modules) } } satisfies BodyShaderPart;

export const wavesKey = (frame: number) => 'waters/waves/' + frame;
export const seenKey = (frame: number) => 'waters/seen/' + frame;
export const placesKey = (frame: number) => 'waters/places/' + frame;
export const LACE_KEY = 'waters/lace';
export const FALL_KEY = 'waters/fall';
const NOTHING = new Float32Array(0);
// source: column.wgsl, no place among the rows lies under nought
const NOT_SEARCHED = -1;

export const waterFrames = ({ water }: Pick<FlatScene, 'water'>): ReadonlySet<number> =>
  new Set(Array.from({ length: water.count }, (_, i) => water.words[i * water.stride + waterRows.float('low') + 3]!));

export const waterOf = (id: string) => id + '>water';

export function waterVolumes({ water, waves, spaces, volumes }: FlatScene, picture: LightScene, revision: { readonly corners: number; readonly modes: number; readonly given: number }, view?: Pick<FlatView, 'eye'>): Answer<ReadonlySet<number>> {
  const immersed = new Map<number, Immersion>();
  const radii = new Map<number, number>(), longest = new Map<number, number>(), searched = new Set<number>();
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
    longest.set(frame, Math.max(longest.get(frame) ?? 0, water.floats[start + waterRows.float('boundary') + 3]!));
  }
  const laceMap = volumes.get(LACE_KEY);
  const blocks = [
    { key: CORNERS_KEY, revision: revision.corners, data: water.floats.subarray(0, water.count * water.stride) },
    { key: 'waters/modes', revision: revision.modes, data: waves.floats.subarray(0, waves.count * waves.stride) },
  ];
  for (const [frame, radiusM] of radii) {
    const { id, unitPc } = spaces[frame]!.frame;
    const unitM = unitPc * parsecM;
    const shores = volumes.get(shoresKey(frame)), solved = Array.from({ length: 2 * SHORES }, (_, i) => shores && volumes.get((i < SHORES ? shoreKey : shoreWavesKey)(frame, i % SHORES))).filter(block => block !== undefined);
    const radius = radiusM / unitM, tiles = volumes.get(wavesKey(frame));
    if (!tiles) { picture.comesLate(waterPart.hookId, { address: waterOf(id), what: 'waves', waitsFor: [wavesKey(frame)] }); continue; }
    const isSearched = !view || needsSearch({ altitudeM: len(view.eye(frame)) - radiusM, longestM: longest.get(frame)!, focalPx: picture.view.focalPx, hasShore: !!shores });
    if (isSearched) searched.add(frame);
    picture.add({
      kind: 'custom-volume', address: waterOf(id), frame, hookId: waterPart.hookId, unitM,
      bySurface: true,
      least: [-radius, -radius, -radius], edge: 2 * radius, blocks: [...blocks, tiles],
      kept: [...isSearched ? [{ key: seenKey(frame), revision: 1, room: WATER_FOUND_ROWS * picture.view.width * picture.view.height, data: NOTHING }] : [], ...laceMap ? [laceMap] : [], ...solved],
      rows(firstOf) {
        const head = shores?.data ?? NOTHING, data = new Float32Array(4 + head.length);
        data.set([isSearched ? firstOf(seenKey(frame))! : NOT_SEARCHED, head.length / SHORE_HEAD_FLOATS, volumes.get(FALL_KEY)?.data[0] ?? 0]);
        data.set(head, 4);
        for (let at = 4; at < data.length; at += SHORE_HEAD_FLOATS) {
          data[at + 3] = firstOf(shoreKey(frame, data[at + 3]!))!;
          data[at + SHORE_KNOWN] = firstOf(shoreWavesKey(frame, data[at + SHORE_KNOWN]!))!;
        }
        return { key: placesKey(frame), revision: revision.given, data };
      },
      more: immersed.get(frame),
      params: [...picture.channels.wm2PerNmgy, water.count / 3],
    });
  }
  return succeeded(searched);
}
