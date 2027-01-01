import { valueOf } from '../../../names/value';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { positionAt, move, sameFrame, separationPc, universeFrame, UNIVERSE_CELL_PC, type Frame, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import type { BareRequest } from '../../../../../src/engine/render/frame/choice';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import { WebTree } from '../../../../../src/engine/render/web/tree';
import { OpenGalaxies } from '../../../../../src/session/galaxy/galaxies';
import { BareSelection } from '../../../../../src/session/selection';
import { OpenUniverse } from '../../../../../src/session/world';
import { galaxyIn } from '../../../../../src/session/galaxy/frame';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { parsecM } from '../../../../../src/core/physics/constants';
import { webRoute } from '../../../../../src/session/flight/web';
import { keyOf, NOW, openCatalogue } from '../../../../../src/universe/catalogue/index';
import { LEAST } from '../../../../../src/universe/catalogue/hosts';
import { webLightAfter } from '../../../../../src/engine/render/web/arrived';
import { FRAME_POINT_WORDS, type PackedWebLight } from '../../../../../src/engine/render/picture/contract';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatFirstStars } from '../../../../../src/engine/render/debug-picture/points/stars';
import { StarSelection, stars } from '../../../../../src/engine/render/star-life/level';
import type { Eye } from '../../../../../src/engine/render/level/world';

const sky = openCatalogue(), { group } = valueOf(webRoute(sky)), root = universeFrame(), REACH_MPC = 24;
const tree = new WebTree(group.galaxy.place.cell as Vec3);
sky.around(group.galaxy.place, REACH_MPC, NOW, LEAST[2]!, (key, rows) => { tree.addTile(key, rows); });
tree.ensureBuilt();
const goal = valueOf(galaxyIn(sky, root, group.galaxy.address)), WIDTH = 1512, HEIGHT = 945;

function eyeAt(mpc: number): CameraState {
  const here = move({ frame: root, ...group.galaxy.place }, [0, 0, mpc * UNIVERSE_CELL_PC]), flyPos: Vec3 = [...here.offset];
  return { ...defaultCamera(WIDTH, HEIGHT), mode: 'fly', fovYDeg: 60, digitalZoom: 1, flyPos, flyQuat: [0, 0, 0, 1], place: { at: here, flyPos: [...flyPos] } };
}
function visitor() {
  const galaxies = new OpenGalaxies(sky, root), universe = new OpenUniverse({ tree, space: { frame: root, cell: group.galaxy.place.cell as Vec3 } }, galaxies);
  const world = new BareSelection(undefined, undefined, undefined, universe);
  return (mpc: number) => {
    const request: BareRequest = {
      address: 'web',
      time: 0n,
      camera: eyeAt(mpc),
      frames: { scene: root, known: [root, goal.frame] },
      bodies: null,
      viewChanged: true,
      debug: { ...DEBUG, system: 'bare', showAxesAndDustBox: false, showOctree: false } };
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
  const frames = group.members.map(a => valueOf(galaxyIn(sky, root, a)).frame);
  for (const [i, a] of frames.entries()) for (const [j, b] of frames.entries()) expect(sameFrame(a, b)).toBe(i === j);
  expect(goal.frame.id).toBe(keyOf(group.galaxy.address));
});

it('fills the star mark budget without dropping marks when three galaxies grow half a pixel', () => {
  const camera = defaultCamera(WIDTH, HEIGHT);
  const eye: Eye = { address: 'web', camera, time: 0n, frames: { scene: root, known: [root] },
    at: positionAt(root, [0, 0, 0]), sceneOffset: [0, 0, 0], focalPx: 1 };
  const first = new FlatFirstStars(new Float32Array(3 * 60_000));
  const small = new FlatFirstStars(new Float32Array(3 * 15_000));
  const picture = (radiusPx: number) => {
    const selection = new StarSelection(), level = stars({ debug: DEBUG }, selection, false), out = new FlatScene();
    const cells = [first, small, first].flatMap((catalogue, i) => {
      const address = `galaxy ${i}`;
      const galaxy = { address, frame: root, radiusM: radiusPx, first: catalogue };
      return [...level.here({ address, galaxy, radiusM: galaxy.radiusM, distanceM: 1, camera }, eye)];
    });
    for (const cell of cells) level.flat(cell, eye, out, radiusPx, 0);
    return out.marks.count;
  };
  expect(picture(474)).toBe(59_922);
  expect(picture(474.5)).toBe(60_000);
});

it('goes from the web into a galaxy with the web about it in every picture and no jump', async () => {
  const look = visitor(), rows: ReturnType<typeof look>[] = [], again = [way.length - 1, way.length >> 1, 40, 3];
  // source: level/web.ts MOVES, a cut of the web stands while the eye stays within its error, so only pictures with a cut of their own can be the same to the last mark
  for (const [i, mpc] of way.entries()) { if (again.includes(i)) tree.kept = undefined; rows.push(look(mpc)); await new Promise(done => setImmediate(done)); }
  const most = Math.max(...rows.map(r => r.open.length));
  console.log(rows.flatMap((r, i) => i % 8 ? []
    : [`${way[i]!.toFixed(4)} Mpc: web ${r.web} for ${r.standsFor}, open ${r.open.length}, marks ${r.marks}, widest ${Math.max(0, ...r.open.map(o => o.radiusPx)).toFixed(1)} px`]).join('\n'));
  expect(most).toBeGreaterThan(1);
  const seen = new Set<string>();
  const saw = (frame: Frame, mpc: number) => {
    const [x, y, z] = separationPc(eyeAt(mpc).place!.at, positionAt(frame, [0, 0, 0])).map(v => v / -1e6) as Vec3, t = Math.tan(Math.PI / 6);
    return z > 0 && Math.abs(y) < t * z && Math.abs(x) < t * z * WIDTH / HEIGHT;
  };
  for (const [i, r] of rows.entries()) {
    expect(r.web, `web at ${way[i]}`).toBeGreaterThan(0);
    for (const { address, frame, marks } of r.open) if (!seen.has(address)) {
      seen.add(address);
      if (i && saw(frame, way[i - 1]!)) expect(marks, 'first marks of ' + address).toBeLessThan(12);
    }
    if (i) expect(Math.abs(r.marks - rows[i - 1]!.marks), `marks from ${way[i - 1]} to ${way[i]} Mpc`).toBeLessThan(40 + .2 * rows[i - 1]!.marks);
  }
  expect(seen.has(goal.frame.id)).toBe(true);
  for (const i of again) { tree.kept = undefined; expect(look(way[i]!).digest, `the picture at ${way[i]} Mpc once more`).toBe(rows[i]!.digest); }
});

it('keeps the light of the web about the eye all the way in, with no marks asked for', async () => {
  const galaxies = new OpenGalaxies(sky, root), universe = new OpenUniverse({ tree, space: { frame: root, cell: group.galaxy.place.cell as Vec3 } }, galaxies);
  const world = new BareSelection(undefined, undefined, undefined, universe);
  let points = 0;
  for (const mpc of way.filter((_, i) => i % 8 === 0)) {
    const { result } = world.answer({ address: 'web', time: 0n, camera: eyeAt(mpc), frames: { scene: root, known: [root, goal.frame] }, bodies: null,
      viewChanged: true, litStars: true, pictureBands: visibleBands, debug: { ...DEBUG } });
    points = result.webLight === null ? 0 : result.webLight?.count ?? points;
    expect(points, `points of light at ${mpc} Mpc`).toBeGreaterThan(0);
    expect(world.out.marks.count).toBe(0);
    await new Promise(done => setImmediate(done));
  }
});

it('passes the light of the web over from one cut to the next, so that no picture steps from the one before', async () => {
  const galaxies = new OpenGalaxies(sky, root), universe = new OpenUniverse({ tree, space: { frame: root, cell: group.galaxy.place.cell as Vec3 } }, galaxies);
  const world = new BareSelection(undefined, undefined, undefined, universe), focalPx = HEIGHT / 2 / Math.tan(Math.PI / 6);
  tree.kept = undefined;
  let nowS = 1, light: PackedWebLight | undefined;
  const look = (mpc: number, stepS: number) => {
    const { result } = world.answer({ address: 'web', time: 0n, nowS: nowS += stepS, camera: eyeAt(mpc), frames: { scene: root, known: [root, goal.frame] }, bodies: null,
      viewChanged: true, litStars: true, pictureBands: visibleBands, debug: { ...DEBUG } });
    if (result.webLight) light = webLightAfter(light, result.webLight);
    return light!;
  };
  // source: a person tells two points a pixel apart at this field of view, so light is compared over that
  const seen = ({ data, count }: PackedWebLight, mpc: number) => {
    const from = separationPc({ frame: root, cell: group.galaxy.place.cell as Vec3, offset: [0, 0, 0] }, eyeAt(mpc).place!.at);
    const image = new Float64Array(WIDTH * HEIGHT);
    let whole = 0;
    for (let at = 0; at < count * FRAME_POINT_WORDS; at += FRAME_POINT_WORDS) {
      const d = [0, 1, 2].map(k => data[at + k]! * root.unitPc - from[k]!), z = -d[2]!, sun = data[at + 4]!;
      if (!(z > 0) || !(sun > 0)) continue;
      const x = d[0]! / z * focalPx + WIDTH / 2, y = d[1]! / z * focalPx + HEIGHT / 2, flux = sun / Math.hypot(...d) ** 2;
      if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) continue;
      const spreadPx = Math.hypot(1, data[at + 3]! / parsecM / z * focalPx), reach = Math.ceil(3 * spreadPx);
      whole += flux;
      for (let j = Math.max(0, Math.floor(y) - reach); j <= Math.min(HEIGHT - 1, Math.floor(y) + reach); j++) for (let i = Math.max(0, Math.floor(x) - reach); i <= Math.min(WIDTH - 1, Math.floor(x) + reach); i++)
        image[j * WIDTH + i]! += flux * Math.exp(-((i + .5 - x) ** 2 + (j + .5 - y) ** 2) / (2 * spreadPx ** 2)) / (2 * Math.PI * spreadPx ** 2);
    }
    return { image, whole };
  };
  const apart = (a: ReturnType<typeof seen>, b: ReturnType<typeof seen>) => a.image.reduce((most, v, i) => Math.max(most, Math.abs(v - b.image[i]!)), 0);
  let passed = 0;
  for (let mpc = 20; mpc > 12 && passed < 3; mpc *= .99) {
    const before = light && seen(look(mpc / .99, 0), mpc);
    const first = seen(look(mpc, 1 / 60), mpc);
    if (!universe.passing || !before) continue;
    const pictures = [before, first];
    for (let n = 0; n < 40 && universe.passing; n++) { pictures.push(seen(look(mpc, 1 / 60), mpc)); await new Promise(done => setImmediate(done)); }
    expect(universe.passing).toBe(false);
    const change = apart(before, pictures.at(-1)!);
    if (change <= 0) continue;
    passed++;
    for (const [n, picture] of pictures.entries()) if (n) {
      expect(apart(pictures[n - 1]!, picture) / change, `picture ${n} after a new cut at ${mpc} Mpc`).toBeLessThan(.1);
      expect(Math.abs(picture.whole / before.whole - 1), 'and no light is lost on the way').toBeLessThan(1e-3);
    }
  }
  expect(passed).toBe(3);
});
