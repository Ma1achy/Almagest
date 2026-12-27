import { cameraPlace, type CameraState } from '../../core/camera';
import { convertVector, type Frame, type Vec3 } from '../../core/frames';
import { drawnOverlay, renderDebugOverlay } from '../debug-overlay';
import { NO_FLY_INPUT, type RendererSession } from '../../session/renderer-session';
import { facing } from '../../ui/travel';
import { flyPose, loadUniversePlace } from '../bench/load-place';
import { stillLoading, type PlaceId } from '../bench/places';
import { OPTICS } from '../bench/scenarios';
import { SessionEngine } from '../bench/session-engine';
import { Unverified } from './proof';
import { Missing } from './missing';
import { ProofPlaces } from './proof-places';
import { ProofSources } from './proof-sources';
import { pixels } from './subject';
import type { Picture } from './picture-data';
import { Tap } from './tap';
import { RATE } from './moves';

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

  private readonly places = new ProofPlaces();
  private sources = new Set<string>();
  private origin?: ProofSources;

  begin(sources: Set<string>) {
    this.sources = sources;
    this.origin = undefined;
  }

  verify(drawn = true) {
    if (!this.origin) throw new Unverified('No source for this view.');
    this.origin.check(this.session, drawn);
  }

  async open(id: PlaceId, debug = '') {
    const s = this.session, place = this.places.resolve(id);
    this.signal.throwIfAborted();
    this.engine.setOptics(OPTICS[0]!);
    s.setObs({ preferHdrDisplay: false, exposureGlide: false, firstLight: false,
      enableLensedSource: false, artefactMode: 'none' });
    const loaded = await loadUniversePlace(s, place, { sky: this.places.sky });
    this.origin = new ProofSources(this.sources, loaded, s);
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
      if (s.refused || typeof Worker === 'undefined') throw new Unverified('Catalogue sky unavailable.');
      if (!s.universe?.ready) continue;
      s.starSystem.update();
      this.verify(false);
      const tel = s.frame(now);
      if (tel && !tel.held) {
        this.verify();
        drawn = true;
      }
      if (s.universe.trouble) throw Error(s.universe.trouble);
      if (!drawn || tel?.held) continue;
      if (settle && (!s.atRest(now) || stillLoading(s).length)) continue;
      if (capture) {
        if (!tel) { s.showAgain(); continue; }
        capture(await this.withLines(await pixels(this.canvas, this.widthPx)));
      }
      break;
    }
    await s.renderer.waitForGpuIdle();
    const overlay = document.getElementById('debug-overlay') as HTMLCanvasElement | null;
    if (overlay) renderDebugOverlay(overlay, s, this.tree);
  }

  private readonly tree = () => {
    const { debug, renderer } = this.session, tree = debug.showOctree ? renderer.getDebugOctree(debug.octreeChannel) : null;
    return tree ? { ...tree, cursor: null } : null;
  };

  /** The picture with the lines that lie over it on the page. */
  private async withLines(picture: Picture): Promise<Picture> {
    const lines = document.getElementById('debug-overlay') as HTMLCanvasElement | null;
    if (!this.session.debug.showOctree || !lines) return picture;
    const { width, height, data } = picture;
    const flat = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    flat.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
    await drawnOverlay(lines, this.session, this.tree);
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

  async pixels(stage: 'scene' | 'optics' | 'tauV' | 'emissionNoDust' | 'raster' = 'scene',
    omit?: 'system' | { id: string; layer: 'land' | 'air' }) {
    this.signal.throwIfAborted();
    const s = this.session;
    await s.renderer.waitForGpuIdle();
    this.verify();
    const original = s.renderer.bodies;
    try {
      if (omit === 'system') s.renderer.bodies = null;
      else if (omit && original) {
        const spheres = original.spheres.map(b => b.id === omit.id ? { ...b, [omit.layer]: undefined } : b);
        s.renderer.bodies = { ...original, spheres };
      }
      return await s.readback({ width: this.widthPx, height: Math.round(this.widthPx * s.camera.height / s.camera.width), stage });
    } finally {
      if (omit) s.renderer.bodies = original;
      this.verify();
    }
  }
}
