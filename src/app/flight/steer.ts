import { figureRiseM, plumbUp, standingOn } from '../../makers/land/planet-sites/land/ground/datum';
import { WAIT_HIGH_M } from '../../session/things/landing';
import { flightLens } from '../../engine/render/camera/flight/field-of-view';
import { clearLock } from '../../engine/render/camera/flight/lens/lock';
import { heard } from '../../core/workers/spawn';
import { cameraEye, cameraFocalPx, cameraPlace, cameraRotationMatrix, enterFlyFromOrbit, enterOrbitFromFly } from '../../engine/render/camera/flight/state';
import { orbitDragScreenDelta, panOrbitScreenDelta, stepFlyCamera, zoomOrbitAtScreenPoint } from '../../engine/render/camera/flight/steering';
import { convert, convertVector, PC_PER_KM, type Frame } from '../../core/physics/frames/coordinates';
import { parsecM } from '../../core/physics/constants';
import { scale } from '../../core/math/vec';
import { drawnOf, type Sphere } from '../../engine/simulate/worlds/scene';
import { Feet } from '../../engine/simulate/solid/feet';
import { NOT_MADE } from '../../engine/simulate/solid/ground/triangles';
import { heldCount } from '../../makers/land/planet-sites/land/ground/held';
import type { BareSession } from '../../session/index';
import type { BareTravel } from '../../session/flight/travel';
import { sayFault } from '../../session/plug/register';
import { galaxyKey } from '../../names/place/where';
import { placeKey } from '../../universe/address/place-key';
import { STEPS, type Said } from '../../ui/controls/hands';
import { moveOf, type Move } from '../../ui/controls/pilot';
import { Pace } from '../../ui/flight/pace';
import { add, dot, facing, len, looked, round, turned, hand, unit, upright, type Pose, type Rows, type Vector3 } from '../../ui/flight/travel';
import { EYES } from '../../engine/render/camera/flight/over-ground';
import { walked, walkingGravityMS2 } from '../../ui/flight/walk';
import { BareCourse, rowsOf } from './course';
import { findFlight } from './pick';
import { contactForFlight } from './ground-face';
import { UNSEEN_PX } from '../../engine/run/level/texels';
import { nextTurn } from '../../core/workers/turn';

const NEAR_GROUND = .2;
// source: OURS, the ground under the eye is that of its goal once it is less of its own height away to the side than this
const NEAR_GOAL = .05;

const level = (v: Vector3, up: Vector3): Vector3 => add(v, up, -dot(v, up));

function horizon(r: Rows, up: Vector3): Rows {
  let ahead = level(add([-r[2][0], -r[2][1], -r[2][2]], r[1], -1), up);
  if (len(ahead) < 1e-6) ahead = level(r[0], up);
  return facing(add(unit(ahead), up, -.08), up);
}

interface Stand { readonly ground: Frame; readonly radiusM: number; readonly clearanceM: number; readonly up: Vector3; heightM: number; told: boolean }
interface Under { sphere: Sphere; ground: Frame; up: Vector3; heightM: number }

export class BareSteer {
  walking = false;
    about?: string;
    message = '';
  private trip?: BareCourse;
  private flown = false;
  private push = 0;
  private descending = false;
  private glide = 0;
  private cursor: [number, number] = [0, 0];
  private yaw = 0;
  private pitch = 0;
  private feet?: Feet;
  private readonly contact;
  readonly pace: Pace;
  private stand?: Stand;

  constructor(private readonly session: BareSession) {
    this.contact = contactForFlight(session);
    this.pace = new Pace({
      camera: () => session.camera, frames: () => session.flightFrames(), walking: () => this.walking, inSystem: () => !!this.travel?.stars.system,
      unitM: () => session.sceneUnitPc * 1000 / PC_PER_KM, gravityMs2: () => walkingGravityMS2(this.under()?.sphere),
      anchors: () => session.structure?.anchors ?? [], changed: () => session.markDirty(),
    });
    session.readStance = () => ({
      ...(this.walking ? { walking: true } : {}),
      ...(this.about !== undefined ? { about: this.about } : {}),
      ...(this.pace.walkingMs !== undefined ? { walkMs: this.pace.walkingMs } : {}),
    });
    session.applyStance = stance => {
      this.walking = !!stance.walking;
      this.about = stance.about;
      this.pace.setWalkingMs(stance.walkMs);
      this.feet = undefined;
      this.contact?.clear();
    };
    if (session.flightStance.walking || session.flightStance.about !== undefined || session.flightStance.walkMs !== undefined) {
      session.applyStance(session.flightStance);
    }
  }

  private get travel() { return this.session.travel; }
  private get camera() { return this.session.camera; }
  get mode(): 'orbit' | 'fly' {
    if (this.walking) return 'fly';
    if (this.travel) return this.about === undefined ? 'fly' : 'orbit';
    return this.camera.mode ?? 'orbit';
  }
  get flying() { return !!this.trip; }
  get moving() { return !!this.trip || this.descending || !!this.glide || this.walking && !!(this.feet?.speed || this.contact?.speedMS) || Math.hypot(...this.camera.flyVel ?? [0, 0, 0]) > 0; }

  private rows() { return rowsOf(this.travel?.place().rows ?? cameraRotationMatrix(this.camera)); }
  private pose(frame?: Frame): Pose { const p = this.travel!.place(frame); return { at: p.at, rows: rowsOf(p.rows) }; }
  private put(p: Pose, frame?: Frame) { this.travel!.put({ at: p.at, rows: p.rows.flat() }, frame); }

  private under(): Under | undefined {
    const travel = this.travel;
    if (!travel?.stars.system) return;
    let best: Under | undefined;
    for (const { id } of travel.grounded) {
      const sphere = travel.sphere(id), ground = sphere?.land && travel.ground(id);
      if (!sphere || !ground) continue;
      const eye = travel.place(ground).at, way = unit(eye);
      const heightM = len(eye) - sphere.radiusM - (travel.heightM(id, way) ?? figureRiseM(sphere.land?.datum, sphere.radiusM, way));
      if (heightM > NEAR_GROUND * sphere.radiusM || best && heightM >= best.heightM) continue;
      best = { sphere, ground, heightM, up: unit(convertVector(plumbUp(sphere.land?.datum, way), ground, travel.stars.frame!)) };
    }
    return best;
  }

  take(said: Said, dt: number) {
    if (said.toggleFly) this.toggleFly();
    for (const id of said.struck) heard(this.act(id, said.at), 'That could not be done');
    this.advance(moveOf(said, this.mode === 'orbit'), dt);
  }

  step(v: Move, dt: number) { this.advance(v, dt); this.shown(); }

  private advance(v: Move, dt: number) {
    const push = Math.abs(v.forward) + Math.abs(v.right) + Math.abs(v.up), held = push > 1e-4;
    const pressed = held && push > this.push;
    this.push = push;
    if (pressed) { this.stand = undefined; this.session.unreached = undefined; }
    if (this.trip && pressed) this.halt();
    if (this.trip) {
      const trip = this.trip;
      if (trip.advance(dt)) { this.trip = undefined; trip.end?.(); }
      return;
    }
    if (this.descending && !pressed) this.descend();
    else if (pressed) this.descending = false;
    if (this.trip) return;
    if (v.turn[0] || v.turn[1]) this.look(v.turn[0], v.turn[1]);
    if (v.pan[0] || v.pan[1]) this.look(v.pan[0], v.pan[1], true);
    if (v.near) this.approach(v.near, v.at && [v.at[0], v.at[1]]);
    if (this.walking) { this.walkOn(dt, v); return; }
    if (this.mode === 'orbit') { this.turnRound(dt, v, held); return; }
    this.glide = 0;
    const travel = this.travel;
    if (travel && v.roll) {
      const r = this.rows(), a = v.roll * 1.2 * dt * hand(r);
      this.put({ ...this.pose(), rows: r.map(x => turned(x, r[2], -a)) as Rows });
    }
    const moved = stepFlyCamera(this.camera, { forward: v.forward, right: v.right, up: v.up, roll: travel ? 0 : v.roll, yawDeltaRad: this.yaw, pitchDeltaRad: this.pitch },
      dt, this.session.structure?.anchors, this.session.flightFrames(), v.fast && held ? 4 : 1);
    this.yaw = this.pitch = 0;
    if (!moved) return;
    this.flown = true;
    this.session.markDirty();
  }

  look(dxPx: number, dyPx: number, pan = false) {
    const camera = this.camera, travel = this.travel;
    if (!travel && this.mode === 'orbit') {
      if (pan) panOrbitScreenDelta(camera, dxPx, dyPx);
      else orbitDragScreenDelta(camera, dxPx, dyPx);
      this.session.markDirty();
      return;
    }
    if (travel && this.mode === 'orbit') { this.turnAbout(dxPx * .006, dyPx * .006, 1); return; }
    const k = .0024;
    if (!travel) { this.yaw += dxPx * k; this.pitch += dyPx * k; this.session.markDirty(); return; }
    const under = this.under(), r = this.rows(), up: Vector3 = under ? under.up : [-r[1][0], -r[1][1], -r[1][2]];
    this.put({ ...this.pose(), rows: looked(r, dxPx * k, dyPx * k, up, under ? this.walking ? 1 : .15 : 0) });
  }

  approach(by: number, at?: [number, number]) {
    if (this.mode !== 'orbit') { this.pace.faster(by); return; }
    this.session.unreached = undefined;
    this.glide += by;
    this.cursor = at ?? [this.camera.width / 2, this.camera.height / 2];
    this.session.markDirty();
  }

  private turnAbout(yaw: number, pitch: number, zoom: number) {
    const ball = this.about ? this.travel!.sphere(this.about) : undefined;
    if (this.about && !ball) return;
    const centre: Vector3 = ball ? ball.position : [0, 0, 0], surfaceM = ball && this.travel!.surfaceM(ball.id);
    const radius = surfaceM?.(unit(add(this.pose().at, centre, -1))) ?? ball?.radiusM ?? 0;
    const to = round(this.pose(), centre, yaw, pitch, zoom, radius * 1.001, ball ? radius * .002 : 1);
    const away = add(to.at, centre, -1), leastM = surfaceM ? 1.003 * surfaceM(unit(away)) : 0;
    this.put(len(away) < leastM ? { ...to, at: add(centre, unit(away), leastM) } : to);
  }

  private turnRound(dt: number, v: Move, held: boolean) {
    const camera = this.camera, travel = this.travel, pace = v.fast ? 4 : 1;
    if (held) {
      if (travel) {
        this.turnAbout(v.right * dt * pace, -v.up * dt * pace, Math.exp(-v.forward * dt * 1.4 * pace));
      } else {
        orbitDragScreenDelta(camera, v.right * 260 * dt * pace, v.up * 260 * dt * pace);
        this.glide += v.forward * dt * 1.4 * pace;
        this.session.markDirty();
      }
    }
    if (!this.glide) return;
    const rest = Math.abs(this.glide) < 5e-4 ? 0 : this.glide * Math.exp(-dt / .085), now = this.glide - rest;
    this.glide = rest;
    if (travel) this.turnAbout(0, 0, Math.exp(-now));
    else zoomOrbitAtScreenPoint(camera, Math.exp(now), ...this.cursor, this.session.structure?.anchors);
    this.session.markDirty();
  }

  private walkOn(dt: number, v: Move) {
    const under = this.under(), travel = this.travel;
    if (!under || !travel) { this.walking = false; this.contact?.clear(); return; }
    const { sphere, ground } = under, solid = this.session.flightFrames().solid?.find(s => s.frame.id.endsWith('/' + sphere.id));
    if (solid?.waits) return;
    if (this.walkThroughContact(travel, under, v)) return;
    if (!this.message || this.message === 'Ground') this.message = 'Placed contact and water not in yet';
    const land = () => travel.sphere(sphere.id)?.land;
    const drawn = (way: Vector3) => { const now = land(); return now && drawnOf(now, sphere.radiusM, way); };
    const gravity = walkingGravityMS2(sphere), eye = travel.place(ground).at;
    if (!drawn(unit(eye)) && !solid?.height) { this.message = 'Waiting for ground'; return; }
    if (this.feet?.name !== ground.id) this.feet = new Feet(ground.id, {
      radiusM: sphere.radiusM, figure: standingOn(sphere), gravity, version: () => heldCount,
      height: way => drawn(way)?.high ?? solid?.height?.(way) ?? solid?.levelM?.(way) ?? 0,
      uncertainM: way => land() ? drawn(way)?.slack ?? NOT_MADE : 0,
    }, EYES);
    const to = walked(
      this.feet, travel.stars.frame!, ground, eye, this.rows(),
      { ...v, pace: this.pace.walkingMs }, [], dt * STEPS,
    );
    if (to) this.put(to, ground);
  }

  private walkThroughContact(travel: BareTravel, { ground, sphere }: Under, move: Move): boolean {
    const { contact } = this, here = travel.stars.address, stage = travel.stars.frame;
    if (!contact || !here?.star.in || !stage) return false;
    const address = placeKey({ galaxy: galaxyKey(here.galaxy), star: here.star.in, body: sphere.id });
    const at = () => this.walking && this.travel === travel && this.under()?.ground.id === ground.id ? travel.ground(sphere.id) : undefined;
    const metres = ground.unitPc * parsecM, rows = this.rows();
    const ahead = unit(convertVector(scale(rows[2], -1), stage, ground)), right = unit(convertVector(rows[0], stage, ground));
    const eye = () => { const frame = at(); return frame ? scale(travel.place(frame).at, metres) : undefined; };
    heard(contact.enqueue({ address, moment: this.session.clock.now, ahead, right, move: { ...move, pace: this.pace.walkingMs }, gravityMS2: walkingGravityMS2(sphere) }, eye, result => {
      if (!result.ok) { this.message = sayFault(result.error); this.session.markDirty(); return; }
      const frame = at();
      if (!frame) return;
      const offset = scale(result.value.eyeM, 1 / metres);
      const up = unit(convertVector(plumbUp(sphere.land?.datum, unit(offset)), frame, travel.stars.frame ?? stage));
      this.message = result.value.floating ? 'Floating' : 'Ground';
      this.put({ at: offset, rows: upright(this.rows(), up, 1) }, frame);
    }), 'Walking contact');
    return true;
  }

  private fly(to: Pose, centre: Vector3, radius: number, end?: () => void, over?: string) {
    this.trip = new BareCourse(this.travel!, to, centre, radius, end, undefined, over === undefined ? undefined : this.travel!.surfaceM(over));
    this.session.markDirty();
  }

  flyAddress(to: Pose, centre: Vector3, radius: number, frame: Frame, lensDeg?: number, over?: string, about?: string) {
    this.still();
    clearLock(this.camera);
    this.trip = new BareCourse(this.travel!, to, centre, radius, () => { this.about = about; }, frame, over === undefined ? undefined : this.travel!.surfaceM(over));
    if (lensDeg !== undefined) Object.assign(this.camera, flightLens(this.camera, lensDeg));
    this.session.markDirty();
    return this.trip.seconds;
  }

  standOn(ground: Frame, radiusM: number, clearanceM: number, up: Vector3, heightM?: number) { this.stand = { ground, radiusM, clearanceM, up, heightM: heightM ?? 0, told: heightM !== undefined }; }

  // source: OURS, the eye stands over the ground that is drawn, in the same picture, so it can neither sink in nor float, and goes where that ground goes; until ground is drawn it stands as high as the charter tells. Higher up than any ground reaches it keeps the first height that it is told, for no ground can come to it there
  follow(guessM?: number) {
    const { stand, trip, travel } = this;
    if (!stand || !travel || stand.told && stand.clearanceM > WAIT_HIGH_M) return;
    const ground = travel.flightFrames().known.find(({ id }) => id === stand.ground.id) ?? stand.ground;
    const at = travel.place(ground).at, overM = Math.max(stand.clearanceM, len(at) - stand.radiusM - stand.heightM), { feet } = this.session.flat?.answer?.reading ?? {};
    const drawn = feet?.find(({ frame, eye }) => frame === ground.id && len(add(unit(eye), stand.up, -1)) * stand.radiusM <= overM * NEAR_GOAL), heightM = drawn?.heightM ?? guessM;
    if (heightM === undefined) return;
    const byM = heightM - stand.heightM;
    stand.told = true;
    if (Math.abs(byM) * cameraFocalPx(this.camera) <= UNSEEN_PX * stand.clearanceM) return;
    stand.heightM = heightM;
    if (trip) { trip.lift(scale(convertVector(stand.up, ground, travel.stars.frame ?? ground), byM)); return; }
    this.put({ at: scale(unit(at), stand.radiusM + heightM + stand.clearanceM), rows: this.rows() }, ground);
  }

  get standsM() { return this.stand?.heightM; }

  finishLandingLeg() {
    if (this.descending && !this.trip) this.descend();
    const plannedS = this.finishCourse();
    if (this.descending && !this.trip) this.descend();
    return plannedS;
  }

  finishCourse() {
    const trip = this.trip;
    if (!trip) return;
    this.trip = undefined;
    trip.finish();
    trip.end?.();
    return trip.seconds;
  }

  // source: OURS, a picture holds up to 30 steps of the hands; the eye is set and its star's scene made once for all of them, for a slow picture would else make the next one slower
  shown() {
    this.trip?.show();
    if (!this.flown) return;
    this.flown = false;
    this.travel?.stars.update();
  }

  halt() {
    this.trip?.show();
    this.trip = undefined;
    this.stand = undefined;
    this.descending = false;
    this.glide = 0;
    if (this.camera.flyVel) this.camera.flyVel = [0, 0, 0];
  }

  private still() { this.session.unreached = undefined; this.halt(); this.walking = false; this.about = undefined; this.feet = undefined; this.contact?.clear(); }

  go(id: string, from?: Vector3) {
    const travel = this.travel!;
    const place = travel.berth(id, from ?? this.pose().at);
    if (!place.ok) { this.message = place.error.message; return false; }
    const choice = travel.choose(id);
    if (!choice.ok) { this.message = choice.error.message; return false; }
    this.still();
    const berth = place.value, ball = id ? travel.sphere(id)! : undefined;
    this.fly({ at: berth.at, rows: rowsOf(berth.rows) }, ball?.position ?? [0, 0, 0], ball?.radiusM ?? 0, () => { this.about = id; }, id || undefined);
    return true;
  }

  land() {
    const travel = this.travel;
    if (!travel) return false;
    if (!travel.land) {
      const id = this.nearestHere();
      if (!id) { this.message = 'No ground here'; return false; }
      const choice = travel.choose(id);
      if (!choice.ok) { this.message = choice.error.message; return false; }
    }
    this.still();
    this.descending = true;
    this.message = 'Landing';
    this.session.markDirty();
    return true;
  }

  private descend() {
    const travel = this.travel!, id = travel.target, sphere = travel.sphere(id), ground = travel.ground(id);
    if (!sphere?.land || !ground) return;
    const eye = travel.place(ground).at, way = unit(eye), highM = travel.heightM(id, way), altitudeM = len(eye) - sphere.radiusM, levelM = figureRiseM(sphere.land.datum, sphere.radiusM, way);
    if (highM !== undefined && altitudeM - highM <= 3 * EYES) {
      this.descending = false;
      this.walking = true;
      this.pace.ontoFeet();
      this.message = 'Ground';
      this.session.markDirty();
      return;
    }
    if (highM === undefined && altitudeM - levelM <= 1.2 * WAIT_HIGH_M) { this.message = 'Waiting for ground'; this.session.markDirty(); return; }
    const from = this.pose(), up = unit(add(from.at, sphere.position, -1)), radiusM = sphere.radiusM + (highM ?? levelM), level = unit(convertVector(plumbUp(sphere.land.datum, way), ground, travel.stars.frame!));
    const overM = highM === undefined ? WAIT_HIGH_M : EYES;
    this.fly({ at: add(sphere.position, up, radiusM + overM), rows: horizon(from.rows, level) }, sphere.position, radiusM, undefined, id);
  }

  toggleFly() {
    if (this.walking) {
      this.walking = false;
      this.feet = undefined;
      this.contact?.clear();
      this.camera.flyVel = [0, 0, 0];
      this.pace.fromFeet();
    } else if (this.under() && this.mode === 'fly') {
      this.halt();
      this.walking = true;
      this.pace.ontoFeet();
    }
    this.session.markDirty();
  }

  async act(said: Said['struck'][number], at?: readonly [number, number]) {
    const travel = this.travel;
    if (said === 'orbit') {
      this.still();
      if (travel) this.go(travel.target);
      else if (this.camera.mode === 'fly') enterOrbitFromFly(this.camera);
    } else if (said === 'fly') {
      this.still();
      if (!travel) enterFlyFromOrbit(this.camera);
    } else if (said === 'stop') this.halt();
    else if (said === 'level') {
      const under = this.under();
      if (under) this.put({ ...this.pose(), rows: upright(this.rows(), under.up, 1) });
    } else if (said === 'centre' && at && !travel) { await this.pick(at[0], at[1]); return; }
    this.session.markDirty();
  }

  async pick(xPx?: number, yPx?: number, kind?: 'star' | 'galaxy', turn?: () => Promise<void>) {
    if (this.travel?.stars.frame || this.trip) return false;
    const found = await findFlight(this.session, xPx === undefined || yPx === undefined ? undefined : [xPx, yPx], kind, turn);
    if (this.travel?.stars.frame || this.trip) return false;
    if (!found.ok) { this.message = found.error.say; return false; }
    const hit = found.value;
    if (!hit) { this.message = kind === 'galaxy' ? 'No galaxy here' : 'No star here'; return false; }
    if ('star' in hit) return this.open(hit.star, hit.travel);
    else {
      this.still();
      this.trip = BareCourse.toGalaxy(this.session, hit.travel, hit.axes);
      this.session.markDirty();
      this.message = '';
    }
    return true;
  }

  private outward(): Vector3 {
    const centre = this.travel!.galaxyCentre();
    return [-centre[0], -centre[1], -centre[2]];
  }

  private arrive() { this.go('', this.outward()); }

  private async enter(travel: BareTravel, star: Parameters<BareTravel['stars']['open']>[0]) {
    const opened = travel.stars.open(star);
    const dated = await opened.ready;
    if (dated && !dated.ok) {
      this.message = sayFault(dated.error);
      return false;
    }
    const choice = travel.choose('');
    if (!choice.ok) this.message = choice.error.message;
    return choice.ok;
  }

  private nearestHere() {
    const travel = this.travel!, eye = travel.place().at;
    let best: string | undefined, bestM = Infinity;
    for (const { id } of travel.grounded) {
      const ball = travel.sphere(id)!, away = add(eye, ball.position, -1), distanceM = len(away) - (travel.surfaceM(id)?.(unit(away)) ?? ball.radiusM);
      if (distanceM < bestM) { best = id; bestM = distanceM; }
    }
    return best;
  }

  async open(star: Parameters<BareTravel['stars']['open']>[0], found?: BareTravel) {
    if (!await this.enter(await this.session.visit(found), star)) return false;
    this.arrive();
    this.message = '';
    return true;
  }

  over(id: string, latitudeDeg: number, longitudeDeg: number) {
    const travel = this.travel!, sphere = travel.sphere(id), ground = travel.ground(id);
    if (!sphere || !ground) return;
    const choice = travel.choose(id);
    if (!choice.ok) { this.message = choice.error.message; return; }
    this.still();
    const lat = latitudeDeg * Math.PI / 180, lon = longitudeDeg * Math.PI / 180;
    const up = unit(convertVector(
      [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)],
      ground, travel.stars.frame!,
    ) as Vector3);
    const radiusM = sphere.radiusM;
    this.fly(
      { at: add(sphere.position, up, radiusM + WAIT_HIGH_M), rows: horizon(this.pose().rows, up) },
      sphere.position, radiusM, () => { this.land(); },
    );
  }

  async nearestGround() {
    let id = this.travel?.stars.system ? this.nearestHere() : undefined, from: Vector3 | undefined;
    if (!id) {
      const outside = !this.travel?.stars.system;
      const travel = await this.session.visit();
      const at = cameraPlace(this.camera, this.session.flightFrames());
      const eye = this.camera.mode === 'fly'
        ? convert(at, this.session.flightFrames().scene).offset
        : cameraEye(this.camera);
      const star = await travel.nearestGroundedStar(eye);
      await nextTurn();
      if (!star) {
        if (!travel.stars.system) this.session.leave();
        this.message = 'No world with ground found near';
        return false;
      }
      this.still();
      if (!await this.enter(travel, star)) return false;
      id = this.nearestHere();
      if (!id) { this.arrive(); this.message = 'No ground here'; return false; }
      if (outside) from = this.outward();
    }
    if (!this.go(id, from)) return false;
    this.message = '';
    return true;
  }

  leave() {
    const travel = this.travel;
    if (!travel?.stars.frame) return;
    this.still();
    this.message = '';
    const view = travel.galaxyView();
    this.fly({ at: view.at, rows: rowsOf(view.rows) }, [0, 0, 0], 0, () => {
      this.session.leave();
      enterOrbitFromFly(this.camera);
    });
  }
}
