import type { PageRenderer } from './page-renderer';
import type { BareParts } from './bare-choice';
import { PictureHosts } from './picture-hosts';
import { Things } from './things';
import { heard } from '../core/spawn';
import { GpuContext, Refused, viewport } from './gpu/context';
import { LastPicture } from './gpu/last-picture';
import type { BodyScene } from './body/scene';
import type { Part } from './gpu/losses';
import { filmCamera } from './film/camera';
import type { FilmId } from './film/device';
import { withoutDark, withoutFilm } from './camera/graph/observe';
import type { SkySource } from '../universe/sky';
import type { RenderResources } from './renderer';
import { logMessage } from '../core/messages';
import { makeDefaultObs } from '../session/defaults';
import { SURVEY_PRESETS } from '../makers/galaxy/spectra';
import { channelBand } from '../makers/galaxy/physics/spectrum/passband';
import type { GeneratedSplatBuffers } from '../makers/galaxy/procedural';
import type { ObsState, ProceduralGalaxyParams } from '../makers/galaxy/types';
import { cameraViewKey, type CameraState } from '../core/camera';

type Args<K extends keyof RenderResources> = RenderResources[K] extends (...args: infer A) => unknown ? A : never;

// Keep viewer and inspector references stable. Everything reachable through
// resources, including frame-graph bindings and pending maps, is disposable.
/** A custom channel the physics covers (100 Hz to 1e20 eV). */
function drawable(um: number, width?: number | null) {
  try { channelBand(um, width); return true; } catch { return false; }
}

/** What of a scene can be left out after losses, and what stands for it. */
function partsOf(obs: ObsState, bodies: BodyScene | null): Map<Part, string> {
  const out = new Map<Part, string>(), named = (part: Part, all: { id: string }[]) => { if (all.length) out.set(part, [bodies!.frame.id, ...all.map(s => s.id)].join('/')); };
  if (bodies) { named('living planet', bodies.spheres.filter(s => s.planet)); named('black hole', bodies.spheres.filter(s => s.hole)); }
  if (obs.filmDevice && obs.filmDevice !== 'telescope') out.set('film', obs.filmDevice);
  if (obs.darkMatter) out.set('dark matter', 'on');
  return out;
}

export class RendererOwner implements PageRenderer {
  // Frozen detector noise belongs to the observation, across device generations.
  private readonly catalogue: {key?: string; data?: GeneratedSplatBuffers; detectorFrame: number} = {detectorFrame: 0};
  private resources?: RenderResources;
  private tree?: ReturnType<typeof RenderResources.createHierarchy>;
  private get hierarchy() { return this.tree ??= this.Resources.createHierarchy(); }
  readonly hosts: PictureHosts;
  get flat() { return this.hosts.flat; }
  get bare() { return this.hosts.primary === 'flat'; }
  setBare(on: boolean) {
    if (this.bare === on || !this.device || !this.ready || on && !this.parts) return;
    this.hosts.primary = on ? 'flat' : 'photograph';
    this.gpu.changePicture();
  }
  readonly gpu: GpuContext;
  /** Stands in while nothing new can be shown. */
  readonly picture: LastPicture;
  private fallback = false;
  private Resources!: typeof RenderResources;
  private readonly load: () => Promise<typeof RenderResources>;
  /** `photograph`: the renderer of the photograph, or how to fetch it when it is first asked for. */
  constructor(private readonly canvas: HTMLCanvasElement, photograph: typeof RenderResources | (() => Promise<typeof RenderResources>),
    bare = false, private readonly parts?: BareParts) {
    this.hosts = new PictureHosts(parts, bare ? 'flat' : 'photograph');
    this.load = 'createHierarchy' in photograph ? async () => photograph : photograph;
    this.gpu = new GpuContext(lease => this.hosts.open(lease, this.gpu, canvas, async () => {
      const [Resources, { Photograph }] = await Promise.all([this.load(), import('./photograph')]);
      lease.check();
      this.Resources = Resources;
      const resources = this.resources = new Resources(canvas, this.hierarchy, this.gpu, this.catalogue, lease, this.picture);
      const host = new Photograph(resources, this.gpu);
      try {
        resources.profiling = this.profiling;
        // Its stars and gas take longest of all: begun while the shaders are made.
        if (this.first && this.bounded(this.first) === this.first) resources.prepareEdit(this.first, 1, false);
        await resources.build(lease);
        return host;
      } catch (error) { host.destroy(); throw error; }
    }), () => {
      this.hosts.destroy();
      this.resources = undefined;
      this.picture.forget();
    }, () => { /* The interface hears the event. */ }, message => logMessage(message, 'warning'), undefined, new Things());
    const source = typeof __ALMAGEST_BUILD_SOURCE__ === 'object' ? __ALMAGEST_BUILD_SOURCE__ : null;
    this.gpu.buildId = [typeof __ALMAGEST_VERSION__ === 'string' ? __ALMAGEST_VERSION__ : '', source?.mode === 'build' ? source.commit : 'dev'].join(' ');
    this.gpu.picture = this.picture = new LastPicture(canvas);
    // The page before this one left it, if it reloaded to get its device back.
    if (!this.bare) this.picture.restore();
    this.gpu.onPressure = () => this.resources?.shed() ?? null;
    this.gpu.onForget = () => this.resources?.forget();
    this.gpu.onGood = () => this.picture.drawn(this.shownView !== this.standsFor, this.whole);
  }

  /** Somebody chose these: they are drawn again if they were left out after losses. */
  askFor(...parts: Part[]) { this.gpu.leftOut.ask(...parts); }

  /** The view last drawn, whether it was complete, and the view at the first frame under a stand-in. */
  private shownView = ''; private whole = false; private standsFor = '';
  /** The size of the last picture shown, which the device may have made smaller than the camera's. */
  drawnSize?: Pick<CameraState, 'width' | 'height'>;

  async init(): Promise<'webgpu' | 'canvas2d-fallback'> {
    if (!navigator.gpu) {
      if (this.bare) throw new Error('Bare needs WebGPU');
      this.fallback = true;
      this.Resources = await this.load();
      this.resources = new this.Resources(this.canvas, this.hierarchy, this.gpu, this.catalogue);
      return 'canvas2d-fallback';
    }
    await this.gpu.connect();
    return 'webgpu';
  }

  // Timestamp queries cost a resolve, a copy and a map per frame. Only record
  // them while something reads them: the perf panel, the benchmark or a tool.
  private readonly profilers = new Set<string>();
  get profiling() { return this.profilers.size > 0; }
  setProfiling(reason: string, on: boolean) {
    if (on) this.profilers.add(reason);
    else this.profilers.delete(reason);
    if (this.resources) this.resources.profiling = this.profiling;
  }

  get ready() { return !this.gpu.paused && ((this.fallback && this.gpu.phase === 'starting') || this.gpu.phase === 'ready'); }
  get generation() { return this.gpu.generation; }
  get device() { return this.gpu.lease?.device; }
  get groundPages() { return this.resources?.body?.land; }
  get poolStats() { return this.resources?.dustVolume?.vt?.poolStats(); }
  get inspection() {
    const { body, items, opticalCamera } = this.current;
    return { camera: opticalCamera, frame: body.frame, parts: body.parts, land: body.land, items: items.state, pool: this.poolStats };
  }
  /** The stage of the drawn looks, once one has been drawn. */
  get drawing() { return this.resources?.drawing ?? null; }
  get filmReading() { return this.resources?.filmReading; }
  get filmMetered() { return this.resources?.filmMetered ?? null; }
  get telescope() { return this.resources?.telescope; }
  get maxTilePairs() { return this.current.maxTilePairs; }
  set maxTilePairs(value: number) { this.current.maxTilePairs = value; }
  get submittedTimings() { return this.resources?.submittedTimings; }
  get lastGpuPassTimings() { return this.resources?.lastGpuPassTimings; }
  get splatBuffers() { return this.catalogue.data ?? null; }
  /** The star system in the scene, or none (the default). It outlives the device. */
  get bodies() { return this.gpu.bodies; }
  set bodies(scene: BodyScene | null) {
    this.gpu.bodies = scene;
    this.resources?.showBodies(scene);
  }
  /** What stands on the worlds of the system. It outlives the device. */
  get things() { return this.gpu.things; }
  /** The catalogue as the sky behind the scene, or null: the painted deep field. It outlives the device. */
  get universe() { return this.gpu.universe; }
  set universe(sky: SkySource | null) { this.gpu.universe = sky; }
  sceneState(params: ProceduralGalaxyParams) { return this.flat?.ready ? 'shown' : this.resources?.sceneState(params) ?? 'none'; }
  get canPrepare() { return !!this.resources?.canPrepare; }
  /** A star system will be wanted soon: its shaders are made meanwhile. */
  prepareBodies() { if (this.resources) heard(this.resources.prepareBodies(), 'The worlds of a star system could not be made ready'); }
  /** The points of the star field held now, a block of splats at a time: for picking a star. */
  heldStars() { return this.flat?.heldStars() ?? this.resources?.heldStars() ?? []; }
  /** Layers of the store of ground pages, 1 to 4, 66 MB each: with fewer the ground is coarser where more is seen than fits. */
  get landLayers(): number | undefined { return this.gpu.landLayers; }
  set landLayers(layers: number | undefined) { this.gpu.landLayers = layers; }
  /** How far exposure and display levels go towards the next frame's light (1: all the way). Readbacks always go all the way. */
  set lightShare(share: number) { if (this.resources) this.resources.lightShare = share; }
  /** Linear share of the picture's size that the march has in the live picture (renderer.ts). */
  marchShare = 1;
  /** The most light a pixel gives to a look's glare, in units of white (0: all of it). */
  set glareMost(most: number) { if (this.resources) this.resources.glareMost = most; }
  /** Since the last frame, endless after a cut. */
  set frameSeconds(seconds: number) { if (this.resources) this.resources.frameSeconds = seconds; }
  getHierarchy() { return this.hierarchy; }
  getDebugSnapshot() { return this.hierarchy.getDebugSnapshot(); }
  /** Set for the picture that a flash is in, and only for it: how long its shutter is open, s (engine/light/carried-lamps.ts). */
  get flashS(): number | null { return this.resources?.flashS ?? null; }
  set flashS(seconds: number | null) { if (this.resources) this.resources.flashS = seconds; }
  /** Height of the waves about the eye, foot to crest, m. */
  get waveM(): number { return this.resources?.waveM ?? 0; }
  /** What stands about somebody on foot, as something that stops a body; null without a graphics device. */
  get solids() { return this.resources?.solids ?? null; }
  getDebugOctree(...args: Args<'getDebugOctree'>) { return this.flat ? this.flat.answer?.tree : this.resources?.getDebugOctree(...args); }
  probeOctree(eye: [number, number, number], dir: [number, number, number], pix: number) { return this.resources?.probeOctree(eye, dir, pix) ?? null; }
  get structure() { return this.flat?.structure ?? this.resources?.structure ?? null; }
  getStructureAnchors() { return this.flat?.structure?.anchors ?? this.resources?.getStructureAnchors() ?? []; }
  getRegions() { return this.resources?.getRegions() ?? []; }
  isGpuQueueSaturated(edit = false) { return !this.ready || !!this.flat?.saturated || !!this.resources?.isGpuQueueSaturated(edit); }
  async waitForGpuIdle() { if (this.flat) return this.device!.queue.onSubmittedWorkDone(); await this.current.waitForGpuIdle(); }
  marchReport(draw?: () => Promise<unknown>) { return this.current.marchReport(draw); }
  /** The next snapshot frame is the converged image (the brick tree's scene is built). */
  async complete() { if (this.bare) return; await this.current.complete(); }
  settleAnew() { if (!this.bare) this.current.settleAnew(); }
  async filmFetched(obs: ObsState) { if (this.bare) return; await this.current.filmFetched(obs); }
  /** The dust march is still adding frames to its running mean. */
  get dustAccumulating() { return !!this.resources?.dustAccumulating; }
  private async read<T>(run: (resources: RenderResources) => Promise<T>) {
    const lease = this.gpu.lease;
    const resources = this.current;
    if (!lease) return run(resources);
    const refusals = lease.refusals;
    try {
      const result = await lease.scope('Readback', () => run(resources));
      await lease.settled();
      // What was read may be what lay there before.
      if (lease.refusals !== refusals) throw new Refused('Readback', this.gpu.lastError);
      return result;
    } catch (error) {
      // Work it had begun is lost, and later frames count on it.
      if (lease.active && !(error instanceof RangeError)) resources.forget();
      if (lease.active && error instanceof RangeError) {
        if (/allocation|array buffer|typed array length/i.test(error.message)) lease.fail(error);
        else this.gpu.notice(error.message);
      }
      throw error;
    }
  }
  async readFilmTap() { return this.read(r=>r.readFilmTap()); }
  async readTelescopeFlux(stride = 2) { return this.read(r=>r.readTelescopeFlux(stride)); }
  async renderFilmPreview(...args: Args<'renderFilmPreview'>) {
    args[0] = this.bounded(args[0]);
    return this.read(r => r.renderFilmPreview(...args));
  }
  inspectSurface(corners: boolean) { return this.read(r => r.items.inspect(corners)); }
  inspectBody(field: string) { return this.read(r => r.body.inspect(field)); }
  get reuse() { return this.current.reuse; }
  raySources() { return this.current.dustVolume.raySources(this.reuse.marched === false); }
  inspectMarch(request: import('./volume/inspect-march').MarchRequest = {}) { return this.read(r => r.dustVolume.inspect(request)); }
  async readTileDiagnostics() { return this.read(r => r.readTileDiagnostics()); }
  get hasExposure() { return !!this.resources?.hasExposure; }
  async readExposurePlan() { return this.read(r => r.readExposurePlan()); }
  async readAutoExposureState() { return this.read(r => r.readAutoExposureState()); }
  async renderFixtureLinearReadback(...args: Args<'renderFixtureLinearReadback'>) {
    return this.read(r => r.renderFixtureLinearReadback(...args));
  }
  async renderSceneLinearReadback(...args: Args<'renderSceneLinearReadback'>) {
    args[0] = this.bounded(args[0]);
    args[2] = this.filters(args[2]);
    return this.read(r => r.renderSceneLinearReadback(...args));
  }
  async benchmarkCameraSequence(...args: Args<'benchmarkCameraSequence'>) {
    args[0] = this.bounded(args[0]);
    args[2] = this.filters(args[2]);
    return this.read(r => r.benchmarkCameraSequence(...args));
  }

  get current() {
    if (!this.resources || !this.ready) throw new DOMException('Graphics unavailable', 'AbortError');
    return this.resources;
  }

  private filters(obs: ObsState) {
    if ((obs.surveyPreset === 'custom_bands' || obs.surveyPreset === 'custom_lambda' ||
        Object.hasOwn(SURVEY_PRESETS, obs.surveyPreset)) &&
        obs.bandIds?.length === 3 && obs.bandWavelengthsUm?.length === 3 &&
        obs.bandWavelengthsUm.every((n, c) => Number.isFinite(n) && n > 0 && (obs.surveyPreset !== 'custom_lambda' || drawable(n, obs.bandWidths?.[c])))) return obs;
    this.gpu.notice('Invalid filter data. Using embedded survey filters.');
    const {surveyPreset, bandIds, bandWavelengthsUm} = makeDefaultObs();
    return {...obs, surveyPreset, bandIds, bandWavelengthsUm};
  }

  private displayScale = 1;
  private requestedStars = 0;
  private actualStars = 0;
  private catalogueReduced = false;

  get telemetry() {
    return {
      ...this.gpu.telemetry,
      renderScale: this.displayScale,
      requestedStars: this.requestedStars,
      actualStars: this.actualStars,
      catalogueReduced: this.catalogueReduced,
    };
  }

  private bounded(requested: ProceduralGalaxyParams): ProceduralGalaxyParams {
    const tier = this.gpu.lease?.tier ?? 0;
    // A usual catalogue (8400) stays whole on every level: with its stars it takes 5.5 MB. Another count is another galaxy, since the young
    // stars are drawn as a share of it: with 1800 one of the twenty brightest regions was left where it was. A level saves pixels and faint stars.
    const cap = tier ? 32000 : 200000;
    const count = (n: number) => Math.min(cap, Math.max(0, Number.isFinite(n) ? n : 0));
    const {nStellar, nDustEmit, nFgStars} = requested;
    const limited = [nStellar, nDustEmit, nFgStars].some(n => count(n) !== n);
    const actual = limited ? {...requested, qualityTier: 'laptop_32k' as const,
      nStellar: count(nStellar), nDustEmit: count(nDustEmit), nFgStars: count(nFgStars)} : requested;
    // Record the inputs to procedural generation, independent of visible LOD counts.
    if (limited && (!this.catalogueReduced || this.requestedStars !== nStellar ||
        this.actualStars !== actual.nStellar)) {
      this.gpu.downgrade(`Catalogue reduced: stars ${nStellar} → ${actual.nStellar}, ` +
        `dust ${nDustEmit} → ${actual.nDustEmit}, foreground ${nFgStars} → ${actual.nFgStars}.`);
    }
    this.requestedStars = nStellar;
    this.actualStars = actual.nStellar;
    this.catalogueReduced = limited;
    return actual;
  }

  prefetchScenario(params: ProceduralGalaxyParams) {
    if (!this.bare && this.bounded(params) === params) this.current.prefetchScenario(params);
  }

  /** The scene the session will ask for first. */
  first?: ProceduralGalaxyParams;
  /** What comes next is another scene, not an edit of this one. */
  freshScene() { this.gpu.giveBack(); this.resources?.freshScene(); }

  prepareEdit(params: ProceduralGalaxyParams, epoch: number, moving: boolean, ready?: () => void) {
    if (this.bare) return params;
    return this.bounded(params) === params ? this.current.prepareEdit(params, epoch, moving, ready) : params;
  }

  render(...args: Args<'render'>) {
    const resources = this.current;
    const lease = this.gpu.lease;
    args[0] = this.bounded(args[0]);
    args[2] = this.filters(args[2]);
    if (!lease) return resources.render(...args);
    resources.marchShare = this.marchShare;
    const gpu = this.gpu, { leftOut } = gpu;
    leftOut.follow(gpu.parts = partsOf(args[2], gpu.bodies));
    if (leftOut.has('film') && gpu.parts.has('film')) {
      // The eye moved to where the film's lens frames the scene: another camera there must see as wide.
      args[1] = filmCamera(args[1], args[2].filmDevice as FilmId, args[2].filmCrop, args[2].filmPresentation);
      args[2] = withoutFilm(args[2]);
    }
    if (leftOut.has('dark matter') && gpu.parts.has('dark matter')) args[2] = withoutDark(args[2]);
    const camera = args[1];
    const size = viewport(camera.width, camera.height, lease.device.limits, lease.tier,
      gpu.probeArea ? undefined : gpu.safeArea ?? undefined);
    gpu.renderArea = size.width * size.height;
    this.displayScale = Math.min(size.width / camera.width, size.height / camera.height);
    if (size.width !== camera.width || size.height !== camera.height) {
      if (!lease.tier) this.gpu.downgrade(gpu.safeArea && !gpu.probeArea && camera.width * camera.height > gpu.safeArea
        ? 'Resolution reduced to the size this device held before its graphics were lost.'
        : 'Resolution adjusted to fit the graphics device.');
      args[1] = {...camera, ...size};
    }
    const {faults} = gpu;
    // Asked for only after errors: what a pass that is out waits to see change, and what a stopped renderer does.
    const scene = () => JSON.stringify([args[6] ?? args[0], args[2], gpu.bodies, gpu.things.edits], (_, v: unknown) => typeof v === 'bigint' ? String(v) : v);
    if (faults.changed(scene)) resources.forget();
    try {
      const telemetry = lease.scope('Display frame', () => this.hosts.photograph(args));
      if (!telemetry.held) this.drawnSize = size;
      if (this.picture.shown) {
        this.shownView = cameraViewKey(args[1]);
        this.standsFor ||= this.shownView;
        this.whole = !telemetry.dustAccumulating && !telemetry.opticsPending && !telemetry.hierarchy.spawnsThisFrame;
      } else this.standsFor = '';
      return telemetry;
    } catch (error) {
      gpu.frameFailed(error);
      throw error;
    }
  }

  /** False while an error of ours that no pass can be blamed for stands in the way of just this view. */
  mayDraw(params: ProceduralGalaxyParams, camera: CameraState, obs: ObsState): boolean {
    return this.gpu.faults.mayDraw(() => JSON.stringify([params, camera, obs, this.gpu.bodies, this.gpu.things.edits], (_, v: unknown) => typeof v === 'bigint' ? String(v) : v));
  }

  restartWorker() { this.current.prefetch?.restart(); }
}
