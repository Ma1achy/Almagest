import { noteFault } from '../../core/workers/spawn';
import { failed, succeeded, type Result } from '../../core/result';
import { cameraFocalPx, cameraPlace, cameraRotationMatrix, orbitRotationMatrix, ride } from '../../engine/render/camera/flight/state';
import { mat3ToQuat } from '../../core/physics/frames/rotation';
import type { Reframed } from '../../core/physics/frames/reframe';
import { type FlightFrames } from '../../core/physics/frames/flight';
import { positionAt, convert, settle, type Frame, type Vec3 } from '../../core/physics/frames/coordinates';
import { drawnOf, systemFrames, type BodyScene } from '../../engine/simulate/worlds/scene';
import { surfaceOf } from '../star-systems/scene';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../makers/cosmos/galaxy/types';
import { systemReachM } from '../../engine/simulate/worlds/system/reach';
import { recordSystem, systemOfFrame } from '../../engine/run/worlds/records';
import { groundOf } from '../../engine/simulate/surface/frame';
import { cross, dot, len, spin, unit } from '../../core/math/vec';
import type { Body, StarSystem } from '../../universe/systems/record';
import { commonIn } from '../../universe/common';
import { makeDefaultObs } from '../../engine/render/camera/defaults';
import { readSystem, seedSystem, StarSystemHost, type SavedSystem } from '../star-systems/system';
import { groundHeld } from '../things/held-ground';
import { galaxyDistance } from './galaxy-eye';
import { causeChainAt } from '../inquiry/causes';
import { nextTurn } from '../../core/workers/turn';
import type { BareSession } from '../index';

type BodyFault = { kind: 'body'; id: string; message: string };
const missingBody = (id: string): Result<never, BodyFault> => failed({ kind: 'body', id, message: 'Choose a body in this system' });

export interface Place { at: Vec3; rows: number[] }

export function hasGround(system: StarSystem, body: Body) {
  if (body.kind === 'star' || body.make === 'giant' || body.make === 'neptune') return false;
  const { land, planet } = surfaceOf(system, body);
  return !!land && !planet?.giant;
}

// source: nearest star systems looked through for a world with ground
const STARS_SEARCHED = 200;

export class BareTravel {
  readonly stars = new StarSystemHost(this);
  readonly obs = makeDefaultObs();
  private frames: FlightFrames;
  private frameTime?: BodyScene['time'];
  private body = '';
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
  get target() { return this.body; }
  get land() { return this.sphere(this.body)?.land; }
  get grounded() { const s = this.stars.system; return s ? s.bodies.filter(b => hasGround(s, b)) : []; }

  causeChain(depthBar?: number) {
    const system = this.stars.system, body = system?.bodies.find(b => b.id === this.body);
    if (!system || !body || body.kind === 'star') return undefined;
    const rotation = orbitRotationMatrix(this.camera);
    return causeChainAt(system, body, [rotation[6]!, rotation[7]!, rotation[8]!], { depthBar });
  }

  constructor(private readonly session: BareSession, seed: number) {
    this.obs.universeSeed = seed;
    this.obs.universeAt = session.address;
    this.frames = this.outside = session.flightFrames();
  }

  learn(news: unknown) { groundHeld.learn(news); }
  buffers() { return groundHeld.buffers(); }

  flightFrames() { return this.frames; }

  followGalaxy(moved: Reframed) {
    this.outside = moved.flight(this.outside);
    this.frames = moved.flight(this.frames);
    const { frame, scene, system } = this.stars;
    if (!frame || !system) return;
    this.stars.frame = recordSystem(moved.frame(frame), system);
    if (!scene) return;
    this.stars.scene = { ...scene, frame: moved.frame(scene.frame) };
    if (this.session.gpu.bodies === scene) this.session.gpu.bodies = this.stars.scene;
  }

  private checkedTime?: BodyScene['time'];
  syncClock() {
    const time = this.clock.now;
    if (this.checkedTime === time) return;
    this.checkedTime = time;
    this.stars.update();
  }

  showSystem(scene: BodyScene, shown: boolean) {
    const local = systemFrames(scene);
    this.frames = { ...local, scene: this.outside.scene, known: [...this.outside.known, ...local.known] };
    if (this.frameTime !== undefined && this.frameTime !== scene.time) ride(this.camera, this.frames);
    this.frameTime = scene.time;
    this.session.gpu.bodies = shown ? scene : null;
    this.session.markDirty();
  }

  setBodies(scene: BodyScene | null) {
    if (scene) this.showSystem(scene, true);
    else {
      this.frames = this.outside;
      this.frameTime = undefined;
      this.session.gpu.bodies = null;
      this.session.markDirty();
    }
  }

  visitSaved(saved: unknown): boolean {
    const star = readSystem(saved);
    if (star) this.stars.open(star);
    return !!star && !!this.stars.system;
  }

  find(xPx: number, yPx: number) {
    const star = this.stars.starAt(xPx, yPx);
    return star ? this.stars.ofStar(star) : undefined;
  }

  pick(xPx: number, yPx: number) {
    const star = this.find(xPx, yPx);
    if (!star) return false;
    this.stars.open(star);
    return this.go('');
  }

  private placeAmongStars(eye: readonly number[]): readonly number[] {
    if (this.stars.system) return eye;
    const far: number[] = [];
    for (const block of this.renderer.heldStars()) for (let o = 0; o + RADIATIVE_SPLAT_3D_FLOATS <= block.length; o += RADIATIVE_SPLAT_3D_FLOATS) far.push(Math.hypot(block[o]!, block[o + 1]!, block[o + 2]!));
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
    return { frame, at: [...at] as Vec3, rows: Array.from(cameraRotationMatrix(this.camera)) };
  }

  heightM(id: string, way: Vec3) {
    const sphere = this.sphere(id);
    return sphere?.land ? drawnOf(sphere.land, sphere.radiusM, way)?.high : undefined;
  }

  put({ at, rows }: Place, frame: Frame = this.stars.frame ?? this.frames.scene) {
    const { camera } = this, place = settle({ frame, cell: [0, 0, 0], offset: [...at] }, this.frames.known);
    const flyPos = [...convert(place, this.frames.scene).offset] as Vec3;
    Object.assign(camera, { mode: 'fly', winding: 1, flyPos, place: { at: place, flyPos: [...flyPos] }, flyQuat: mat3ToQuat(rows), flyVel: [0, 0, 0], goToFlight: null, aim: undefined, flyBankRad: 0 });
    this.stars.update();
    this.session.markDirty();
  }

  berth(id: string, from?: readonly number[]): Result<Place, BodyFault> {
    const sphere = id ? this.stars.ball(id) : undefined;
    if (id && !sphere) return missingBody(id);
    const reachM = sphere ? sphere.radiusM : systemReachM(systemOfFrame(this.place().frame));
    const { camera } = this, rotation = orbitRotationMatrix(camera);
    // source: tangent cone of a sphere fitted to the short side of the canvas
    const half = Math.atan(Math.min(camera.width, camera.height) / (2 * cameraFocalPx({ ...camera, mode: 'fly' })));
    const distanceM = reachM / Math.sin(half), centre = sphere?.position ?? [0, 0, 0];
    let rows = Array.from(rotation), back = rows.slice(6, 9) as Vec3;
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
    return { at: convert(eye, this.stars.frame!).offset, rows };
  }

  galaxyCentre() { return convert({ frame: this.outside.scene, cell: [0, 0, 0], offset: [0, 0, 0] }, this.stars.frame!).offset; }

  choose(id: string): Result<void, BodyFault> {
    if (id && !this.stars.ball(id)) return missingBody(id);
    this.body = id;
    if (id) this.stars.keep(id);
    return succeeded(undefined);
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
    this.stars.close();
  }
}
