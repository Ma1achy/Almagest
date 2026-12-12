import { tierBudgets } from './subsystems/galaxy-field';
import { GpuContext, viewport } from './gpu/context';
import type { RenderResources } from './renderer';
import { graphicsStatus, showStatus } from '../status-banner';
import { makeDefaultObs } from '../session/defaults';
import { SURVEY_PRESETS } from './spectra';
import type { GeneratedSplatBuffers } from './procedural';
import type { ObsState, ProceduralGalaxyParams } from './types';

type Args<K extends keyof RenderResources> = RenderResources[K] extends (...args: infer A) => unknown ? A : never;

// Keep viewer and inspector references stable. Everything reachable through
// resources, including frame-graph bindings and pending maps, is disposable.
export class RendererOwner {
  private readonly catalogue: {key?: string; data?: GeneratedSplatBuffers} = {};
  private resources?: RenderResources;
  private readonly hierarchy: ReturnType<typeof RenderResources.createHierarchy>;
  readonly gpu: GpuContext;
  private fallback = false;
  constructor(private readonly canvas: HTMLCanvasElement, private readonly Resources: typeof RenderResources) {
    this.hierarchy = Resources.createHierarchy();
    this.gpu = new GpuContext(lease => {
      this.resources = new this.Resources(canvas, this.hierarchy, this.gpu, this.catalogue, lease);
      return this.resources.build(lease);
    }, () => {
      this.resources?.dispose();
      this.resources = undefined;
    }, graphicsStatus, message => showStatus(message, 'notice'));
  }

  async init(): Promise<'webgpu' | 'canvas2d-fallback'> {
    if (!navigator.gpu) {
      this.fallback = true;
      this.resources = new this.Resources(this.canvas, this.hierarchy, this.gpu, this.catalogue);
      return 'canvas2d-fallback';
    }
    await this.gpu.connect();
    return 'webgpu';
  }

  get ready() { return !this.gpu.paused && ((this.fallback && this.gpu.phase === 'starting') || this.gpu.phase === 'ready'); }
  get generation() { return this.gpu.generation; }
  get device() { return this.gpu.lease?.device; }
  get filmReading() { return this.resources?.filmReading; }
  get telescope() { return this.resources?.telescope; }
  get maxTilePairs() { return this.current.maxTilePairs; }
  set maxTilePairs(value: number) { this.current.maxTilePairs = value; }
  get lastGpuPassTimings() { return this.resources?.lastGpuPassTimings; }
  get splatBuffers() { return this.catalogue.data ?? null; }
  getHierarchy() { return this.hierarchy; }
  getDebugSnapshot() { return this.hierarchy.getDebugSnapshot(); }
  getDebugOctreeBoxes() { return this.resources?.getDebugOctreeBoxes() ?? []; }
  getStructureAnchors() { return this.resources?.getStructureAnchors() ?? []; }
  isGpuQueueSaturated() { return !this.ready || !!this.resources?.isGpuQueueSaturated(); }
  async waitForGpuIdle() { await this.current.waitForGpuIdle(); }
  private async read<T>(run: (resources: RenderResources) => Promise<T>) {
    const lease = this.gpu.lease;
    const resources = this.current;
    if (!lease) return run(resources);
    this.gpu.beginReadback();
    try {
      const result = await lease.scope('Readback', () => run(resources));
      await lease.settled();
      return result;
    } catch (error) {
      if (lease.active && error instanceof RangeError) {
        if (/allocation|array buffer|typed array length/i.test(error.message)) lease.fail(error);
        else this.gpu.notice(error.message);
      }
      throw error;
    }
  }
  async readFilmTap() { return this.read(r=>r.readFilmTap()); }
  async readTileDiagnostics() { return this.read(r => r.readTileDiagnostics()); }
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

  private get current() {
    if (!this.resources || !this.ready) throw new DOMException('Graphics unavailable', 'AbortError');
    return this.resources;
  }

  private filters(obs: ObsState) {
    if ((obs.surveyPreset === 'custom_bands' || obs.surveyPreset === 'custom_lambda' ||
        Object.hasOwn(SURVEY_PRESETS, obs.surveyPreset)) &&
        obs.bandIds?.length === 3 && obs.bandWavelengthsUm?.length === 3 &&
        obs.bandWavelengthsUm.every(n => Number.isFinite(n) && n > 0)) return obs;
    this.gpu.notice('Invalid filter data. Using embedded survey filters.');
    const {surveyPreset, bandIds, bandWavelengthsUm} = makeDefaultObs();
    return {...obs, surveyPreset, bandIds, bandWavelengthsUm};
  }

  private requestedStars = 0;
  private actualStars = 0;
  private catalogueReduced = false;

  get telemetry() {
    return {
      ...this.gpu.telemetry,
      renderScale: this.gpu.renderScale,
      requestedStars: this.requestedStars,
      actualStars: this.actualStars,
      catalogueReduced: this.catalogueReduced,
    };
  }

  private bounded(requested: ProceduralGalaxyParams, interactiveScrub = false): ProceduralGalaxyParams {
    const tier = this.gpu.lease?.tier ?? 0;
    const cap = tier === 2 ? 1800 : tier ? 32000 : 200000;
    const count = (n: number) => Math.min(cap, Math.max(0, Number.isFinite(n) ? n : 0));
    const {nStellar, nDustEmit, nFgStars} = requested;
    const limited = [nStellar, nDustEmit, nFgStars].some(n => count(n) !== n);
    const params = tier || limited ? {...requested, qualityTier: 'laptop_32k' as const,
      nStellar: count(nStellar), nDustEmit: count(nDustEmit), nFgStars: count(nFgStars)} : requested;
    const scrubBudgets = interactiveScrub ? tierBudgets(params.qualityTier, true) : null;
    const actual =
      scrubBudgets && params.nStellar > 1800
        ? {
            ...params,
            nStellar: Math.min(params.nStellar, scrubBudgets.nStellarMacro),
            nDustEmit: params.nDustEmit > 0 ? Math.min(params.nDustEmit, scrubBudgets.nDustMacro) : 0,
          }
        : params;

    // Record the inputs to procedural generation, independent of visible LOD counts.
    const reduced = limited || actual.nStellar < nStellar || actual.nDustEmit < nDustEmit;
    if (reduced && (!this.catalogueReduced || this.requestedStars !== nStellar ||
        this.actualStars !== actual.nStellar)) {
      this.gpu.downgrade(`Catalogue reduced: stars ${nStellar} → ${actual.nStellar}, ` +
        `dust ${nDustEmit} → ${actual.nDustEmit}, foreground ${nFgStars} → ${actual.nFgStars}.`);
    }
    this.requestedStars = nStellar;
    this.actualStars = actual.nStellar;
    this.catalogueReduced = reduced;
    return actual;
  }

  render(...args: Args<'render'>) {
    const resources = this.current;
    const lease = this.gpu.lease;
    args[0] = this.bounded(args[0], args[5]);
    args[2] = this.filters(args[2]);
    if (!lease) return resources.render(...args);
    const camera = args[1];
    const scale = args[8] ? 1 : this.gpu.renderScale;
    const size = viewport(camera.width * scale, camera.height * scale, lease.device.limits, lease.tier);
    if (size.width !== camera.width || size.height !== camera.height) {
      if (!lease.tier && scale === 1) this.gpu.downgrade('Resolution adjusted to fit the graphics device.');
      args[1] = {...camera, ...size};
    }
    try {
      return lease.scope('Display frame', () => resources.render(...args));
    } catch (error) {
      lease.fail(error);
      throw error;
    }
  }

  restartWorker() { this.current.prefetch?.restart(); }
}
