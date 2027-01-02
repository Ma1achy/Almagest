import { expect, it } from 'vitest';
import { scale, unit } from '../../../../../src/core/math/vec';
import { positionAt, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { facingRows, cameraQuaternionFromRows } from '../../../../../src/engine/render/camera/flight/orientation';
import { pictureNow } from '../../../../../src/engine/render/level/picture-now';
import { behindSolid, DARK, shareOfWhite } from '../../../../../src/engine/run/level/picture-error';
import type { LatticeCell } from '../../../../../src/universe/interface';
import { EndlessWeb } from '../../../../../src/session/web/stream';
import { designNamed } from '../../../../../src/session/worlds/design/index';

function standing() {
  const { scene } = designNamed('kind-w-europa-ridges')!, { look, frame } = scene, camera = defaultCamera(480, 270);
  const frames = { scene: frame, known: [frame] };
  Object.assign(camera, { mode: 'fly', flyPos: [...look!.eye], place: { at: positionAt(frame, look!.eye), flyPos: [...look!.eye] }, flyQuat: cameraQuaternionFromRows(facingRows(look!.fwd, look!.up).flat()) });
  return { scene, camera, frames };
}

it('takes the white of a lit world from its sun, and nothing where no world is in view', () => {
  const { scene, camera, frames } = standing(), now = pictureNow(scene, camera, frames);
  const world = scene.spheres.find(s => s.albedo !== undefined)!, sun = scene.spheres.find(s => s.albedo === undefined && s.temperatureK > 0)!;
  const awayM = Math.hypot(...sun.position.map((x, i) => x - world.position[i]!));
  expect(now.whiteWm2Sr).toBeCloseTo(5.670374e-8 * sun.temperatureK ** 4 * (sun.radiusM / awayM) ** 2 / Math.PI, 1);
  expect(shareOfWhite(now.whiteWm2Sr, now)).toBe(1);
  expect(shareOfWhite(now.whiteWm2Sr / 50, now)).toBeCloseTo(.02);
  expect(pictureNow(null, camera, frames)).toBe(DARK);
  expect(shareOfWhite(1e-20, DARK), 'with nothing brighter a galaxy counts whole').toBe(1);
  const down = now.solids.reduce((a, b) => a.halfRad > b.halfRad ? a : b).way;
  expect(behindSolid(down, .1, now)).toBe(true);
  expect(behindSolid(unit(scale(down, -1)), .1, now)).toBe(false);
});

it('takes no white from a world whose night the eye stands over, near or far', () => {
  const { scene, camera, frames } = standing(), world = scene.spheres.find(s => s.albedo !== undefined)!, sun = scene.spheres.find(s => s.albedo === undefined && s.temperatureK > 0)!;
  const toSun = unit(sun.position.map((x, i) => x - world.position[i]!) as [number, number, number]);
  const over = (side: 1 | -1, radii: number) => {
    const eye = world.position.map((x, i) => x + side * toSun[i]! * radii * world.radiusM) as [number, number, number], down = scale(toSun, -side);
    const up: [number, number, number] = Math.abs(down[2]) < .9 ? [0, 0, 1] : [1, 0, 0];
    return pictureNow(scene, { ...camera, flyPos: eye, place: { at: positionAt(scene.frame, eye), flyPos: eye }, flyQuat: cameraQuaternionFromRows(facingRows(down, up).flat()) }, frames).whiteWm2Sr;
  };
  for (const radii of [1.02, 3]) { expect(over(1, radii)).toBeGreaterThan(0); expect(over(-1, radii)).toBe(0); }
});

it('lets a tile of the far web weigh less than any sheet of ground in view of a lit world, and whole in the dark', () => {
  const { scene, camera, frames } = standing(), eye = { frame: universeFrame(), cell: [0, 0, 0] as [number, number, number], offset: [0, 0, 0] as [number, number, number] };
  const most = (now: typeof DARK) => {
    const says: (() => number)[] = [];
    const web = new EndlessWeb((_tile, _signal, urgency) => { says.push(urgency); return new Promise(() => {}); });
    web.look(eye, { seen: { camera, frames }, now });
    const answer = { asked: says.length, px: Math.max(...says.map(px => px())), late: web.late };
    web.destroy();
    return answer;
  };
  const dark = most(DARK), lit = most(pictureNow(scene, camera, frames));
  expect(dark.px).toBeGreaterThan(15);
  expect(dark.late).toBeGreaterThan(0);
  expect(lit.asked).toBeGreaterThan(0);
  // source: groundWishes, a page in view asks with more than one pixel
  expect(lit.px).toBeLessThan(1);
  expect(lit.late).toBe(0);
});

it('asks for no far web that daylight hides, whichever way the eye looks, and for all of it in the dark', () => {
  const askedBy = (whiteWm2Sr: number) => {
    const asked: LatticeCell[] = [], eye = { frame: universeFrame(), cell: [0, 0, 0] as [number, number, number], offset: [.5, .5, .5] as [number, number, number] };
    const web = new EndlessWeb(tile => { asked.push(tile); return new Promise(() => {}); }, undefined, { hands: 1e6, perField: Infinity });
    web.look(eye, { nowS: 0, now: { whiteWm2Sr, solids: [] } });
    web.destroy();
    return asked;
  };
  const day = askedBy(100), night = askedBy(0);
  expect(night.length).toBeGreaterThan(5000);
  expect(day.map(({ level }) => level)).toEqual([6, 7, 8, 9, 10, 11, 12]);
});

it('asks for the far web bit by bit as the daylight goes, the brightest first', () => {
  const counts = [100, ...Array.from({ length: 11 }, (_, i) => 10 ** (-2 - i)), 0].map(whiteWm2Sr => {
    const asked: LatticeCell[] = [], eye = { frame: universeFrame(), cell: [0, 0, 0] as [number, number, number], offset: [.5, .5, .5] as [number, number, number] };
    const web = new EndlessWeb(tile => { asked.push(tile); return new Promise(() => {}); }, undefined, { hands: 1e6, perField: Infinity });
    web.look(eye, { nowS: 0, now: { whiteWm2Sr: 100, solids: [] } });
    web.look(eye, { nowS: 1, now: { whiteWm2Sr, solids: [] } });
    web.destroy();
    return asked.length;
  });
  expect(counts).toEqual([...counts].sort((a, b) => a - b));
  expect(counts[0]).toBe(7);
  expect(counts.at(-1)).toBeGreaterThan(5000);
  expect(counts.filter(count => count > 7 && count < counts.at(-1)!).length).toBeGreaterThan(0);
});
