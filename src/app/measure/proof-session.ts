import { cameraPlace, type CameraState } from '../../core/camera';
import { convertVector, type Frame, type Vec3 } from '../../core/frames';
import { renderDebugOverlay } from '../../engine/debug-overlay';
import type { BodyScene } from '../../engine/body/scene';
import { NO_FLY_INPUT, type RendererSession } from '../../session/renderer-session';
import { facing } from '../../ui/travel';
import { flyPose, loadUniversePlace, sharedCatalogue } from '../bench/load-place';
import { findPlace, stillLoading, type PlaceId } from '../bench/places';
import { OPTICS } from '../bench/scenarios';
import { SessionEngine } from '../bench/session-engine';
import { Missing } from './proof';
import { pixels } from './subject';
import type { Picture } from './picture';
import { Tap } from './tap';
import { RATE } from './scenes';

export class Visit {
  capture?: (p: Picture) => void;
  private readonly engine: SessionEngine;
  private readonly saved;
  private readonly debug;
  private readonly bodies;
  private readonly probe;
  private readonly frameSeconds;
  constructor(readonly session: RendererSession, readonly canvas: HTMLCanvasElement, readonly signal: AbortSignal,
    readonly widthPx: number, readonly note: (text: string) => void) {
    if (session.scriptedRafActive) throw Error('The camera is in use');
    if (!session.renderer.ready || !session.renderer.device) throw new Missing('WebGPU is unavailable');
    this.engine = new SessionEngine(session, canvas);
    this.debug = { ...session.debug };
    this.bodies = session.renderer.bodies;
    this.probe = session.renderer.gpu.probeArea;
    this.frameSeconds = session.frameSeconds;
    this.saved = this.engine.begin();
    session.renderer.gpu.probeArea = this.probe;
  }

  close() {
    const s = this.session;
    try {
      this.engine.end(this.saved);
      if (this.bodies && !this.saved.system) s.setBodies(this.bodies);
    } finally {
      s.scriptedRafActive = this.saved.scripted;
      s.renderer.gpu.probeArea = this.probe;
      s.frameSeconds = this.frameSeconds;
      Object.assign(s.debug, this.debug);
      s.markDirty();
    }
  }

  async open(id: PlaceId, debug = '') {
    const s = this.session, place = findPlace(id);
    this.signal.throwIfAborted();
    this.engine.setOptics(OPTICS[0]!);
    s.setObs({ preferHdrDisplay: false, exposureGlide: false });
    const loaded = await loadUniversePlace(s, place, { sky: sharedCatalogue(place.seed) });
    s.debug.showAxesAndDustBox = debug === 'frames';
    s.debug.showOctree = debug === 'detail';
    s.debug.octreeChannel = 'dust';
    s.obs.shaderDebugMode = s.debug.shaderDebugMode = 0;
    this.pose(loaded.start);
    return loaded;
  }

  pose(camera: CameraState) {
    this.engine.setPose(structuredClone(camera));
    this.session.starSystem.update();
    this.session.markDirty();
  }

  look(frame: Frame, eye: Vec3, direction: Vec3, up: Vec3, fovDeg: number) {
    const frames = this.session.flightFrames(), { width, height } = this.session.camera;
    const view = (v: Vec3) => convertVector(v, frame, frames.scene);
    this.pose(flyPose(width, height, fovDeg, frame, eye, facing(view(direction), view(up)), frames, true));
  }

  body(scene: BodyScene) {
    const s = this.session;
    s.starSystem.close();
    s.clock.now = scene.time;
    s.setBodies(scene);
    if (scene.look) this.look(scene.frame, scene.look.eye, scene.look.fwd, scene.look.up, scene.look.fov);
    s.markDirty();
  }

  get eye() { return cameraPlace(this.session.camera, this.session.flightFrames()); }

  async beat() {
    this.signal.throwIfAborted();
    const now = await new Promise<number>(resolve => requestAnimationFrame(resolve));
    this.signal.throwIfAborted();
    if (!this.session.renderer.ready || !this.session.renderer.device) throw Error('Graphics unavailable');
    return now;
  }

  async draw(settle = true, capture = this.capture) {
    const s = this.session;
    s.frameSeconds = settle ? undefined : 1 / RATE;
    let drawn = false;
    await s.renderer.waitForGpuIdle();
    for (;;) {
      const now = await this.beat();
      s.advance(0, NO_FLY_INPUT, true);
      const tel = s.frame(now);
      if (tel && !tel.held) drawn = true;
      if (s.obs.universeSky && s.refused) throw new Missing('Catalogue failed to open');
      if (s.universe?.trouble) throw Error(s.universe.trouble);
      if (!drawn || tel?.held) continue;
      if (settle && (!s.atRest(now) || stillLoading(s).length || s.obs.universeSky && !s.universe?.ready)) continue;
      if (capture) {
        if (!tel) { s.showAgain(); continue; }
        capture(this.withLines(await pixels(this.canvas, this.widthPx)));
      }
      break;
    }
    await s.renderer.waitForGpuIdle();
    const overlay = document.getElementById('debug-overlay') as HTMLCanvasElement | null;
    if (overlay) this.paintLines(overlay);
  }

  private paintLines(canvas: HTMLCanvasElement) {
    const s = this.session, tree = s.debug.showOctree ? s.renderer.getDebugOctree('dust') : null;
    renderDebugOverlay(canvas, s.camera, s.debug, undefined, undefined, tree && { ...tree, cursor: null });
  }

  /** The picture with the lines that lie over it on the page. */
  private withLines(picture: Picture): Picture {
    if (!this.session.debug.showOctree) return picture;
    const { width, height, data } = picture, lines = document.createElement('canvas');
    this.paintLines(lines);
    const flat = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    flat.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
    flat.drawImage(lines, 0, 0, width, height);
    return { width, height, data: flat.getImageData(0, 0, width, height).data };
  }

  async trace(still = false, stamps = false) {
    const s = this.session, tap = new Tap(s.renderer.device!, { stamps });
    try {
      if (still) s.showAgain();
      tap.begin(0);
      await this.draw(false);
      tap.end();
      return (await tap.finish())[0]!;
    } finally { tap.remove(); }
  }

  async pixels(stage: 'scene' | 'optics' | 'tauV' | 'emissionNoDust' | 'raster' = 'scene') {
    this.signal.throwIfAborted();
    const s = this.session;
    await s.renderer.waitForGpuIdle();
    return s.readback({ width: this.widthPx, height: Math.round(this.widthPx * s.camera.height / s.camera.width), stage });
  }
}
