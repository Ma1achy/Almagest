import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene, waterRows } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { createSurfaceHitGrid, LightScene, writeSurfaceHit } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import { wavesKey, waterVolumes } from '../../../../../src/engine/render/waters/part';
import { SHORE_HEAD_FLOATS, shoreKey, shoresKey } from '../../../../../src/engine/render/waters/shores';
import { answer, seaCore } from '../../../../../src/makers/land/sea/core';
import { valueOf } from '../../../names/value';
import { smallSea } from './sea';
import { waterVertex, waveTable } from '../../../helpers/water';

// source: coast/shots.rs strand, whose seed is 4; land_surf answers 29 numbers a node
const NODES = 160, GIVEN = 29, SEED = 4, R = 1e5;
export const width = 64, height = 48;
export interface Coast { readonly shores: number; readonly upM: number; readonly windMS: number; readonly seconds: number; readonly raised?: boolean; readonly isSeen?: boolean }

export async function strand() {
  await seaCore.soon();
  const [land, solved] = seaCore.ask(core => { core.land(0, NODES); const land = answer(core); core.land_map(); return [land, answer(core)]; });
  const [, middleX, middleY, halfM, heightM, periodS, way] = land as unknown as number[], rows = new Float32Array(32 * NODES * NODES);
  for (let i = 0; i < NODES * NODES; i++) rows.set(solved.subarray(GIVEN * i, GIVEN * (i + 1)), 32 * i);
  return ({ shores, upM, windMS, seconds, raised, isSeen }: Coast) => {
    const scene = new LightScene({ width, height, focalPx: 400 }, visibleBands, valueOf(channelsOf(visibleBands))), flat = new FlatScene();
    const grid = scene.surfaceHits = createSurfaceHitGrid(width, height);
    const body = flat.space(childFrame(universeFrame(), { id: 'water', kind: 'body', unitPc: PC_PER_KM / 1000 })), words = new Float32Array(waterRows.rows * 4);
    waterRows.writeSome({ location: [0, 0, 0, 5], sun: [0.6, 0, -0.8, 0], beam: [1, 1, 1, 0.1], sky: [1, 1, 1, 0.2], spectrum: [0.01, 0, 0, 0], foam: [0.2, 0.1, 0.1, 0.1] }, words);
    const side = halfM!, corners = [[-side, -side, -R], [3 * side, -side, -R], [-side, 3 * side, -R]] as [number, number, number][], { drives, tiles } = smallSea(windMS, corners, R);
    flat.volumes.hold({ key: wavesKey(body), revision: 1, data: tiles });
    corners.forEach((corner, i) => { waterRows.writeSome({ location: [waveTable(flat, drives[i]!.rows), 0, 0, 5], sun: [0.6, 0, -0.8, raised ? 0.5 : 0], boundary: [0.00465, 1, R, windMS ? drives[i]!.longestM : 50] }, words); waterVertex(flat, body, corner, words.subarray(8)); });
    for (let s = 0; s < shores; s++) flat.volumes.hold({ key: shoreKey(body, s), revision: 1, data: rows });
    const head = new Float32Array(SHORE_HEAD_FLOATS * shores);
    for (let s = 0; s < shores; s++) head.set([30 * s, 0, -R, s, 0, 0, 0, halfM!, 1, 0, 0, heightM!, 0, 1, 0, periodS!, Math.cos(way!), Math.sin(way!), 9.81, SEED, (seconds / periodS!) % 1, Math.floor(seconds / periodS!), seconds, NODES, middleX!, middleY!, R, 0], SHORE_HEAD_FLOATS * s);
    if (shores) flat.volumes.hold({ key: shoresKey(body), revision: 1, data: head });
    const eyeX = -0.3 * side;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x, u = (0.05 + 0.5 * x / width), v = (0.05 + 0.4 * y / height);
      const px = -side + 4 * side * u, py = -side + 4 * side * v, away = Math.hypot(px - eyeX, py, upM);
      writeSurfaceHit(grid, x, y, { distanceM: [0.0001, away * 0.97, away * 1.01, away + 30][(x + y) % 4]!, emitterId: 13, emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [1, 1, 1], transmission: [0, 0, 0] });
      if ((x + y) % 4 === 0) grid.data[20 * i] = 0;
      grid.data[20 * i + 11] = u; grid.data[20 * i + 15] = v; grid.data[20 * i + 19] = -1;
    }
    valueOf(waterVolumes(flat, scene, { corners: 1, modes: 1, given: 1 }, isSeen ? { eye: () => [eyeX, 0, -R - upM] } : undefined));
    const view = new FlatView(); view.rows.next(); view.rows.floats.set(defaultViewRows(scene.view)); view.rows.floats.set([eyeX, 0, -R - upM]);
    return { scene, view };
  };
}
