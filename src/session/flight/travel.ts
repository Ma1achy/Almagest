import { cameraFocalPx, cameraPlace, cameraRotationMatrix, mat3ToQuat, orbitRotationMatrix, ride, type FlightFrames } from '../../core/camera/state';
import { at, convert, settle, type Frame, type Vec3 } from '../../core/camera/frames';
import { drawnOf, systemFrames, type BodyScene } from '../../engine/worlds/scene';
import { surfaceOf } from '../../engine/worlds/system/index';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../makers/galaxy/types';
import { systemReachM } from '../../engine/worlds/system/reach';
import { systemOfFrame } from '../../engine/worlds/system/records';
import { groundOf } from '../../engine/surface/frame';
import { cross, dot, len, spin, unit } from '../../journey/orbits/vec';
import type { Body, StarSystem } from '../../universe/systems/record';
import { commonIn } from '../../universe/common';
import { makeDefaultObs } from '../defaults';
import { readSystem, seedSystem, StarSystemHost, type SavedSystem } from '../star-systems/system';
import { groundHeld } from '../things/held-ground';
import { galaxyDistance } from './galaxy-eye';
import { causeChainAt } from '../inquiry/causes';
import type { BareSession } from '../index';

/** Where the eye is in a frame, and the picture's right, down and way back on the scene's axes. */
export interface Place { at: Vec3; rows: number[] }

/** Has this body ground to stand on? A ball of gas has none. */
export function hasGround(system: StarSystem, body: Body) {
  if (body.kind === 'star' || body.make === 'giant' || body.make === 'neptune') return false;
  const { land, planet } = surfaceOf(system, body);
  return !!land && !planet?.giant;
}

// source: nearest star systems looked through for a world with ground
const STARS_SEARCHED = 200;

/** A visit to a star of the scene and its worlds, from the bare page. */
export class BareTravel {
  readonly stars = new StarSystemHost(this);
  readonly obs = makeDefaultObs();
  private frames: FlightFrames;
  private frameTime?: BodyScene['time'];
  private body = '';
  private readonly outside;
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
  /** The worlds of this system that can be landed on. */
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

  /** Ground that the worker made, to stand on. */
  learn(news: unknown) { groundHeld.learn(news); }
  buffers() { return groundHeld.buffers(); }

  flightFrames() { return this.frames; }

  syncClock() {
    if (this.frameTime !== undefined && this.frameTime !== this.clock.now) this.stars.update();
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
    return !!star;
  }

  /** The star under a point of the picture, as its system is made from. */
  find(xPx: number, yPx: number) {
    const star = this.stars.starAt(xPx, yPx);
    return star ? this.stars.ofStar(star) : undefined;
  }

  pick(xPx: number, yPx: number) {
    const star = this.find(xPx, yPx);
    if (!star) return false;
    this.stars.open(star);
    this.go('');
    return true;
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

  /** The nearest star about whose worlds there is ground, but for the one one is at. */
  nearestGroundedStar(eye: readonly number[]): SavedSystem | undefined {
    const how = commonIn(this.obs), own = this.stars.saved?.seed;
    for (const star of this.stars.stars(this.placeAmongStars(eye), STARS_SEARCHED)) {
      if (star.seed === own) continue;
      const saved = this.stars.withElements({ ...star, mass: 1, star: true });
      const system = seedSystem(saved, how);
      if (system.bodies.some(body => hasGround(system, body))) return saved;
    }
  }

  sphere(id: string) { return this.stars.scene?.spheres.find(s => s.id === id) ?? (id ? this.stars.ball(id) : undefined); }
  ground(id: string): Frame | undefined {
    const scene = this.stars.scene;
    return scene ? this.frames.known.find(f => f.id === groundOf(scene, id)) : undefined;
  }

  /** The eye in a frame, the system's by default. */
  place(frame: Frame = this.stars.frame ?? this.frames.scene): Place & { frame: Frame } {
    const at = convert(cameraPlace(this.camera, this.frames), frame).offset;
    return { frame, at: [...at] as Vec3, rows: Array.from(cameraRotationMatrix(this.camera)) };
  }

  /** Height of the ground, m over the ball, under a way from its middle on its own axes; none until a page of it is there. */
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

  /** From where a body, or with no id the whole system, is seen whole; `from`: the side it is seen from. */
  berth(id: string, from?: readonly number[]): Place {
    const sphere = id ? this.stars.ball(id) : undefined;
    if (id && !sphere) throw Error('Choose a body in this system');
    const reachM = sphere ? sphere.radiusM : systemReachM(systemOfFrame(this.place().frame));
    const { camera } = this, rotation = orbitRotationMatrix(camera);
    // source: tangent cone of a sphere fitted to the short side of the canvas
    const half = Math.atan(Math.min(camera.width, camera.height) / (2 * cameraFocalPx({ ...camera, mode: 'fly' })));
    const distanceM = reachM / Math.sin(half), centre = sphere?.position ?? [0, 0, 0];
    let rows = Array.from(rotation), back = rows.slice(6, 9) as Vec3;
    if (from) {
      // The least turn from the usual side to that one: the picture keeps its hand.
      const to = unit(from.map((x, i) => x - centre[i]!) as Vec3), axis = cross(back, to), sin = len(axis);
      if (len(to) > 0) {
        const about = sin > 1e-9 ? unit(axis) : rows.slice(0, 3) as Vec3, angle = Math.atan2(sin, dot(back, to));
        rows = [0, 3, 6].flatMap(k => spin(rows.slice(k, k + 3) as Vec3, about, angle));
        back = to;
      }
    }
    return { at: back.map((x, i) => centre[i]! + x * distanceM) as Vec3, rows };
  }

  galaxyView(): Place {
    const rows = Array.from(orbitRotationMatrix(this.camera)), distance = galaxyDistance(this.camera);
    const eye = at(this.outside.scene, rows.slice(6).map(x => x * distance) as Vec3);
    return { at: convert(eye, this.stars.frame!).offset, rows };
  }

  /** Where the middle of the galaxy is, in the system's frame. */
  galaxyCentre() { return convert({ frame: this.outside.scene, cell: [0, 0, 0], offset: [0, 0, 0] }, this.stars.frame!).offset; }

  /** A body as the one gone to, held in the picture faint or not. */
  choose(id: string) {
    if (id && !this.stars.ball(id)) throw Error('Choose a body in this system');
    this.body = id;
    if (id) this.stars.keep(id);
  }

  /** At once beside a body; the page flies there instead (app/flight/steer.ts). */
  go(id: string) {
    const berth = this.berth(id);
    this.choose(id);
    this.put(berth);
  }

  leave() {
    this.stars.close();
  }
}
