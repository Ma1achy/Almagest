import { valueOf } from '../../names/value';
import { recovery } from '../../../../src/app/storage/recovery';
import { expect, it, vi } from 'vitest';
import { defaultCamera, type CameraState } from '../../../../src/engine/render/camera/flight/state';
import { FlatView } from '../../../../src/engine/render/debug-picture/view';
import { positionAt } from '../../../../src/core/physics/frames/coordinates';
import type { TileAnswer } from '../../../../src/engine/simulate/web/work';
import { WebTree } from '../../../../src/engine/render/web/tree';
import { webMarkAddress } from '../../../../src/engine/render/web/mark-address';
import { openAddress } from '../../../../src/session/workers/address';
import { OpenGalaxies } from '../../../../src/session/galaxy/galaxies';
import { galaxyAt } from '../../../../src/session/inquiry/galaxy';
import { BareSelection } from '../../../../src/session/selection';
import { BareSession } from '../../../../src/session/index';
import { showOverlay } from '../../../../src/session/views/overlays.dev';
import { EndlessWeb } from '../../../../src/session/web/stream';
import { awayMpc } from '../../../../src/session/web/reach';
import { OpenUniverse } from '../../../../src/session/world';
import { addressRow, keyOf } from '../../../../src/universe/rows';
import { markPositions } from '../../../../src/engine/render/debug-picture/mark-positions.dev';

const destination = { at: null, seed: 1 };

it('projects neighbours of the opening galaxy on the very first frame, before more tiles arrive', async () => {
  const { opened, sky, root, near } = valueOf(await openAddress(destination));
  const session = new BareSession({} as HTMLCanvasElement, destination, () => {}, recovery(undefined));
  const tree = new WebTree();
  tree.addTile(near.key, near.rows);
  const { camera, debug } = session, { frames, address } = opened;
  valueOf(showOverlay(session, 'galaxy-marks'));
  Object.assign(camera, { width: 1280, height: 800 });
  const count = async (camera: CameraState) => {
    const web = { tree, space: { frame: root, cell: [0, 0, 0] as const }, sent: new Set<number>() };
    const selection = new BareSelection(undefined, undefined, undefined, new OpenUniverse(web, new OpenGalaxies(sky, root)));
    const request = { camera, frames, address, time: session.clock.now, debug, viewChanged: true, look: true };
    selection.out.beside = [];
    const picture = selection.select(request);
    picture.finish();
    expect(picture.error).toBe('');
    expect(picture.web.update?.words).toBeInstanceOf(Uint32Array);
    const view = new FlatView();
    view.update(camera, frames, selection.out.spaces);
    const positions = markPositions(view.rows.floats, picture.web.update!.words!);
    let visible = 0, picked = 0;
    const keys = new Set(Array.from({ length: near.rows.count }, (_, i) => keyOf(addressRow(near.rows, i))));
    for (let i = 0; i < positions.length; i += 4) {
      const w = positions[i + 3]!;
      if (!(w > 0 && Math.abs(positions[i]!) < w && Math.abs(positions[i + 1]!) < w)) continue;
      visible++;
      const x = Math.round(camera.width / 2 * (1 + positions[i]! / w));
      const y = Math.round(camera.height / 2 * (1 - positions[i + 1]! / w));
      const axes = await galaxyAt(selection, request, picture.reading, [x, y]);
      if (!axes) continue;
      expect(axes.frame.id).not.toBe(address);
      expect(keys.has(axes.frame.id)).toBe(true);
      picked++;
    }
    return { visible, picked };
  };
  const old = await count({ ...defaultCamera(camera.width, camera.height), inclDeg: camera.inclDeg });
  const live = await count(camera);
  console.log('Opening tile, visible web marks at the same inclination, old and live', old, live);
  expect(live.visible).toBeGreaterThan(old.visible);
  expect(live.picked).toBeGreaterThan(0);
});

it('keys individual rows and leaves marks representing a group without a galaxy address', async () => {
  const { near } = valueOf(await openAddress(destination));
  const tree = new WebTree();
  tree.addTile(near.key, near.rows);
  tree.ensureBuilt();
  let groups = 0, singles = 0;
  for (const node of tree.roots) {
    const cell = tree.cellOf(node), { counts, summaries } = tree.marksFor(cell, 0);
    for (let row = 0; row < counts.length; row++) {
      const address = webMarkAddress(tree, cell, row);
      if (counts[row] !== 1) {
        expect(address).toBeUndefined();
        groups++;
      } else {
        expect(address).toBeDefined();
        if (node.top[row] !== undefined && summaries.length) expect(address).toEqual(tree.addressOf(node.top[row]!));
        singles++;
      }
    }
  }
  expect(groups).toBeGreaterThan(0);
  expect(singles).toBeGreaterThan(0);
});

it('keeps the displaced opening tile without asking to make it again', async () => {
  const { opened, near, now } = valueOf(await openAddress(destination));
  const { scene } = opened.frames, eye = positionAt(scene, [0, 0, 0]);
  const positionMpc = scene.cell.map((cell, axis) => cell + scene.offset[axis]! / scene.parent!.cellSize);
  expect(awayMpc(near.key, positionMpc)).toBeGreaterThan(0);
  const ask = vi.fn(() => new Promise<TileAnswer>(() => {}));
  const web = new EndlessWeb(ask, undefined, { reach: [0, 0, 0, 0, 0, 0, 0] });
  web.prime(near.key, near, now);
  web.look(eye, { epoch: now });
  expect(web.tree.count).toBe(near.rows.count);
  expect(ask).toHaveBeenCalled();
  expect(ask).not.toHaveBeenCalledWith(near.key, expect.anything(), expect.anything(), expect.anything());
  web.destroy();
});
