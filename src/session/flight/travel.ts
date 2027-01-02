import { figureRiseM, standingOn } from '../../makers/land/planet-sites/land/ground/datum';
import { SEARCH_DWELL_MS } from '../../engine/run/level/forecast';
import { referenceAt, starNote } from '../../search/distance/notes';
import type { LandingWish } from '../things/landing';
import { flightLens } from '../../engine/render/camera/flight/field-of-view';
import { heard, noteFault } from '../../core/workers/spawn';
import { failed, succeeded, type Result } from '../../core/result';
import { cameraFocalPx, cameraPlace, cameraRotationMatrix, orbitRotationMatrix, ride } from '../../engine/render/camera/flight/state';
import { cameraQuaternionFromRows } from '../../engine/render/camera/flight/orientation';
import { Reframed } from '../../core/physics/frames/reframe';
import { type FlightFrames } from '../../core/physics/frames/flight';
import { positionAt, convert, convertVector, settle, type Frame, type Vec3 } from '../../core/physics/frames/coordinates';
import { drawnOf, type BodyScene } from '../../engine/simulate/worlds/scene';
import { hasGround } from '../star-systems/surface';
import { STELLAR_POINT_FLOATS } from '../../makers/cosmos/galaxy/types';
import { systemReachM } from '../../engine/simulate/worlds/system/reach';
import { groundOf } from '../../engine/simulate/surface/frame';
import { cross, dot, len, spin, unit } from '../../core/math/vec';
import { commonIn } from '../../universe/common';
import type { AnswerFault, PlaceAsked } from '../../universe/address/faces';
import { makeDefaultObs } from '../../engine/render/camera/defaults';
import { readSystem, seedSystem, type SavedSystem } from '../star-systems/system';
import { FlightSystems } from './systems';
import { groundHeld } from '../things/held-ground';
import { galaxyDistance } from './galaxy-eye';
import { nextTurn } from '../../core/workers/turn';
import { designSystem } from '../worlds/design/soon';
import { seatOf, type Design } from '../worlds/design/scene';
import { placeKey } from '../../universe/address/place-key';
import { sayFault } from '../plug/register';
import { systemFaces } from '../star-systems/births/reader';
import { systemDateWithPieces } from '../star-systems/births/dated';
import { atPlace } from '../../engine/run/fields/addressed';
import { magnetismAt } from '../star-systems/ovals';
import { untilLoaded } from '../until-loaded';
import type { BareSession } from '../index';

type BodyFault = { kind: 'body'; id: string; message: string };
const missingBody = (id: string): Result<never, BodyFault> => failed({ kind: 'body', id, message: 'Choose a body in this system' });

export interface Place { at: Vec3; rows: number[] }

// source: nearest star systems looked through for a world with ground
const STARS_SEARCHED = 200;

const turnedRows = (rows: ArrayLike<number>, from: Frame | null, to: Frame | null) => from && to
  ? [0, 3, 6].flatMap(k => unit(convertVector([rows[k]!, rows[k + 1]!, rows[k + 2]!], from, to))) : Array.from(rows);

export class BareTravel {
  readonly stars = new FlightSystems(this);
  readonly obs = makeDefaultObs();
  private frames: FlightFrames;
  private frameTime?: BodyScene['time'];
  private readonly targetsByStar = new WeakMap<FlightSystems['focus'], string>();
  private outside: FlightFrames;
  get camera() { return this.session.camera; }
  get clock() { return this.session.clock; }
  get params() { return this.session.params; }
  get changes() { return this.session.changes; }
  get activeScenario() { return { id: this.session.address }; }
  get renderer() {
    const { flat, address, structure } = this.session;
    return { structure: structure ?? null, getStructureAnchors: () => structure?.anchors ?? [],
      heldStars: () => flat?.heldStars(address) ?? [] };
  }
  get targets() { return this.stars.system?.bodies ?? []; }
  get target() { return this.targetsByStar.get(this.stars.focus) ?? ''; }
  get land() { return this.sphere(this.target)?.land; }
  get grounded() { const s = this.stars.system; return s ? s.bodies.filter(b => hasGround(s, b)) : []; }

  private causes?: typeof import('../inquiry/causes');
  private causesAsked = false;
  private causesSoon() {
    if (!this.causesAsked) heard(untilLoaded('The causes of a world', () => import('../inquiry/causes')).then(causes => { this.causes = causes; this.session.markDirty(); }), 'The causes of a world');
    this.causesAsked = true;
    return this.causes;
  }
  causeChain(depthBar?: number) {
    const system = this.stars.system, body = system?.bodies.find(b => b.id === this.target);
    if (!system || !body || body.kind === 'star') return undefined;
    const rotation = orbitRotationMatrix(this.camera);
    return this.causesSoon()?.causeChainAt(system, body, [rotation[6]!, rotation[7]!, rotation[8]!], this.clock.now, { depthBar });
  }

  constructor(private readonly session: BareSession, private readonly seed: number, outside = session.flightFrames()) {
    this.obs.universeSeed = seed;
    this.obs.universeAt = outside.scene.id;

    this.frames = this.outside = outside;
  }

  private reader?: { key: string; take: ReturnType<typeof systemFaces> };
  private faces() {
    const how = commonIn(this.obs), key = JSON.stringify(how);
    if (this.reader?.key !== key) this.reader = { key, take: systemFaces({ seed: this.seed, how }) };
    return this.reader.take;
  }
  readDate(asked: PlaceAsked) { return systemDateWithPieces(this.faces(), asked); }
  readMagnetism(asked: PlaceAsked) { return magnetismAt(this.faces(), asked); }
  readLand(asked: PlaceAsked) { return atPlace(this.faces(), 'world-land', asked); }
  dateFault(fault: AnswerFault) { this.session.notice(sayFault(fault)); }

  learn(news: unknown) { groundHeld.learn(news); }
  buffers() { return groundHeld.buffers(); }

  flightFrames() { return this.frames; }

  inScene(outside: FlightFrames) {
    this.outside = outside;
    this.obs.universeAt = outside.scene.id;
    this.showSystem();
  }

  followGalaxy(moved: Reframed) {
    this.outside = moved.flight(this.outside);
    this.frames = moved.flight(this.frames);
    this.stars.follow(moved);
    this.session.gpu.bodies = this.stars.inPicture ? this.stars.scene : null;
  }

  private advancing = false;
  private checkedTime?: BodyScene['time'];
  syncClock() {
    const time = this.clock.now;
    if (this.checkedTime === time && !this.stars.piecesOwed) return;
    this.checkedTime = time;
    this.advancing = true;
    this.stars.advance();
    this.advancing = false;
    if (this.stars.size) this.showSystem();
  }

  showSystem() {
    if (this.advancing) return;
    this.frames = this.stars.frames(this.outside);
    // source: a walk of the page in Node (2 January 2027), a system at a new date comes some turns after the clock, and an eye that was carried before it came stayed 172,137 radii behind its moon
    const time = this.stars.scene?.time ?? this.clock.now;
    if (this.frameTime !== undefined && this.frameTime !== time) ride(this.camera, this.frames);
    this.frameTime = time;
    this.session.gpu.bodies = this.stars.inPicture ? this.stars.scene : null;
    this.session.markDirty();
  }

  setBodies() { this.showSystem(); }

  async visitSaved(saved: unknown): Promise<boolean> {
    if (typeof saved === 'object' && saved && 'design' in saved && typeof saved.design === 'string') {
      const design = await designSystem(saved.design);
      if (!design) return false;
      this.openDesign(design);
      return true;
    }
    const star = readSystem(saved);
    if (star) this.stars.open(star);
    return !!star && !!this.stars.frame;
  }

  openDesign(design: Design) {
    const host = this.stars.openDesign(design);
    if (host.frame!.parent!.parent!.id !== this.session.address) heard(this.seat(design), 'The galaxy round ' + design.name);
    return host;
  }
  underWay = () => false;
  private async seat(design: Design) {
    const here = () => this.session.travel === this && this.stars.focus.design === design;
    const axes = await this.session.axesNear(design.home.wish, here);
    if (!axes) return;
    if (!axes.ok) { this.session.notice(axes.error.message); return; }
    while (here() && this.underWay()) await nextTurn();
    if (!here()) return;
    const stood = this.place(), { flyVel } = this.camera;
    this.session.useAxes(axes.value);
    this.stars.follow(new Reframed(seatOf(design, axes.value.frame)));
    this.showSystem();
    this.put(stood);
    this.camera.flyVel = flyVel;
  }

  find(xPx: number, yPx: number) {
    const star = this.stars.starAt(xPx, yPx);
    return star ? this.stars.ofStar(star) : undefined;
  }

  private placeAmongStars(eye: readonly number[]): readonly number[] {
    if (this.stars.system) return eye;
    const far: number[] = [];
    for (const block of this.renderer.heldStars()) for (let o = 0; o + STELLAR_POINT_FLOATS <= block.length; o += STELLAR_POINT_FLOATS) far.push(Math.hypot(block[o]!, block[o + 1]!, block[o + 2]!));
    far.sort((a, b) => a - b);
    if (!far.length || Math.hypot(...eye) <= far[Math.floor(.99 * far.length)]!) return eye;
    const across = Math.hypot(eye[0]!, eye[1]!), half = far[far.length >> 1]!;
    return across ? [eye[0]! / across * half, eye[1]! / across * half, 0] : [half, 0, 0];
  }

  async nearestGroundedStar(eye: readonly number[]): Promise<SavedSystem | undefined> {
    const how = commonIn(this.obs), own = this.stars.saved?.seed;
    for (const star of this.stars.nearestFirst(this.placeAmongStars(eye), STARS_SEARCHED)) {
      if (star.seed === own) continue;
      const saved = this.stars.withElements({ ...star, mass: 1, star: true });
      const system = seedSystem(saved, how);
      await nextTurn();
      if (system.bodies.some(body => hasGround(system, body))) return saved;
    }
  }

  sphere(id: string) { return this.stars.scene?.spheres.find(s => s.id === id) ?? (id ? this.stars.ball(id) : undefined); }
  ground(id: string): Frame | undefined {
    const scene = this.stars.scene;
    return scene ? this.frames.known.find(f => f.id === groundOf(scene, id)) : undefined;
  }

  place(frame: Frame = this.stars.frame ?? this.frames.scene): Place & { frame: Frame } {
    const at = convert(cameraPlace(this.camera, this.frames), frame).offset;
    return { frame, at: [...at] as Vec3, rows: this.stageRows(cameraRotationMatrix(this.camera)) };
  }

  private stageRows(sceneRows: ArrayLike<number>) { return turnedRows(sceneRows, this.frames.scene, this.stars.frame); }

  heightM(id: string, way: Vec3) {
    const sphere = this.sphere(id);
    return sphere?.land ? drawnOf(sphere.land, sphere.radiusM, way)?.high : undefined;
  }

  surfaceM(id: string) {
    const sphere = this.sphere(id), stage = this.stars.frame, ground = this.ground(id), datum = sphere?.land?.datum;
    return sphere && stage && ground && datum ? (way: Vec3) => sphere.radiusM + figureRiseM(datum, sphere.radiusM, unit(convertVector(way, stage, ground))) : undefined;
  }

  put({ at, rows }: Place, frame: Frame = this.stars.frame ?? this.frames.scene) {
    const { camera } = this, place = settle({ frame, cell: [0, 0, 0], offset: [...at] }, this.frames.known);
    const flyPos = [...convert(place, this.frames.scene).offset] as Vec3;
    Object.assign(camera, { mode: 'fly', flyPos, place: { at: place, flyPos: [...flyPos] }, flyQuat: cameraQuaternionFromRows(turnedRows(rows, this.stars.frame, this.frames.scene)), flyVel: [0, 0, 0], goToFlight: null, aim: undefined, flyBankRad: 0 });
    this.stars.update();
    this.session.markDirty();
  }

  berth(id: string, from?: readonly number[], distanceFromCentreM?: number, lensDeg?: number): Result<Place, BodyFault> {
    const sphere = id ? this.stars.ball(id) : undefined;
    if (id && !sphere) return missingBody(id);
    const reachM = sphere ? sphere.radiusM + (standingOn(sphere)?.mostM ?? 0) : this.stars.system?.bodies.length ? systemReachM(this.stars.system) : this.stars.frame!.radius;
    const { camera } = this, rotation = orbitRotationMatrix(camera);
    // source: tangent cone of a sphere fitted to the short side of the canvas
    const half = Math.atan(Math.min(camera.width, camera.height) / (2 * cameraFocalPx(flightLens(camera, lensDeg))));
    const distanceM = distanceFromCentreM ?? reachM / Math.sin(half), centre = sphere?.position ?? [0, 0, 0];
    let rows = this.stageRows(rotation), back = rows.slice(6, 9) as Vec3;
    if (from) {
      const to = unit(from.map((x, i) => x - centre[i]!) as Vec3), axis = cross(back, to), sin = len(axis);
      if (len(to) > 0) {
        const about = sin > 1e-9 ? unit(axis) : rows.slice(0, 3) as Vec3, angle = Math.atan2(sin, dot(back, to));
        rows = [0, 3, 6].flatMap(k => spin(rows.slice(k, k + 3) as Vec3, about, angle));
        back = to;
      }
    }
    return succeeded({ at: back.map((x, i) => centre[i]! + x * distanceM) as Vec3, rows });
  }

  galaxyView(): Place {
    const rows = Array.from(orbitRotationMatrix(this.camera)), distance = galaxyDistance(this.camera);
    const eye = positionAt(this.outside.scene, rows.slice(6).map(x => x * distance) as Vec3);
    return { at: convert(eye, this.stars.frame!).offset, rows: this.stageRows(rows) };
  }

  galaxyCentre() { return convert({ frame: this.outside.scene, cell: [0, 0, 0], offset: [0, 0, 0] }, this.stars.frame!).offset; }

  choose(id: string): Result<void, BodyFault> {
    if (id && !this.stars.ball(id)) return missingBody(id);
    this.targetsByStar.set(this.stars.focus, id);
    this.foresee(id);
    if (id) this.stars.keep(id);
    return succeeded(undefined);
  }

  landingWish(address: string): LandingWish | undefined {
    const id = this.target, scene = this.stars.scene, galaxy = scene?.frame.parent?.id;
    if (!id || !scene?.of || !galaxy || address !== placeKey({ galaxy, star: scene.of, body: id })) return;
    const sphere = this.sphere(id);
    if (!sphere || sphere.planet?.giant || sphere.land?.small || sphere.groundDesign) return;
    const star = starNote({ seed: this.seed, how: commonIn(this.obs), address: placeKey({ galaxy, star: scene.of }), moment: referenceAt(scene.of, this.clock.now) });
    return { frame: groundOf(scene, id), land: sphere.land, radiusM: sphere.radiusM, asked: { address, moment: this.clock.now }, star };
  }

  private foresee(id: string) {
    const scene = this.stars.scene, galaxy = scene?.frame.parent?.id;
    if (this.stars.focus.design) return;
    if (scene?.of && galaxy) this.session.expect('view', this.grounded.map(body => ({ address: placeKey({ galaxy, star: scene.of!, body: body.id }) })));
    const chosen = id && scene?.of && galaxy ? placeKey({ galaxy, star: scene.of, body: id }) : undefined;
    this.session.expect('chosen', chosen ? [{ address: chosen }] : []);
    this.session.anticipate(chosen ? { search: { address: chosen, dwellMs: SEARCH_DWELL_MS } } : undefined);
  }

  go(id: string) {
    const berth = this.berth(id);
    if (!berth.ok) { noteFault(berth.error.message, id); return false; }
    const chosen = this.choose(id);
    if (!chosen.ok) { noteFault(chosen.error.message, id); return false; }
    this.put(berth.value);
    return true;
  }

  leave() {
    this.session.anticipate();
    this.stars.close();
  }
}
