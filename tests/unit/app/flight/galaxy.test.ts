import { valueOf } from '../../names/value';
import { recovery } from '../../../../src/app/storage/recovery';
import { catalogueTile } from '../../../../src/engine/simulate/web/work';
import { expect, it } from 'vitest';
import { BareSteer } from '../../../../src/app/flight/steer';
import { aimCamera, cameraEye, cameraFocalPx, cameraPlace, enterFlyFromOrbit, projectPoint3DToScreen } from '../../../../src/engine/render/camera/flight/state';
import { madeGalaxy } from '../../../../src/engine/render/web/galaxy-work';
import { positionAt, convert, type Frame, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { viewAxes } from '../../../../src/engine/render/camera/flight/view-axes';
import { selectView } from '../../../../src/engine/render/views/view-choice.dev';
import { TURN_ROOM, type BareRequest, type Inquiry } from '../../../../src/engine/render/frame/choice';
import { STELLAR_POINT_FLOATS } from '../../../../src/makers/cosmos/galaxy/types';
import { openAddress } from '../../../../src/session/workers/address';
import { OpenGalaxies } from '../../../../src/session/galaxy/galaxies';
import { inquiry } from '../../../../src/session/inquiry/index';
import { BareSelection } from '../../../../src/session/selection';
import { BareSession } from '../../../../src/session/index';
import { OpenUniverse } from '../../../../src/session/world';
import { EndlessWeb } from '../../../../src/session/web/stream';
import { galaxyIn } from '../../../../src/session/galaxy/frame';
import { galaxyDistance } from '../../../../src/session/flight/galaxy-eye';
import { goToPlace } from '../../../../src/ui/flight/moves.dev';
import { STILL } from '../../../../src/ui/controls/pilot';
import { parse } from '../../../../src/ui/verbs.mjs';
import { add, flight, len, type Pose, type Rows } from '../../../../src/ui/flight/travel';
import { galaxySeed, starSeed } from '../../../../src/universe/address/index';
import { addressRow, keyOf } from '../../../../src/universe/catalogue/index';
import { pickRows } from '../../../../src/universe/catalogue/entries';

const destination = { at: null, seed: 1 };

function farthest(stars: Float32Array) {
  let row = 0, most = 0;
  for (let i = 0; i * STELLAR_POINT_FLOATS < stars.length; i++) {
    const o = i * STELLAR_POINT_FLOATS, away = Math.hypot(stars[o]!, stars[o + 1]!, stars[o + 2]!);
    if (away > most) { most = away; row = i; }
  }
  return row;
}

function track(session: BareSession, steer: BareSteer, frame: Frame, inFlight?: () => void) {
  const { camera } = session, focal = cameraFocalPx(camera);
  const pose = (): Pose => {
    const frames = session.flightFrames();
    return { at: convert(cameraPlace(camera, frames), frame).offset, rows: viewAxes(camera, frames, frame) as Rows };
  };
  const samples = [pose()], dt = 1 / 120;
  while (steer.flying && samples.length <= 17 / dt) {
    steer.step(STILL, dt);
    samples.push(pose());
    expect(cameraFocalPx(camera)).toBeCloseTo(focal, 6);
    if (steer.flying && samples.length % 30 === 0) inFlight?.();
  }
  expect(steer.flying).toBe(false);
  const way = flight(samples[0]!, samples.at(-1)!, { centre: [0, 0, 0], radius: 0 });
  expect((samples.length - 1) * dt).toBeCloseTo(way.seconds, 1);
  let previous = samples[0]!, worstStep = 0, worstTurn = 0;
  for (let i = 1; i < samples.length; i++) {
    const next = way.at(i * dt / way.seconds), actual = samples[i]!, last = samples[i - 1]!;
    const pace = len(add(next.at, previous.at, -1));
    worstStep = Math.max(worstStep, (len(add(actual.at, last.at, -1)) - pace) / len(next.at));
    for (let k = 0; k < 3; k++) {
      const turn = len(add(next.rows[k]!, previous.rows[k]!, -1));
      worstTurn = Math.max(worstTurn, len(add(actual.rows[k]!, last.rows[k]!, -1)) - turn);
    }
    previous = next;
  }
  expect(worstStep).toBeLessThan(1e-6);
  expect(worstTurn).toBeLessThan(1e-6);
  return way.seconds;
}

async function skyPage() {
  const { opened, sky, root, near } = valueOf(await openAddress(destination));
  const session = new BareSession({} as HTMLCanvasElement, destination, {}, () => {}, recovery(undefined));
  selectView(session, 'bare');
  session.orbitIn({ frame: opened.frames.scene, params: opened.params }, false);
  const { camera } = session, steer = new BareSteer(session);
  Object.assign(camera, { width: 1280, height: 800 });
  const web = new EndlessWeb(async (tile, _, __, now) => catalogueTile(sky, tile, now), undefined, { reach: [0] });
  const galaxies = new OpenGalaxies(sky, root);
  const selection = new BareSelection(undefined, undefined, undefined, new OpenUniverse(web, galaxies));
  const request = (): BareRequest => ({ camera, frames: session.flightFrames(), address: session.address, debug: session.debug,
    time: session.clock.now, viewChanged: true, room: TURN_ROOM, bodies: session.gpu.bodies });
  const flat = {
    scene: selection.out,
    heldStars: () => [] as Float32Array[],
    async inquire(ask: Inquiry) {
      const data = { ...request(), look: true, inquire: ask };
      const reply = inquiry(selection, data, ask);
      return { ok: true, value: await reply(selection.answer(data).result) };
    },
  };
  Object.assign(session.hosts, { flat });
  const entries = Array.from({ length: near.rows.count }, (_, i) => keyOf(addressRow(near.rows, i)));
  const home = entries.indexOf(opened.address), other = entries.findIndex(key => key !== opened.address);
  expect(home).toBeGreaterThanOrEqual(0);
  expect(other).toBeGreaterThanOrEqual(0);
  const address = addressRow(near.rows, other), target = valueOf(galaxyIn(sky, root, address));
  web.tree.addTile(near.key, pickRows(near.rows, [home, other]));
  const draw = () => {
    const picture = selection.select(request());
    picture.finish();
    expect(picture.error).toBe('');
    return picture;
  };
  const answer = () => selection.answer(request()).result;
  return { session, camera, opened, address, target, steer, galaxies, web, draw, flat, answer };
}

it('flies to a catalogue dot, changes axes without a cut, opens its stars and visits one in that galaxy', async () => {
  const { session, camera, opened, address, target, steer, galaxies, draw, flat, answer } = await skyPage();
  const centre = convert(positionAt(target.frame, [0, 0, 0]), opened.frames.scene).offset;
  enterFlyFromOrbit(camera);
  aimCamera(camera, centre);
  const before = cameraEye(camera);
  expect(await steer.pick(camera.width / 2, camera.height / 2)).toBe(true);
  expect(cameraEye(camera)).toEqual(before);
  expect(session.travel).toBeUndefined();
  expect(steer.flying).toBe(true);
  let openedOnApproach = false;
  expect(track(session, steer, target.frame, () => {
    expect(session.address).toBe(opened.address);
    if (openedOnApproach) return;
    const view = draw();
    galaxies.make(Infinity);
    openedOnApproach = !!view.open.find(g => g.galaxy.address === target.frame.id)?.marks;
  })).toBeLessThan(7);
  expect(openedOnApproach).toBe(true);
  expect(session.address).toBe(keyOf(address));
  expect(session.params.seed).toBe(target.params.seed);
  expect(session.flightFrames().scene.id).toBe(target.frame.id);
  expect(steer.mode).toBe('orbit');
  expect(Math.hypot(...cameraEye(camera)) / galaxyDistance(camera)).toBeCloseTo(1, 6);
  const point = projectPoint3DToScreen(camera, 0, 0, 0)!;
  expect(point[0]).toBeCloseTo(camera.width / 2, 3);
  expect(point[1]).toBeCloseTo(camera.height / 2, 3);
  draw();
  galaxies.make(Infinity);
  expect(draw().open.find(g => g.galaxy.address === session.address)?.marks).toBeGreaterThan(0);
  galaxies.make(Infinity);
  const arrived = answer(), records = arrived.base!;
  expect(arrived.reading.eye.address).toBe(target.frame.id);
  expect(arrived.structure).toBeDefined();
  expect(records.length).toBeGreaterThanOrEqual(STELLAR_POINT_FLOATS);
  Object.assign(flat, { heldStars: () => [records], structure: arrived.structure, starFrame: arrived.reading.eye.address });
  const [x, y] = projectPoint3DToScreen(camera, records[0]!, records[1]!, records[2]!)!;
  expect(await steer.pick(x, y)).toBe(true);
  const star = session.travel!.stars;
  expect(star.frame!.parent!.id).toBe(target.frame.id);
  expect(star.address!.galaxy).toEqual(address);
  expect(star.system!.spec.seed).toBe(starSeed(galaxySeed(destination.seed, address), star.saved!.in!));
});

it('flies to the pointed galaxy through the bare command while the caller advances the clock', async () => {
  const { session, camera, opened, target, steer, flat } = await skyPage();
  enterFlyFromOrbit(camera);
  aimCamera(camera, convert(positionAt(target.frame, [0, 0, 0]), opened.frames.scene).offset);
  const command = parse(['go', 'galaxy', String(camera.width / 2), String(camera.height / 2)]);
  let turns = 0;
  session.uncapped = true;
  Object.assign(flat, { answer: { reading: { late: [] } }, numbers: { late: 0 } });
  const waits = { async turn() { if (steer.flying) turns++; steer.step(STILL, 1 / 60); } };
  const answer = await goToPlace(session, steer, waits, command.args, 15);
  expect(turns).toBeGreaterThan(60);
  expect(answer.before.address).toBe(opened.address);
  expect(answer.after.address).toBe(target.frame.id);
  expect(session.travel).toBeUndefined();
});

it('picks a nearby galaxy by one of its resolved marks away from the middle', async () => {
  const { session, camera, opened, target, steer, galaxies, draw } = await skyPage();
  const centre = convert(positionAt(target.frame, [0, 0, 0]), opened.frames.scene).offset;
  enterFlyFromOrbit(camera);
  camera.flyPos = convert(positionAt(target.frame, [0, 0, 50]), opened.frames.scene).offset;
  aimCamera(camera, centre);
  draw();
  galaxies.make(Infinity);
  expect(draw().open.find(g => g.galaxy.address === target.frame.id)?.marks).toBeGreaterThan(0);
  const { marks, spaces } = session.flat!.scene;
  let point: number[] | null = null;
  for (let i = 0; i < marks.count * marks.stride; i += marks.stride) {
    if (spaces[marks.words[i + 7]!]!.frame.id !== target.frame.id) continue;
    const relative = convert(positionAt(target.frame, [...marks.floats.slice(i, i + 3)] as Vec3), opened.frames.scene);
    const pixel = projectPoint3DToScreen(camera, ...relative.offset);
    if (pixel && Math.hypot(pixel[0] - camera.width / 2, pixel[1] - camera.height / 2) > 12) { point = pixel; break; }
  }
  expect(point).not.toBeNull();
  await steer.act('centre', [point![0]!, point![1]!]);
  expect(steer.flying).toBe(true);
  track(session, steer, target.frame);
  expect(session.address).toBe(target.frame.id);
});

it('goes on flying while a released key fades, and stops at a new press', async () => {
  const { camera, opened, target, steer } = await skyPage();
  enterFlyFromOrbit(camera);
  aimCamera(camera, convert(positionAt(target.frame, [0, 0, 0]), opened.frames.scene).offset);
  steer.step({ ...STILL, forward: 1 }, 1 / 120);
  expect(await steer.pick(camera.width / 2, camera.height / 2)).toBe(true);
  for (let forward = .9; forward > .001; forward *= .9) steer.step({ ...STILL, forward }, 1 / 120);
  expect(steer.flying).toBe(true);
  steer.step(STILL, 1 / 120);
  steer.step({ ...STILL, forward: .1 }, 1 / 120);
  expect(steer.flying).toBe(false);
});

it('chooses the widest other galaxy in the picture when no place is given, and says when there is none', async () => {
  const { session, camera, opened, target, steer, galaxies, draw } = await skyPage();
  const centre = convert(positionAt(target.frame, [0, 0, 0]), opened.frames.scene).offset;
  enterFlyFromOrbit(camera);
  camera.flyPos = convert(positionAt(target.frame, [0, 0, 50]), opened.frames.scene).offset;
  aimCamera(camera, centre.map((x, i) => 2 * camera.flyPos![i]! - x) as Vec3);
  draw();
  galaxies.make(Infinity);
  expect(await steer.pick(undefined, undefined, 'galaxy')).toBe(false);
  expect(steer.message).toBe('No galaxy here');
  aimCamera(camera, centre);
  draw();
  galaxies.make(Infinity);
  expect(await steer.pick(undefined, undefined, 'galaxy')).toBe(true);
  track(session, steer, target.frame);
  expect(session.address).toBe(target.frame.id);
});

it('keeps the same stars and tiles and follows the flight pace through the final step out of a system', async () => {
  const { session, camera, opened, steer, galaxies, web, draw } = await skyPage();
  const look = () => {
    const frames = session.flightFrames();
    const about = camera.mode === 'orbit' ? positionAt(frames.scene, camera.panGal) : undefined;
    web.look(cameraPlace(camera, frames), { about, seen: { camera, frames } });
  };
  look();
  await Promise.resolve();
  look();
  draw();
  galaxies.make(Infinity);
  draw();
  galaxies.make(Infinity);
  const home = () => draw().open.find(g => g.galaxy.address === opened.address)!;
  const stars = home().galaxy.stars!;
  expect(stars).toBeDefined();
  const [tile] = web.tilesHeld;
  expect(tile).toBeDefined();
  const position = [...stars.base.baseStars.slice(0, 3)] as Vec3;
  await steer.open({ at: position, seed: 101, mass: 1, age: 4.6, metals: 0, star: true });
  for (let i = 0; steer.flying && i < 17 * 120; i++) steer.step(STILL, 1 / 120);
  const system = session.travel!.stars.frame!;
  look();
  expect(home().galaxy.stars).toBe(stars);
  camera.fovYDeg = 39;
  steer.leave();
  track(session, steer, system, () => {
    look();
    expect([...web.tilesHeld]).toContain(tile);
  });
  look();
  expect(session.travel).toBeUndefined();
  expect(home().galaxy.stars).toBe(stars);
  expect([...web.tilesHeld]).toContain(tile);
  expect(draw().galaxies).toBeGreaterThan(0);
});

it('finds ground well inside the galaxy when asked from outside it, and arrives with the galaxy behind the world', async () => {
  const { session, camera, opened, steer, flat } = await skyPage();
  const made = madeGalaxy(opened.params), stars = made.stars, far: number[] = [];
  for (let i = 0; i < stars.length; i += STELLAR_POINT_FLOATS) far.push(Math.hypot(stars[i]!, stars[i + 1]!, stars[i + 2]!));
  far.sort((a, b) => a - b);
  Object.assign(flat, { heldStars: () => [stars], structure: made.data.structureCtx, starFrame: opened.address });
  enterFlyFromOrbit(camera);
  camera.flyPos = [-16.6, 6, 6.7];
  camera.place = undefined;
  expect(await steer.nearestGround()).toBe(true);
  const travel = session.travel!, star = travel.stars.saved!;
  expect(Math.hypot(...star.at)).toBeLessThan(far[Math.floor(.75 * far.length)]!);
  for (let i = 0; steer.flying && i < 60 * 120; i++) steer.step(STILL, 1 / 120);
  expect(steer.flying).toBe(false);
  const centre = travel.galaxyCentre(), frame = travel.stars.frame!, back = viewAxes(camera, session.flightFrames(), frame)[2]!;
  const eye = convert(cameraPlace(camera, session.flightFrames()), frame).offset, way = add(centre, eye, -1);
  expect(-(back[0]! * way[0] + back[1]! * way[1] + back[2]! * way[2]) / len(way)).toBeGreaterThan(.9);

  const rim = [0, 1, 2].map(a => stars[STELLAR_POINT_FLOATS * farthest(stars) + a]!), next = (await travel.nearestGroundedStar(rim))!;
  expect(Math.hypot(...next.at)).toBeGreaterThan(far[Math.floor(.95 * far.length)]!);
});
