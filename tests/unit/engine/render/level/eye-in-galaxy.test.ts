import { expect, it } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { galaxies, opensM } from '../../../../../src/engine/render/level/galaxies';
import { emptyWebSelection, webLevel } from '../../../../../src/engine/render/level/web';
import { WebTree } from '../../../../../src/engine/render/web/tree';
import { bareCamera } from '../../../../../src/session/flight/galaxy-eye';
import { OpenGalaxies } from '../../../../../src/session/galaxy/galaxies';
import { galaxyIn } from '../../../../../src/session/galaxy/frame';
import { HOME } from '../../../../../src/universe/address/home';
import { addressRow, keyOf, openCatalogue, webTileOf } from '../../../../../src/universe/catalogue/index';

type Quat = [number, number, number, number];

it('keeps the galaxy round the eye whichever way the eye looks', () => {
  const sky = openCatalogue({ seed: 1 }), root = universeFrame(), home = galaxyIn(sky, root, HOME);
  if (!home.ok) throw Error('Home is in the catalogue');
  const key = webTileOf(HOME, home.value.record.galaxy.halo), tree = new WebTree();
  tree.addTile(key, sky.tileRows(key));
  tree.ensureBuilt();
  const rows = sky.tileRows(key), alone = Array.from({ length: 40 }, (_, i) => addressRow(rows, Math.floor((i + .5) / 40 * rows.count)));
  const h = Math.SQRT1_2, turns: Quat[] = [[0, 0, 0, 1], [0, 1, 0, 0], [h, 0, 0, h], [-h, 0, 0, h], [0, h, 0, h], [0, -h, 0, h]];
  let tried = 0;
  for (const address of [HOME, ...alone]) {
    const found = galaxyIn(sky, root, address);
    if (!found.ok) continue;
    const { frame } = found.value, open = new OpenGalaxies(sky, root), space = { frame: root, cell: [...tree.originCell] as [number, number, number] };
    const seen = (flyPos: [number, number, number], flyQuat: Quat) => {
      const camera = { ...bareCamera(), width: 800, height: 600, mode: 'fly' as const, flyPos, flyQuat, place: undefined }, frames = { scene: frame, known: [frame] }, asked = new Set<string>();
      open.begin(keyOf(address));
      const world = { roots: ['web'], spaces: [space], levels: {
        web: webLevel({ tree, space, camera, selection: emptyWebSelection(), opensM }), galaxies: galaxies(open, tree, space, camera),
        stars: { steady: true as const, here(home: { address: string }) { asked.add(home.address); return []; }, size: () => ({ distanceM: 1, radiusM: 1, errorM: 0 }), children: () => [], flat() {} } } };
      makeFrame(world as never, { address: keyOf(address), time: 0n, camera, frames }, { errorPx: 1, budget: 8192 }, new FlatScene(), true);
      open.make(500);
      return asked.has(keyOf(address));
    };
    for (let i = 0; i < 4; i++) seen([0, 0, 8000 / frame.unitPc], turns[0]!);
    if (!seen([0, 0, 8000 / frame.unitPc], turns[0]!)) continue;
    tried++;
    for (const offPc of [100, 5000]) for (const turn of turns) expect(seen([0, 0, -offPc / frame.unitPc], turn), `${keyOf(address)} ${offPc} pc ${turn}`).toBe(true);
  }
  expect(tried).toBeGreaterThan(20);
});
