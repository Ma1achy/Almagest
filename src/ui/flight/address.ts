import { waited, waitsFor } from '../../core/tape/waits';
import { existingWork } from '../../engine/run/jobs/index';
import { plumbUp } from '../../makers/land/planet-sites/land/ground/datum';
import type { BareSteer } from '../../app/flight/steer';
import type { Metres } from '../../core/units';
import { add, len, scale, unit, type Vector3 } from '../../core/math/vec';
import { PC_PER_KPC, childFrame, convert, convertVector, positionAt, type Frame } from '../../core/physics/frames/coordinates';
import { parsecM } from '../../core/physics/constants';
import { attemptAsync, failed, succeeded, type Fault, type Result } from '../../core/result';
import { flightLens } from '../../engine/render/camera/flight/field-of-view';
import { cameraFocalPx, cameraFovYDeg } from '../../engine/render/camera/flight/state';
import { flightTarget } from '../../session/flight/address';
import { flightOptions, type FlightOptions } from '../../session/flight/options';
import { firstSight } from '../../session/flight/first-sight';
import { galaxyDistance } from '../../session/flight/galaxy-eye';
import type { BareSession } from '../../session/index';
import type { NebulaAsk } from '../../session/inquiry/nebula';
import type { Plug, VerbFault } from '../../session/plug/contract';
import { addressSite, type SiteSoon } from '../../session/flight/site';
import type { Sphere } from '../../engine/simulate/worlds/scene';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { referenceAt, starNote } from '../../search/distance/notes';
import type { AnswerFault } from '../../universe/address/faces';
import { commonIn } from '../../universe/common';
import { seedOf } from '../../core/random/universe';
import { settled, turnOf, type Waits } from '../agent/settled';
import { facing, type Pose } from './travel';
import { clearanceOver, landingView, lookOver, oneWay } from '../../session/flight/landing-view';
import { heard } from '../../core/workers/spawn';
import { vtCellSize } from '../../universe/web/lattice';

const flight: Plug = { id: 'addressed-flight', name: 'Flight by address', ticket: 'flight',
  reads: ['ages', 'ground', 'facts', 'things', 'peoples', 'buildings', 'town-works', 'weather', 'small-bodies', 'hole-records', 'nebula-location', 'star-tree', 'changes'] };

const use = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say } as const);

function posed(centre: Vector3, from: Vector3, options: FlightOptions, distance: number): Pose {
  const offset = add(from, centre, -1);
  const side: Vector3 = len(offset) ? unit(offset) : [1, 0, 0];
  return { at: add(centre, side, distance), rows: options.aimDeg ? oneWay([0, 0, 1], options.aimDeg) : facing(scale(side, -1), [0, 0, 1]) };
}

function stood(at: Vector3, { aimDeg }: FlightOptions): Pose {
  const side: Vector3 = len(at) ? unit(at) : [1, 0, 0];
  return { at, rows: aimDeg ? oneWay([0, 0, 1], aimDeg) : facing(scale(side, -1), [0, 0, 1]) };
}

async function whileTurning<T, E extends Fault, F extends Fault>(waits: Waits, deadline: number, work: () => Promise<Result<T, E>>, fault: (cause: unknown) => F): Promise<Result<T, E | F> | undefined> {
  let answer: Result<T, E | F> | undefined;
  heard(attemptAsync(work, fault).then(ended => { answer = ended.ok ? ended.value : ended; }), 'An answer on the way');
  do { await turnOf(waits); } while (!answer && performance.now() < deadline);
  return answer;
}

async function axesFor(session: BareSession, waits: Waits, galaxy: string, deadline: number) {
  if (galaxy === session.address) return session.axesAt(galaxy);
  return whileTurning(waits, deadline, () => session.axesAt(galaxy), cause => ({ kind: 'galaxy visit', message: String(cause) } as const));
}

export async function turnTo(session: BareSession, steer: BareSteer, address: string) {
  const place = placeParts(address);
  if (!place.ok || !place.value.star?.[0] || place.value.galaxy !== session.address) return;
  const travel = await session.visit(), frame = session.flightFrames().scene, [level, ...cell] = place.value.star;
  const edge = vtCellSize(level), centre: Vector3 = [(cell[0]! + 0.5) * edge, (cell[1]! + 0.5) * edge, (cell[2]! + 0.5) * edge];
  const { at } = travel.place(frame), way = add(centre, at, -1);
  if (len(way) > edge) steer.flyAddress({ at, rows: facing(unit(way), [0, 0, 1]) }, centre, 0, frame);
}

// source: OURS, ground that is drawn this near to the plumb line of the eye is the ground under it
const UNDER_EYE_M = 50;
export async function goAddress(session: BareSession, steer: BareSteer, waits: Waits, address: string, flags: Readonly<Record<string, string>>, withinS: number, settles = true): Promise<Result<{
  address: string; moment: string; clearanceM?: Metres; clearanceFault?: AnswerFault; plannedS: number; preparationMs: number; waitedMs: Readonly<Record<string, number>>; flightMs: number;
}, VerbFault>> {
  const options = flightOptions(flags);
  if (!options.ok) return options;
  const eye = options.value, startMs = performance.now(), deadline = startMs + withinS * 1000;
  const moment = eye.moment ?? session.clock.now;
  existingWork()?.pressed(address);
  const { take } = await session.faces();
  if (settles) heard(turnTo(session, steer, address), 'Turning to ' + address);
  const nebulaAt = (asked: NebulaAsk) => whileTurning(waits, deadline, () => session.nebulaAt(asked), cause => ({ kind: 'part-not-in-yet', what: String(cause) } as const))
    .then(answer => answer ?? failed({ kind: 'not-loaded' as const, face: 'nebulae', why: 'Still reading ' + asked.address + '. Give a longer --within' }));
  const found = await flightTarget(take(flight), { seed: seedOf(session.obs), how: commonIn(session.obs) }, { address, moment }, eye.spot, nebulaAt);
  if (!found.ok) return found;
  const waitedMs: Record<string, number> = {};
  const passed = (what: string) => { waitedMs[what] = Math.round(performance.now() - startMs); };
  passed('target');
  const target = found.value;
  if (eye.heightM !== undefined && (target.kind !== 'system' || !target.site)) return use('Use --height with a ground, region or placed thing address');
  if (eye.standKpc && target.kind !== 'galaxy') return use('Use --stand with the address of a galaxy');
  const goal = placeParts(target.address);
  if (goal.ok && goal.value.star && goal.value.body && !('design' in target)) {
    const { galaxy, star, body } = goal.value;
    session.landAhead({ address: placeKey({ galaxy, star, body }), moment }, starNote({ seed: seedOf(session.obs), how: commonIn(session.obs), address: placeKey({ galaxy, star }), moment: referenceAt(star, moment) }));
  }
  const before = session.clock.now;
  if (eye.moment !== undefined) { session.clock.now = moment; session.markDirty(); }
  const design = target.kind === 'system' && 'design' in target ? target.design : undefined;
  const axes = design ? undefined : await waited('jump: the axes of the galaxy', axesFor(session, waits, target.galaxy, deadline));
  if (!design && !axes?.ok) {
    if (eye.moment !== undefined) { session.clock.now = before; session.markDirty(); }
    return axes ? failed({ kind: 'nothing-there', address: target.galaxy, what: 'galaxy (' + axes.error.message + ')' }) :
      use('Still reading galaxy ' + target.galaxy + '. Give a longer --within');
  }
  passed('galaxy');
  const travel = await waited('jump: the visit', session.visit(undefined, !!design));
  travel.underWay = () => steer.flying;
  if (axes?.ok) session.useAxes(axes.value);
  const galaxyFrame = session.flightFrames().scene;

  let lensDeg = eye.lensDeg;
  let frame: Frame = galaxyFrame, centre: Vector3 = [0, 0, 0], radius = 0, pose: Pose;
  let clearanceFault: AnswerFault | undefined, over: string | undefined, about: string | undefined;
  let checkGround = async () => {};
  let stands: { clearanceM: number; up: Vector3; plumb: Vector3; sphere: Sphere; sizeM: number; exact: SiteSoon['exact'] } | undefined;
  let groundCheck: { frame: Frame; radiusM: number; terrainM: number } | undefined;
  if (target.kind !== 'system') {
    travel.stars.unselect();
    if (target.kind !== 'galaxy') {
      const offset = target.kind === 'space' ? scale(target.atPc, 1 / galaxyFrame.unitPc) : target.atGalaxyUnits;
      frame = childFrame(galaxyFrame, { id: target.address, kind: 'body', unitPc: 1 / parsecM, offset });
      radius = target.radiusM;
    }
    const unitM = frame.unitPc * parsecM;
    const camera = flightLens(session.camera, eye.lensDeg);
    const half = Math.atan(Math.min(camera.width, camera.height) / (2 * cameraFocalPx(camera)));
    const distance = eye.distanceM !== undefined ? eye.distanceM / unitM : radius ? radius / Math.sin(half) : galaxyDistance(camera);
    if (distance <= radius) return use('Give --distance farther than the surface');
    pose = eye.standKpc ? stood(scale(eye.standKpc, PC_PER_KPC / frame.unitPc), eye) : posed(centre, travel.place(frame).at, eye, distance);
  } else {
    const host = 'design' in target ? travel.openDesign(target.design)
      : travel.stars.open({ ...target.saved, at: scale(target.atPc, 1 / galaxyFrame.unitPc) });
    const dated = await waited('jump: the system at its date', host.ready);
    if (dated && !dated.ok) return dated;
    passed('system');
    if (!host.frame) return failed({ kind: 'nothing-there', address: target.address, what: 'system at this date' });
    frame = host.frame;
    const body = target.body ?? '';
    const chosen = travel.choose(body);
    if (!chosen.ok) return failed({ kind: 'nothing-there', address: target.address, what: 'body ' + body });
    const sphere = body ? travel.sphere(body) : undefined;
    centre = target.piece?.centreM ?? sphere?.position ?? centre;
    radius = target.piece?.radiusM ?? sphere?.radiusM ?? radius;
    if (target.site) {
      const ground = travel.ground(body);
      if (!ground || !sphere) return failed({ kind: 'nothing-there', address: target.address, what: 'solid ground' });
      const { site } = target, { spot, sizeM } = site, heightM = 'exact' in site ? 0 : site.reliefM + site.figureRiseM;
      const clearanceM = clearanceOver(eye, sizeM), plumb = plumbUp(sphere.land?.datum, spot.direction);
      groundCheck = { frame: ground, radiusM: sphere.radiusM, terrainM: heightM };
      const up = unit(convertVector(spot.direction, ground, frame));
      over = body;
      if ('exact' in site) stands = { clearanceM, up: unit(spot.direction), plumb, sphere, sizeM, exact: site.exact };
      const look = lookOver(plumb, eye);
      pose = { at: add(centre, up, radius + heightM + clearanceM),
        rows: [unit(convertVector(look[0], ground, frame)), unit(convertVector(look[1], ground, frame)), unit(convertVector(look[2], ground, frame))] };
      radius += heightM;
    } else if (design?.scene.look && body === design.body && eye.distanceM === undefined && !eye.aimDeg) {
      const look = design.at?.(moment, frame).look ?? design.scene.look;
      pose = { at: look.eye, rows: facing(look.fwd, look.up) };
      lensDeg ??= look.fov;
      const ground = travel.ground(body), parts = placeParts(target.address);
      if (ground && sphere && parts.ok) {
        const direction = unit(convert(positionAt(frame, look.eye), ground).offset);
        const radiusM = radius, asked = settles ? addressSite(take(flight), { address: target.address, moment }, parts.value, radiusM, direction) : undefined;
        checkGround = async () => {
          // source: a cold jump to the meadow on the twin (1 January 2027), the ground was drawn after 3.1 s and the jump answered after 7.5, for the height of its rivers; an arrival that waits for nothing tells how far it stands over the ground that is drawn
          if (!asked) {
            const drawn = session.flat?.answer?.reading.feet?.find(feet => feet.frame === ground.id && len(add(unit(feet.eye), direction, -1)) * radiusM <= UNDER_EYE_M);
            if (drawn) groundCheck = { frame: ground, radiusM, terrainM: drawn.heightM };
            else clearanceFault = { kind: 'part-not-in-yet', what: 'ground under the eye' };
            return;
          }
          const sample = await asked;
          if (sample.ok) groundCheck = { frame: ground, radiusM: radiusM + sample.value.figureRiseM, terrainM: sample.value.reliefM };
          else clearanceFault = sample.error;
        };
      }
    } else {
      if (eye.distanceM !== undefined && eye.distanceM <= radius) return use('Give --distance farther than the surface');
      const from = travel.place(frame).at;
      const berth = travel.berth(body, from, eye.distanceM, eye.lensDeg);
      if (!berth.ok) return use(berth.error.message);
      const half = cameraFovYDeg(flightLens(session.camera, eye.lensDeg)) * Math.PI / 360;
      const distance = target.piece ? eye.distanceM ?? radius / Math.sin(half) : len(add(berth.value.at, centre, -1));
      const sight = len(from) > frame.radius && !eye.aimDeg && sphere && !target.piece ? firstSight(sphere, host.scene?.spheres ?? []) : undefined;
      // source: OURS, whoever arrives before a whole body turns round it, as after a choice from the list
      if (!target.piece && !eye.aimDeg) about = body;
      pose = sight ? { at: add(centre, sight.side, distance), rows: facing(scale(sight.side, -1), sight.up) } : posed(centre, from, eye, distance);
    }
  }

  // source: OURS, an arrival at once keeps the picture it leaves until the first ground of its goal is there, and stands at the height of that ground
  let firstM: number | undefined;
  if (!settles && stands && groundCheck && session.flat) {
    const { up, plumb, sizeM } = stands, { frame: ground, radiusM } = groundCheck, view = landingView(up, radiusM, sizeM, eye, session.camera, plumb), { eye: eyeKm } = view;
    const ask = () => session.openLanding(session.forecast?.search?.address ?? '', view);
    let asked = ask();
    waitsFor('jump: the ground under the eye', true);
    while (asked && firstM === undefined && performance.now() < deadline) {
      await turnOf(waits);
      if (asked === 'land comes') asked = travel.sphere(travel.target)?.land ? ask() : asked;
      const opened = session.flat?.answer?.reading.opened;
      if (!opened?.eyeKm.every((x, k) => x === eyeKm[k])) continue;
      if (opened.fault) break;
      firstM = opened.heightM;
    }
    waitsFor('jump: the ground under the eye', false);
    passed('ground');
    if (firstM !== undefined) pose = { ...pose, at: add(pose.at, unit(convertVector(up, ground, frame)), firstM) };
  }

  const readyMs = performance.now();
  const plannedS = steer.flyAddress(pose, centre, radius, frame, lensDeg, over, about);
  if (!settles) steer.finishCourse();
  if (stands && groundCheck) {
    const { clearanceM, up, sphere, exact } = stands, check = groundCheck;
    steer.standOn(check.frame, check.radiusM, clearanceM, up, firstM);
    if (sphere.land && firstM === undefined) heard(import('../../session/flight/coarse-height').then(({ coarseHeightM }) => coarseHeightM(sphere.land!, sphere.radiusM, up)).then(height => {
      passed('coarse height');
      if (height.ok) steer.follow(height.value);
    }), 'The height of the goal by the charter');
    checkGround = async () => {
      // source: OURS, an arrival that waits for nothing tells how far it stands over the ground that is drawn
      if (!settles) { check.terrainM = steer.standsM ?? 0; return; }
      const height = await exact();
      passed('height');
      if (height.ok) check.terrainM = height.value.reliefM + height.value.figureRiseM;
      else { clearanceFault = height.error; groundCheck = undefined; }
    };
  }
  while (steer.flying && performance.now() < deadline) await turnOf(waits);
  if (steer.flying) return use('Still on the way. Give a longer --within');
  const flightMs = performance.now() - readyMs;
  if (settles) {
    const done = await settled(session, waits, Math.max(0, deadline - performance.now()));
    if (!done.ok) return use('Still late: ' + done.error.late.join(', ') + '. Give a longer --within or use --arrive');
  }
  await checkGround();
  const at = session.camera.place!.at;
  const clearanceM = groundCheck ? len(convert(at, groundCheck.frame).offset) - groundCheck.radiusM - groundCheck.terrainM :
    !clearanceFault && radius > 0 ? (len(add(convert(at, frame).offset, centre, -1)) - radius) * frame.unitPc * parsecM : undefined;
  return succeeded({ address: target.address, moment: String(moment), plannedS, preparationMs: readyMs - startMs, waitedMs, flightMs, clearanceM, ...clearanceFault && { clearanceFault } });
}
