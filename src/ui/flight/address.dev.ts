import type { BareSteer } from '../../app/flight/steer';
import type { Metres } from '../../core/units';
import { add, len, scale, unit, type Vector3 } from '../../core/math/vec';
import { childFrame, convert, convertVector, type Frame } from '../../core/physics/frames/coordinates';
import { parsecM } from '../../core/physics/constants';
import { failed, succeeded, type Result } from '../../core/result';
import { flightLens } from '../../engine/render/camera/flight/field-of-view';
import { cameraFocalPx, cameraFovYDeg } from '../../engine/render/camera/flight/state';
import { eastNorthAt } from '../../makers/land/waters/compass';
import { flightTarget } from '../../session/flight/address.dev';
import { flightOptions, type FlightOptions } from '../../session/flight/options.dev';
import { galaxyDistance } from '../../session/flight/galaxy-eye';
import type { BareSession } from '../../session/index';
import type { Plug, VerbFault } from '../../session/plug/contract';
import { commonIn } from '../../universe/common';
import { seedOf } from '../../core/random/universe';
import { settled, turnOf, type Waits } from '../agent/settled.dev';
import { facing, type Pose } from './travel';
import { EYES } from './walk';

const flight: Plug = { id: 'addressed-flight', name: 'Flight by address', ticket: 'flight',
  reads: ['ages', 'ground', 'facts', 'things', 'peoples', 'buildings', 'town-works', 'weather', 'small-bodies', 'hole-records', 'nebulae', 'star-tree'] };

const use = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say } as const);
const oneWay = (up: Vector3, [bearingDeg, pitchDeg]: NonNullable<FlightOptions['aimDeg']>) => {
  const [east, north] = eastNorthAt(up);
  const bearing = bearingDeg * Math.PI / 180, pitch = pitchDeg * Math.PI / 180;
  const across = add(scale(north, Math.cos(bearing)), east, Math.sin(bearing));
  return facing(add(scale(across, Math.cos(pitch)), up, Math.sin(pitch)), up);
};

function posed(centre: Vector3, from: Vector3, options: FlightOptions, distance: number): Pose {
  const offset = add(from, centre, -1);
  const side: Vector3 = len(offset) ? unit(offset) : [1, 0, 0];
  return { at: add(centre, side, distance), rows: options.aimDeg ? oneWay([0, 0, 1], options.aimDeg) : facing(scale(side, -1), [0, 0, 1]) };
}

async function axesFor(session: BareSession, waits: Waits, galaxy: string, deadline: number) {
  if (galaxy === session.address) return session.axesAt(galaxy);
  let axes: Awaited<ReturnType<BareSession['axesAt']>> | undefined;
  void session.axesAt(galaxy).then(answer => { axes = answer; }, cause => { axes = failed({ kind: 'galaxy visit', message: String(cause) }); });
  do { await turnOf(waits); } while (!axes && performance.now() < deadline);
  return axes;
}

export async function goAddress(session: BareSession, steer: BareSteer, waits: Waits, address: string, flags: Readonly<Record<string, string>>, withinS: number, settles = true): Promise<Result<{
  address: string; moment: string; clearanceM?: Metres;
}, VerbFault>> {
  const options = flightOptions(flags);
  if (!options.ok) return options;
  const eye = options.value, deadline = performance.now() + withinS * 1000;
  const moment = eye.moment ?? session.clock.now;
  const { take } = await session.faces();
  const found = await flightTarget(take(flight), { seed: seedOf(session.obs), how: commonIn(session.obs) }, { address, moment }, eye.spot);
  if (!found.ok) return found;
  const target = found.value;
  if (eye.heightM !== undefined && (target.kind !== 'system' || !target.site)) return use('Use --height with a ground, region or placed thing address');
  const before = session.clock.now;
  if (eye.moment !== undefined) { session.clock.now = moment; session.markDirty(); }
  const axes = await axesFor(session, waits, target.galaxy, deadline);
  if (!axes?.ok) {
    if (eye.moment !== undefined) { session.clock.now = before; session.markDirty(); }
    return axes ? failed({ kind: 'nothing-there', address: target.galaxy, what: 'galaxy (' + axes.error.message + ')' }) :
      use('Still reading galaxy ' + target.galaxy + '. Give a longer --within');
  }
  const travel = await session.visit();
  session.useAxes(axes.value);
  const galaxyFrame = axes.value.frame;

  let frame: Frame = galaxyFrame, centre: Vector3 = [0, 0, 0], radius = 0, pose: Pose;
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
    pose = posed(centre, travel.place(frame).at, eye, distance);
  } else {
    const host = travel.stars.open({ ...target.saved, at: scale(target.atPc, 1 / galaxyFrame.unitPc) });
    const dated = await host.ready;
    if (dated && !dated.ok) return dated;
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
      const { spot, sizeM, heightM } = target.site;
      const clearanceM = eye.heightM ?? eye.distanceM ?? Math.max(EYES, sizeM);
      groundCheck = { frame: ground, radiusM: sphere.radiusM, terrainM: heightM };
      const up = unit(convertVector(spot.direction, ground, frame));
      const look = oneWay(spot.direction, eye.aimDeg ?? [0, -90]);
      pose = { at: add(centre, up, radius + heightM + clearanceM),
        rows: [unit(convertVector(look[0], ground, frame)), unit(convertVector(look[1], ground, frame)), unit(convertVector(look[2], ground, frame))] };
      radius += heightM;
    } else {
      if (eye.distanceM !== undefined && eye.distanceM <= radius) return use('Give --distance farther than the surface');
      const from = travel.place(frame).at;
      const berth = travel.berth(body, from, eye.distanceM, eye.lensDeg);
      if (!berth.ok) return use(berth.error.message);
      const half = cameraFovYDeg(flightLens(session.camera, eye.lensDeg)) * Math.PI / 360;
      const distance = target.piece ? eye.distanceM ?? radius / Math.sin(half) : len(add(berth.value.at, centre, -1));
      pose = posed(centre, from, eye, distance);
    }
  }

  steer.flyAddress(pose, centre, radius, frame, eye.lensDeg);
  while (steer.flying && performance.now() < deadline) await turnOf(waits);
  if (steer.flying) return use('Still on the way. Give a longer --within');
  if (settles) {
    const done = await settled(session, waits, Math.max(0, deadline - performance.now()));
    if (!done.ok) return use('Still late: ' + done.error.late.join(', ') + '. Give a longer --within or use --arrive');
  }
  const at = session.camera.place!.at;
  const clearanceM = groundCheck ? len(convert(at, groundCheck.frame).offset) - groundCheck.radiusM - groundCheck.terrainM :
    radius > 0 ? (len(add(convert(at, frame).offset, centre, -1)) - radius) * frame.unitPc * parsecM : undefined;
  return succeeded({ address: target.address, moment: String(moment), clearanceM });
}
