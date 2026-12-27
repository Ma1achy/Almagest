/** One world from the web into a galaxy, through it and out again: nothing is swapped, nothing appears before what stood for it. */
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { defaultCamera, type CameraState } from '../../../../src/core/camera/state';
import { at, move, sameFrame, separationPc, universeFrame, UNIVERSE_CELL_PC, type Frame, type Vec3 } from '../../../../src/core/camera/frames';
import type { BareRequest } from '../../../../src/engine/choice';
import { DEBUG } from '../../../../src/engine/config/debug-overlay';
import { WebTree } from '../../../../src/engine/web/tree';
import { OpenGalaxies } from '../../../../src/session/bare/galaxies';
import { BareSelection } from '../../../../src/session/selection';
import { OpenUniverse } from '../../../../src/session/world';
import { galaxyIn } from '../../../../src/session/galaxy/frame';
import { webRoute } from '../../../../src/session/flight/web';
import { keyOf, NOW, openCatalogue } from '../../../../src/universe/catalogue/index';
import { LEAST } from '../../../../src/universe/catalogue/hosts';

const sky = openCatalogue(), { group } = webRoute(sky), root = universeFrame(), REACH_MPC = 24;
const tree = new WebTree(group.galaxy.place.cell as Vec3);
sky.around(group.galaxy.place, REACH_MPC, NOW, LEAST[2]!, (key, rows) => { tree.addTile(key, rows); });
tree.ensureBuilt();
const goal = galaxyIn(sky, root, group.galaxy.address), WIDTH = 1512, HEIGHT = 945;

/** Looks along -z of the universe from so far before the middle of the galaxy, Mpc. */
function eyeAt(mpc: number): CameraState {
  const here = move({ frame: root, ...group.galaxy.place }, [0, 0, mpc * UNIVERSE_CELL_PC]), flyPos: Vec3 = [...here.offset];
  return { ...defaultCamera(WIDTH, HEIGHT), mode: 'fly', winding: 1, fovYDeg: 60, digitalZoom: 1, flyPos, flyQuat: [0, 0, 0, 1], place: { at: here, flyPos: [...flyPos] } };
}
function visitor() {
  const galaxies = new OpenGalaxies(sky, root), universe = new OpenUniverse({ tree, space: { frame: root, cell: group.galaxy.place.cell as Vec3 } }, galaxies);
  const world = new BareSelection(undefined, undefined, undefined, universe);
  return (mpc: number) => {
    const request: BareRequest = { address: 'web', time: 0n, camera: eyeAt(mpc), frames: { scene: root, known: [root, goal.frame] }, bodies: null, viewChanged: true, debug: { ...DEBUG, showAxesAndDustBox: false, showOctree: false } };
    let selected = world.select(request);
    while (galaxies.make(Infinity)) selected = world.select(request);
    expect(selected.error).toBe('');
    expect(selected.reading.over).toBe(0);
    const open = selected.open.map(({ galaxy, marks, radiusPx }) => ({ address: galaxy.address, frame: galaxy.frame, marks, radiusPx }));
    const { marks } = world.out, digest = createHash('sha256').update(new Uint8Array(marks.words.buffer, 0, marks.count * marks.stride * 4)).digest('hex');
    return { open, web: selected.galaxies, standsFor: selected.standsFor, marks: marks.count, digest };
  };
}
const STEP = 1.08, way: number[] = [];
for (let d = 20; d > .002; d /= STEP) way.push(d);

it('names every galaxy by its address, so that no two are one', () => {
  const frames = group.members.map(a => galaxyIn(sky, root, a).frame);
  for (const [i, a] of frames.entries()) for (const [j, b] of frames.entries()) expect(sameFrame(a, b)).toBe(i === j);
  expect(goal.frame.id).toBe(keyOf(group.galaxy.address));
});

it('goes from the web into a galaxy with the web about it in every picture and no jump', async () => {
  const look = visitor(), rows: ReturnType<typeof look>[] = [];
  // Between two steps the test runner may speak.
  for (const mpc of way) { rows.push(look(mpc)); await new Promise(done => setImmediate(done)); }
  const most = Math.max(...rows.map(r => r.open.length));
  console.log(rows.flatMap((r, i) => i % 8 ? [] : [`${way[i]!.toFixed(4)} Mpc: web ${r.web} for ${r.standsFor}, open ${r.open.length}, marks ${r.marks}, widest ${Math.max(0, ...r.open.map(o => o.radiusPx)).toFixed(1)} px`]).join('\n'));
  expect(most).toBeGreaterThan(1);
  const seen = new Set<string>();
  /** Whether a place was in the picture from so far away. */
  const saw = (frame: Frame, mpc: number) => {
    const [x, y, z] = separationPc(eyeAt(mpc).place!.at, at(frame, [0, 0, 0])).map(v => v / -1e6) as Vec3, t = Math.tan(Math.PI / 6);
    return z > 0 && Math.abs(y) < t * z && Math.abs(x) < t * z * WIDTH / HEIGHT;
  };
  for (const [i, r] of rows.entries()) {
    expect(r.web, `web at ${way[i]}`).toBeGreaterThan(0);
    for (const { address, frame, marks } of r.open) if (!seen.has(address)) {
      seen.add(address);
      // It begins with a star or two, unless it comes over the picture's edge.
      if (i && saw(frame, way[i - 1]!)) expect(marks, 'first marks of ' + address).toBeLessThan(12);
    }
    // A step of 8 % of the way gives a galaxy that grows 17 % more marks, and takes a few over the picture's edge.
    if (i) expect(Math.abs(r.marks - rows[i - 1]!.marks), `marks from ${way[i - 1]} to ${way[i]} Mpc`).toBeLessThan(40 + .2 * rows[i - 1]!.marks);
  }
  expect(seen.has(goal.frame.id)).toBe(true);
  for (const i of [way.length - 1, way.length >> 1, 40, 3]) expect(look(way[i]!).digest).toBe(rows[i]!.digest);
}, 600000);
