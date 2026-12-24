// The engine as a subject. `@engine` is the checkout that is measured, which may be another one than this file's.
import { RendererSession, defaultSessionState } from '@engine/session/renderer-session';
import { twoSuns } from '@engine/photometric/body/scene';
import { galaxyScale } from '@engine/photometric/scene/units';
import { cameraRotationMatrix, flyBy, mat3ToQuat, type CameraState } from '@engine/rosse-core/camera';
import type { ObsState, ProceduralGalaxyParams } from '@engine/photometric/types';
import { poses } from '../../tests/body/poses';
import { RATE, cameraAt, editAt, type Move, type Pose, type Scene } from './scenes';
import { pixels, type Drawn, type Subject, type Switch } from './subject';

type V3 = [number, number, number];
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
const norm = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const PC_M = 3.0856775814913673e16;

export class Engine implements Subject {
  readonly name = 'engine';
  private scene!: Scene; private from!: CameraState; private to!: CameraState; private cut!: CameraState; private between?: (t: number) => CameraState;
  private base: { obs: ObsState; params: ProceduralGalaxyParams } | null = null; private patch: Record<string, unknown> = {}; private readonly off = new Set<string>(); private edited = false; private posed = '';
  private constructor(private readonly session: RendererSession, readonly canvas: HTMLCanvasElement) {}

  static async open(canvas: HTMLCanvasElement, width: number, height: number): Promise<Engine> {
    const session = await RendererSession.create(canvas, () => defaultSessionState(width, height, 'milky_way'), 'milky_way');
    if (session.backend !== 'webgpu' || !session.renderer.device) throw Error(`no graphics device: ${session.renderer.gpu.lastError || session.backend}`);
    session.scriptedRafActive = true; session.continuousRender = false; return new Engine(session, canvas);
  }
  get device() { const d = this.session.renderer.device; if (!d) throw Error(`the graphics device is gone: ${this.session.renderer.gpu.lastLoss}`); return d; }

  size(width: number, height: number) { this.session.setCamera({ width, height }); this.posed = ''; for (const c of [this.from, this.to, this.cut]) if (c) Object.assign(c, { width, height }); }

  async load(scene: Scene): Promise<string | null> {
    if (scene.waits) return scene.waits; const s = this.session, { width, height } = s.camera; this.scene = scene; this.off.clear(); this.edited = false; this.posed = '';
    s.setBodies(null); s.applyPreset(scene.preset); s.scriptedRafActive = true; s.setParams(structuredClone(scene.params) as Partial<ProceduralGalaxyParams>); s.setObs({ ...FIXED, ...scene.obs } as Partial<ObsState>);
    if (scene.bodies) s.setBodies(twoSuns()); s.setCamera({ width, height }); this.base = { obs: structuredClone(s.obs), params: structuredClone(s.params) }; if (Object.keys(this.patch).length) this.settings(this.patch);
    try {
      if ([scene.start, scene.to, scene.cut].some(p => p.find)) await this.settle(60000);
      this.from = this.camera(scene.start); this.to = this.camera(scene.to); this.cut = this.camera(scene.cut);
    } catch (e) { return (e as Error).message; }
    const { aheadM } = scene.to, k = galaxyScale(s.params), back = this.from.flyQuat && scene.to.body ? this.ahead(this.from) : null;
    this.between = aheadM && back ? t => { const c = structuredClone(this.from), u = aheadM * t / (PC_M * 1e3 * k); flyBy(c, back.map(x => x * u) as V3, s.flightFrames()); return c; } : undefined;
    this.pose('rest', 0, 1);
    if (scene.galaxies) { await this.settle(60000); const r = await s.renderer.marchReport(); if ((r?.galaxies ?? 0) < scene.galaxies) return `the march reads ${r?.galaxies ?? 0} of ${scene.galaxies} galaxies${r?.trouble ? `: ${r.trouble}` : ''}`; }
    return null;
  }
  /** Direction of view of a fly camera, scene axes. */
  private ahead(c: CameraState): V3 { const r = cameraRotationMatrix(c); return norm([-r[6]!, -r[7]!, -r[8]!]); }
  private look(eye: V3, at: V3, fov = 55): Partial<CameraState> {
    const back = norm([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]), right = norm(Math.hypot(back[0], back[1]) < 1e-6 ? [1, 0, 0] : [back[1], -back[0], 0]), down = cross(back, right);
    return { mode: 'fly', flyPos: eye, flyQuat: mat3ToQuat([...right, ...down, ...back]), flyBankRad: 0, fovYDeg: fov, flyVel: [0, 0, 0], place: undefined, aim: undefined, goToFlight: null };
  }
  private camera(p: Pose): CameraState {
    const s = this.session, { width, height } = s.camera, set = (patch: Partial<CameraState>) => { s.setCamera(patch); s.setCamera({ width, height }); return structuredClone(s.camera); };
    if (p.orbit) return set({ mode: 'orbit', inclDeg: p.orbit.incl, azDeg: p.orbit.az, zoom: p.orbit.zoom, paDeg: 0, panGal: [0, 0, 0], orbitDistance: undefined, place: undefined, aim: undefined });
    if (p.eye) return set(this.look([...p.eye], p.look ?? [0, 0, 0], p.fov));
    if (p.body) { const at = poses(twoSuns() as never, galaxyScale(s.params))[p.body]; if (!at) throw Error(`no pose '${p.body}' in the star system`); return set(at as Partial<CameraState>); }
    if (p.find) {
      // Reaches into the engine: regions follow from the seed, and no public list of them exists.
      const regions = (s.renderer as unknown as { resources?: { dustVolume?: { vt?: { scene?: { hii?: { regions?: { c: { q: number; centre: V3 }; radius: number; pc: number }[] } } } } } }).resources?.dustVolume?.vt?.scene?.hii?.regions;
      if (!regions?.length) throw Error('this engine names no star-forming region');
      const r = regions.reduce((a, b) => b.c.q > a.c.q ? b : a), d = (p.radii ?? 1) * r.radius / r.pc, u = norm([.6, -.7, .39]); return set(this.look(r.c.centre.map((x, i) => x + d * u[i]!) as V3, r.c.centre, p.fov));
    }
    throw Error('the scene has no camera');
  }
  /** The engine takes its speeds from the time between frames. Counted frames are 1/60 s apart however long they take; while a picture settles, time runs. */
  private step(seconds: number | undefined) { (this.session as { frameSeconds?: number }).frameSeconds = seconds; }
  /** Settling needs time to pass, also under a stopped clock. */
  private extraMs = 0; private time() { return performance.now() + this.extraMs; }
  pose(move: Move, i: number, frames: number) {
    this.step(1 / RATE);
    const s = this.session, { width, height } = s.camera, c = cameraAt(move, i, this.from as never, this.to as never, this.cut as never, frames, this.between as never) as unknown as CameraState;
    const edit = editAt(move, i); if (edit) this.edit(edit === 'there'); else if (move !== 'edit' && this.edited) this.edit(false);
    const key = JSON.stringify(c); if (key === this.posed) return; this.posed = key; // a camera at rest is no edit: the engine may stop drawing
    for (const k of Object.keys(s.camera) as (keyof CameraState)[]) if (!(k in c)) delete s.camera[k]; Object.assign(s.camera, c, { width, height }); s.markDirty();
  }
  private edit(there: boolean) { const e = this.scene.edit, back = (keys: object | undefined, from: object) => Object.fromEntries(Object.keys(keys ?? {}).map(k => [k, (from as Record<string, unknown>)[k]])); this.edited = there;
    if (e.params) this.session.setParams((there ? e.params : back(e.params, this.base!.params)) as never); if (e.obs) this.session.setObs((there ? e.obs : back(e.obs, this.base!.obs)) as never); }
  draw(): Drawn { const s = this.session; if (!s.renderer.ready) throw Error(`the renderer stopped: ${s.renderer.gpu.lastError}`); const wanted = s.wantsFrame(this.time()); return s.frame(this.time()) ? 'drawn' : wanted ? 'busy' : 'nothing to draw'; }
  picture() { return pixels(this.canvas); }
  async settle(maxMs: number): Promise<number | null> {
    const s = this.session, real = Date.now(), ready = () => (globalThis as { __vtReady?: boolean }).__vtReady !== false && (globalThis as { __dustFieldReady?: boolean }).__dustFieldReady !== false && s.telemetry?.dustAccumulating !== true && !s.wantsFrame(this.time()); let quiet = 0; this.step(undefined); s.markDirty();
    while (Date.now() - real < maxMs) { this.extraMs += 1000 / RATE; this.draw(); await this.device.queue.onSubmittedWorkDone(); await new Promise(r => setTimeout(r, 0)); if (!ready()) quiet = 0; else if (++quiet > 5) return Date.now() - real; }
    return null;
  }
  async reference() {
    await this.settle(120000); const s = this.session;
    // One frame of all samples: it does not depend on what was drawn before.
    for (let k = 0; k < 500; k++) { if (s.frame(this.time(), true)) { const p = await pixels(this.canvas); await this.device.queue.onSubmittedWorkDone(); return p; } await this.device.queue.onSubmittedWorkDone(); await new Promise(r => setTimeout(r, 10)); }
    throw Error('no settled frame: the queue stayed busy');
  }
  switches(): Switch[] { return Object.entries(SWITCHES).filter(([n]) => n !== 'planets' || this.scene?.bodies).map(([name, { what }]) => ({ name, what })); }
  private apply() {
    const s = this.session, obs: Record<string, unknown> = {}, params: Record<string, unknown> = {}; let bodies = !!this.scene?.bodies;
    for (const [k, v] of Object.entries(this.patch)) (k in this.base!.params ? params : obs)[k] = v;
    for (const n of this.off) { const p = SWITCHES[n]!.off; Object.assign(obs, p.obs); Object.assign(params, p.params); if (p.bodies === false) bodies = false; }
    const put = (now: object, base: object, want: object) => { const out: Record<string, unknown> = {}; for (const k of new Set([...Object.keys(base), ...Object.keys(want)])) { const v = k in want ? (want as Record<string, unknown>)[k] : (base as Record<string, unknown>)[k]; if (JSON.stringify((now as Record<string, unknown>)[k]) !== JSON.stringify(v)) out[k] = v; } return out; };
    const o = put(s.obs, this.base!.obs, obs), p = put(s.params, this.base!.params, params); if (Object.keys(p).length) s.setParams(p as never); if (Object.keys(o).length) s.setObs(o as never); if (this.scene?.bodies && !!s.renderer.bodies !== bodies) s.setBodies(bodies ? twoSuns() : null);
  }
  turn(name: string, on: boolean) { if (!SWITCHES[name]) throw Error(`no switch '${name}'`); if (on) this.off.delete(name); else this.off.add(name); this.apply(); }
  settings(patch: Record<string, unknown>) { this.patch = patch; if (this.base) this.apply(); }
  async counters() {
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
  close() { this.session.renderer.gpu.close(); }
}
