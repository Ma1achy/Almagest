import type { LightScene } from '../../../../../src/engine/render/picture/contract';
import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import tileRows from '../../../../../src/engine/render/waters/surface/tiles/rows.wgsl?raw';
import { evenCode, findCode, findWords } from '../../../../../src/engine/render/waters/surface/find.gpu';
import { WATER_FOUND_ROWS } from '../../../../../src/engine/render/waters/surface/found';
import { LACE_KEY, seenKey } from '../../../../../src/engine/render/waters/part';
import { waterRows } from '../../../../../src/engine/render/debug-picture/scene';
import { drawNative } from '../../../helpers/native';
import { shoreGrainTile } from '../../../../../src/makers/land/waters/shore/grain';
import freeTurns from './free-turns.wgsl?raw';
import grainRows from './grain-rows.wgsl?raw';
import { shoreNetLevels } from '../../../../../src/makers/land/waters/shore/net';
import netRows from './net-rows.wgsl?raw';

// the shader of the lines and marks around it, which the native stand-in cannot read, is left out
const nets = Float32Array.from(shoreNetLevels().flatMap(level => [...level]), x => x / 255), grains = Float32Array.from(shoreGrainTile(), x => x / 127);
const nativeOf = (code: string) => code.slice(0, code.indexOf('override nearM')) + code.slice(code.indexOf(waterRows.wgsl()));
const native = nativeOf(findCode(tileRows, grainRows, netRows, freeTurns)), even = nativeOf(evenCode(grainRows, netRows));

export function findWater(scene: LightScene, view: FlatView, edit = (code: string) => code, rise: number | 'even' = 1, turns: readonly { readonly stretch: number; readonly claims: number }[] = [{ stretch: 20, claims: 0 }]) {
  const { width, height } = scene.view;
  for (const volume of scene.customVolumes) {
    const { frame, blocks } = volume, seen = volume.kept?.find(({ key }) => key === seenKey(frame));
    if (!blocks || !seen) continue;
    const from = new Map<string, number>(), all: Float32Array[] = [];
    let floats = 0;
    const lay = ({ key, data }: { key: string; data: Float32Array }) => {
      from.set(key, floats / 4);
      all.push(data);
      floats += data.length;
    };
    for (const block of [...blocks, ...volume.kept!.filter(block => block !== seen)]) lay(block);
    lay({ key: seen.key, data: new Float32Array(4 * WATER_FOUND_ROWS * width * height) });
    lay(volume.rows!(key => from.get(key)));
    const none = new Float32Array(4), words = new Uint32Array(20);
    let store = new Float32Array(floats), at = 0;
    for (const data of all) { store.set(data, at); at += data.length; }
    for (const turn of turns) {
      words.set(findWords({ ...turn, calls: 0, width, rowStart: 0, rowCount: height, left: 0, wide: width, frame, view: frame, triangles: volume.params![3]!, laced: from.has(LACE_KEY), rise: rise === 'even' ? 0 : rise }, key => from.get(key)!));
      store = Float32Array.from(drawNative(edit(rise === 'even' ? even : native), [view.rows.floats, none, none, none, words, scene.surfaceHits!.data, store, grains, nets], [width, height], 2, 6));
    }
    Object.assign(seen, { data: store.slice(4 * from.get(seen.key)!, 4 * (from.get(seen.key)! + WATER_FOUND_ROWS * width * height)) });
  }
}
