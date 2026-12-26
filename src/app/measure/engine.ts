// The engine as a subject. `@engine` is the checkout that is measured, which may be another one than this file's.
// Every benchmark scene is a real place in the one universe (app/bench/load-place.ts).
import { readTexture } from './offscreen';
import { pictureMode } from '../bare-picture';
import { NO_FLY_INPUT, RendererSession, defaultSessionState } from '@engine/session/renderer-session';
import { loadUniversePlace, type LoadedPlace } from '@engine/app/bench/load-place';
import { drawnResolution, stillLoading } from '@engine/app/bench/places';
import type { CameraState } from '@engine/core/camera';
import type { ObsState, ProceduralGalaxyParams } from '@engine/makers/galaxy/types';
import { RATE, cameraAt, editAt, type Move, type Scene } from './scenes';
import { pixels, type Drawn, type Subject, type Switch } from './subject';

type Patch = { obs?: Partial<ObsState>; params?: Partial<ProceduralGalaxyParams>; bodies?: false };
/** Modules and terms that a setting can take away. Once kinds carry their own settings, the list comes from them. */
const SWITCHES: Record<string, { what: string; off: Patch }> = {
  dust: { what: 'All dust', off: { obs: { enableDust: false } } },
  scattering: { what: 'Light scattered by dust', off: { obs: { volumetricScattering: 0, godRayStrength: 0 } } },
  'deep field': { what: 'Background galaxies', off: { obs: { enableDeepField: false } } },
  'foreground stars': { what: 'Foreground stars', off: { obs: { enableForegroundStars: false } } },
  cirrus: { what: 'Cirrus', off: { obs: { cirrusStrength: 0 } } },
  nebulae: { what: 'Star-forming regions', off: { params: { enableHiiNebulae: false } } },
  'crafted gas': { what: 'Pillars, globules and lanes', off: { params: { craftedGas: false } } },
  clusters: { what: 'Star clusters', off: { params: { enableStarClusters: false } } },
  'near stars': { what: 'Stars made round the camera', off: { params: { enableCameraStars: false } } },
  planets: { what: 'The star system', off: { bodies: false } },
};
/** Every run: noise that stands still, exposure without a glide (a frame is set against its settled one), and a screen of usual range, so a picture is 8 bits and the same each time. */
const FIXED: Partial<ObsState> = { freezeDetectorNoise: true, preferHdrDisplay: false, exposureGlide: false };

export class Engine implements Subject {
  readonly name = 'engine';
  private scene!: Scene;
  private loaded: LoadedPlace | null = null;
  private from!: CameraState; private to!: CameraState; private cut!: CameraState;
  private base: { obs: ObsState; params: ProceduralGalaxyParams } | null = null;
  private patch: Record<string, unknown> = {}; private readonly off = new Set<string>();
  private edited = false; private posed = '';
  private savedSystem: ReturnType<RendererSession['starSystem']['saved'] extends infer T ? () => T : never> = null;
  private constructor(private readonly session: RendererSession, readonly canvas: HTMLCanvasElement) {}

  static async open(canvas: HTMLCanvasElement, width: number, height: number): Promise<Engine> {
    const session = await RendererSession.create(canvas, () => defaultSessionState(width, height), undefined, pictureMode(new URLSearchParams(location.search)));
    if (session.backend !== 'webgpu' || !session.renderer.device) throw Error(`no graphics device: ${session.renderer.gpu.lastError || session.backend}`);
    if (session.renderer.flat) {
      session.renderer.flat.host.externalTiming = true;
      session.renderer.flat.host.offscreen = true;
    }
    session.scriptedRafActive = true; session.continuousRender = false; return new Engine(session, canvas);
  }
  get device() { const d = this.session.renderer.device; if (!d) throw Error(`the graphics device is gone: ${this.session.renderer.gpu.lastLoss}`); return d; }

  size(width: number, height: number) {
    this.session.setCamera({ width, height }); this.posed = '';
    for (const c of [this.from, this.to, this.cut]) if (c) Object.assign(c, { width, height });
  }
  drawnSize() { return drawnResolution(this.session, this.canvas); }
  loading() { return stillLoading(this.session); }

  async load(scene: Scene): Promise<string | null> {
    if (scene.waits) return scene.waits;
    const s = this.session, { width, height } = s.camera;
    this.scene = scene; this.off.clear(); this.edited = false; this.posed = '';
    try {
      this.loaded = await loadUniversePlace(s, scene);
    } catch (e) { return (e as Error).message; }
    s.scriptedRafActive = true;
    s.setObs(FIXED);
    s.setCamera({ width, height });
    s.advance(0, NO_FLY_INPUT, true);
    this.savedSystem = s.starSystem.saved ? structuredClone(s.starSystem.saved) : null;
    this.from = structuredClone(this.loaded.start);
    this.to = structuredClone(this.loaded.to);
    this.cut = structuredClone(this.loaded.cut);
    this.base = { obs: structuredClone(s.obs), params: structuredClone(s.params) };
    if (Object.keys(this.patch).length) this.settings(this.patch);
    this.pose('rest', 0, 1);
    return null;
  }

  /** The engine takes its speeds from the time between frames. Counted frames are 1/60 s apart however long they take; while a picture settles, time runs. */
  private step(seconds: number | undefined) { (this.session as { frameSeconds?: number }).frameSeconds = seconds; }
  /** Settling needs time to pass, also under a stopped clock. */
  private extraMs = 0; private time() { return performance.now() + this.extraMs; }
  pose(move: Move, i: number, frames: number) {
    this.step(1 / RATE);
    const s = this.session, { width, height } = s.camera;
    const between = this.loaded ? (t: number) => ({ ...this.loaded!.at(t), width, height }) : undefined;
    const c = cameraAt(move, i, this.from as never, this.to as never, this.cut as never, frames, between as never) as unknown as CameraState;
    const edit = editAt(move, i); if (edit) this.edit(edit === 'there'); else if (move !== 'edit' && this.edited) this.edit(false);
    const key = JSON.stringify(c); if (key === this.posed) return; this.posed = key; // a camera at rest is no edit: the engine may stop drawing
    for (const k of Object.keys(s.camera) as (keyof CameraState)[]) if (!(k in c)) delete s.camera[k];
    Object.assign(s.camera, c, { width, height }); s.markDirty();
  }
  private edit(there: boolean) {
    const e = this.scene.edit, back = (keys: object | undefined, from: object) => Object.fromEntries(Object.keys(keys ?? {}).map(k => [k, (from as Record<string, unknown>)[k]]));
    this.edited = there;
    if (e.params) this.session.setParams((there ? e.params : back(e.params, this.base!.params)) as never);
    if (e.obs) this.session.setObs((there ? e.obs : back(e.obs, this.base!.obs)) as never);
  }
  draw(): Drawn {
    const s = this.session;
    if (!s.renderer.ready) throw Error(`the renderer stopped: ${s.renderer.gpu.lastError}`);
    s.advance(1 / RATE, NO_FLY_INPUT, true);
    const wanted = s.wantsFrame(this.time());
    return s.frame(this.time()) ? 'drawn' : wanted ? 'busy' : 'nothing to draw';
  }
  picture() {
    const frame = this.session.renderer.flat?.host.latest;
    return frame ? readTexture(this.device, frame) : pixels(this.canvas);
  }
  async settle(maxMs: number): Promise<number | null> {
    const s = this.session, real = Date.now(), ready = () => stillLoading(s).length === 0 && !s.wantsFrame(this.time());
    let quiet = 0; this.step(undefined); s.markDirty();
    while (Date.now() - real < maxMs) {
      this.extraMs += 1000 / RATE; this.draw();
      await this.device.queue.onSubmittedWorkDone();
      await new Promise(r => setTimeout(r, 0));
      if (!ready()) quiet = 0; else if (++quiet > 5) return Date.now() - real;
    }
    return null;
  }
  async reference() {
    await this.settle(120000); const s = this.session;
    // One frame of all samples: it does not depend on what was drawn before.
    for (let k = 0; k < 500; k++) {
      if (s.frame(this.time(), true)) { const p = await this.picture(); await this.device.queue.onSubmittedWorkDone(); return p; }
      await this.device.queue.onSubmittedWorkDone(); await new Promise(r => setTimeout(r, 10));
    }
    throw Error('no settled frame: the queue stayed busy');
  }
  switches(): Switch[] {
    return Object.entries(SWITCHES).filter(([n]) => n !== 'planets' || !!this.scene?.where.star).map(([name, { what }]) => ({ name, what }));
  }
  private apply() {
    const s = this.session, obs: Record<string, unknown> = {}, params: Record<string, unknown> = {};
    let bodies = !!this.savedSystem;
    for (const [k, v] of Object.entries(this.patch)) (k in this.base!.params ? params : obs)[k] = v;
    for (const n of this.off) { const p = SWITCHES[n]!.off; Object.assign(obs, p.obs); Object.assign(params, p.params); if (p.bodies === false) bodies = false; }
    const put = (now: object, base: object, want: object) => {
      const out: Record<string, unknown> = {};
      for (const k of new Set([...Object.keys(base), ...Object.keys(want)])) {
        const v = k in want ? (want as Record<string, unknown>)[k] : (base as Record<string, unknown>)[k];
        if (JSON.stringify((now as Record<string, unknown>)[k]) !== JSON.stringify(v)) out[k] = v;
      }
      return out;
    };
    const o = put(s.obs, this.base!.obs, obs), p = put(s.params, this.base!.params, params);
    if (Object.keys(p).length) s.setParams(p as never);
    if (Object.keys(o).length) s.setObs(o as never);
    if (this.savedSystem && !!s.starSystem.system !== bodies) {
      if (bodies) s.starSystem.open(this.savedSystem); else s.starSystem.close();
    }
  }
  turn(name: string, on: boolean) { if (!SWITCHES[name]) throw Error(`no switch '${name}'`); if (on) this.off.delete(name); else this.off.add(name); this.apply(); }
  settings(patch: Record<string, unknown>) { this.patch = patch; if (this.base) this.apply(); }
  async counters() {
    const flat = this.session.renderer.flat;
    if (flat) {
      const { error, firstMs, ...counts } = flat.numbers;
      if (error) throw new Error(error);
      return { ...counts, ...flat.host.stats, ...firstMs === null ? {} : { firstMs } };
    }
    const s = this.session, r = await s.renderer.marchReport(async () => { s.markDirty(); for (let k = 0; k < 200 && this.draw() !== 'drawn'; k++) { await this.device.queue.onSubmittedWorkDone(); await new Promise(f => setTimeout(f, 5)); } }), t = s.telemetry, out: Record<string, number> = {};
    if (r) Object.assign(out, { rays: r.rays, 'march steps': (r as { steps?: number }).steps ?? 0, spans: r.spans, 'field reads': r.samples, 'content missing on the chip': r.contentMiss, 'pages asked for and missed': r.cpuMissed, 'rays cut short': r.walkCut + r.singleCut + r.stepCut, galaxies: r.galaxies });
    if (t) Object.assign(out, { 'points drawn': t.activeSplatCount, 'points made this frame': t.hierarchy.spawnsThisFrame }); return out;
  }
  /** Only a build with tools/measure/heat-hook.mjs knows it: the march's counters are then followed by two words a ray. */
  async heat() {
    const volume = (this.session.renderer as unknown as { resources?: { dustVolume?: { halfW: number; halfH: number; vt?: { stats: GPUBuffer } } } }).resources?.dustVolume, stats = volume?.vt?.stats; if (!volume || !stats || stats.size < 1000) return null;
    await this.settle(120000); await this.counters(); const d = this.device, size = stats.size, b = d.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = d.createCommandEncoder(); e.copyBufferToBuffer(stats, 0, b, 0, size); d.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ);
    const all = new Uint32Array(b.getMappedRange().slice(48)), across = 2048, width = Math.min(volume.halfW, across), height = Math.min(volume.halfH, 1024), steps = new Uint32Array(width * height); b.destroy();
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) steps[y * width + x] = all[y * across + x]!; return { width, height, unit: 'march steps', values: steps };
  }
  memory() { const m = this.session.renderer.gpu.memory; return m?.active ? { liveBytes: m.liveBytes, peakBytes: m.peakBytes } : null; }
  boot() { const b = this.session.boot; return { firstMs: b.firstFrameMs, settledMs: b.settledMs }; }
  close() { this.session.starSystem.close(); this.session.renderer.gpu.close(); }
}
