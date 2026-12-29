import { cameraFocalPx, mat3ToQuat, orbitRotationMatrix, type FlightFrames } from '../../core/camera';
import { at, convert, convertVector, type Frame, type Vec3 } from '../../core/frames';
import { drawnOf, systemFrames, type BodyScene } from '../../engine/body/scene';
import { groundOf } from '../../engine/surface/frame';
import { makeDefaultObs } from '../defaults';
import { StarSystemHost } from '../star-system';
import { groundHeld } from './held-ground';
import { causeChainAt } from './causes';
import type { BareSession } from './session';

// source: ui/engine.ts EYES, standing eye height
const EYE_M = 1.7;

/** A visit to a star of the scene, its worlds and their ground, from the bare page. */
export class BareTravel {
  readonly stars = new StarSystemHost(this);
  readonly obs = makeDefaultObs();
  private frames: FlightFrames;
  private body = '';
  private heightM = 0;
  private landing = false;
  landed?: () => void;
  private readonly outside;
  private readonly home;
  get camera() { return this.session.camera; }
  get clock() { return this.session.clock; }
  get params() { return this.session.params; }
  get activeScenario() { return { id: this.session.address }; }
  get renderer() {
    const { flat } = this.session;
    return { structure: flat?.structure ?? null, getStructureAnchors: () => flat?.structure?.anchors ?? [],
      heldStars: () => flat?.heldStars() ?? [] };
  }
  get targets() { return this.stars.system?.bodies ?? []; }
  get target() { return this.body; }
  get land() { return this.stars.scene?.spheres.find(s => s.id === this.body)?.land; }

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
    this.home = structuredClone(session.camera);
  }

  /** Ground that the worker made, to stand on. */
  learn(news: unknown) {
    groundHeld.learn(news);
    if (this.land) this.place();
  }
  buffers() { return groundHeld.buffers(); }

  flightFrames() { return this.frames; }

  showSystem(scene: BodyScene, shown: boolean) {
    const local = systemFrames(scene);
    this.frames = { ...local, scene: this.outside.scene, known: [...this.outside.known, ...local.known] };
    this.session.gpu.bodies = shown ? scene : null;
    this.session.markDirty();
  }

  setBodies(scene: BodyScene | null) {
    if (scene) this.showSystem(scene, true);
    else {
      this.frames = this.outside;
      this.session.gpu.bodies = null;
      this.session.markDirty();
    }
  }

  pick(xPx: number, yPx: number) {
    const star = this.stars.starAt(xPx, yPx);
    if (!star) return false;
    this.stars.open(this.stars.ofStar(star));
    this.go('');
    return true;
  }

  go(id: string) {
    const sphere = id && this.stars.ball(id);
    if (id && !sphere) throw Error('Choose a body in this system');
    this.body = id;
    this.landing = false;
    const reachM = sphere ? sphere.radiusM : Math.max(...this.stars.balls()!.map(b => Math.hypot(...b.position) + b.radiusM));
    const { camera } = this;
    camera.mode = 'fly';
    camera.winding = 1;
    // source: tangent cone of a sphere fitted to the short side of the canvas
    const half = Math.atan(Math.min(camera.width, camera.height) / (2 * cameraFocalPx(camera)));
    this.heightM = reachM / Math.sin(half) - (sphere ? reachM : 0);
    if (sphere) this.stars.keep(id);
    this.place();
  }

  zoom(factor: number) {
    this.landing = false;
    this.heightM = Math.max(EYE_M, this.heightM / factor);
    this.place();
  }

  landHere() {
    if (!this.land) return false;
    this.landing = true;
    this.place();
    return !this.landing;
  }

  place() {
    const { camera, stars, body } = this;
    if (!stars.frame) return;
    const rotation = orbitRotationMatrix(camera);
    const up: Vec3 = [rotation[6]!, rotation[7]!, rotation[8]!];
    const sphere = stars.scene?.spheres.find(s => s.id === body);
    const own = sphere && this.frames.known.find(f => f.id === groundOf(stars.scene!, body));
    const frame = own ?? stars.frame;
    const height = sphere?.land && drawnOf(sphere.land, sphere.radiusM, up);
    if (this.landing) {
      if (!height) return;
      this.heightM = EYE_M;
      this.landing = false;
      this.landed?.();
    }
    const distanceM = this.heightM + (sphere?.radiusM ?? 0) + (height?.high ?? 0);
    const origin = own || !sphere ? [0, 0, 0] : sphere.position;
    const eye = at(frame, up.map((x, i) => origin[i]! + x * distanceM) as Vec3);
    const flyPos = convert(eye, this.frames.scene).offset;
    camera.flyPos = flyPos;
    camera.place = { at: eye, flyPos: [...flyPos] };
    camera.flyQuat = mat3ToQuat([0, 3, 6].flatMap(i => this.axis(frame, [rotation[i]!, rotation[i + 1]!, rotation[i + 2]!])));
    stars.update();
    this.session.markDirty();
  }

  private axis(frame: Frame, v: Vec3) {
    const axis = convertVector(v, frame, this.frames.scene);
    return axis.map(x => x / Math.hypot(...axis));
  }

  leave() {
    this.stars.close();
    const { width, height } = this.camera;
    Object.assign(this.camera, this.home, { width, height, place: undefined });
  }
}
