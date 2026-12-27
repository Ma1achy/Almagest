import { startReport } from '../start-times';
// The web benchmark engine: the runner's BenchEngine over one RendererSession.
// Every benchmark scene is a real place in the one universe (places.ts / load-place.ts).
// Optics modes install Observe-library devices exactly as the device picker does.

import { compile, currentGraph, graph, installIdeal } from '../../engine/camera/graph/observe';
import { choices } from '../../ui/device-picker';
import { makeDefaultObs } from '../../session/defaults';
import { NO_FLY_INPUT, type RendererSession } from '../../session/renderer-session';
import type { SavedSystem } from '../../session/star-system';
import type { CameraState } from '../../core/camera';
import type { ObsState, ProceduralGalaxyParams } from '../../makers/galaxy/types';
import { BENCH_FLIGHT_POSES, BENCH_HOLD_POSES, BENCH_REVERSE_POSES, loadUniversePlace, placeTrajectory } from './load-place';
import type { LoadedPlace } from './loaded-place';
import { drawnResolution, stillLoading } from './places';
import type { BenchEngine, EngineFrame, PathFrame } from './runner';
import { FIXED_OBS, type BenchOptics, type BenchScene } from './scenarios';
import type { QualityRecord } from './schema';

interface Saved {
  scenario: string;
  params: ProceduralGalaxyParams;
  camera: CameraState;
  obs: ObsState;
  customBands: [string, string, string];
  continuousRender: boolean;
  timelinePlaying: boolean;
  scripted: boolean;
  clockNow: bigint;
  system: SavedSystem | null;
}

function replace<T extends object>(target: T, source: T) {
  for (const key of Object.keys(target) as (keyof T)[]) delete target[key];
  Object.assign(target, structuredClone(source));
}

export class SessionEngine implements BenchEngine<CameraState> {
  private poseKey = '';
  private loaded: LoadedPlace | null = null;
  private edited: {dust?: number; metering?: ObsState['meteringMode']} = {};

  constructor(private readonly session: RendererSession, private readonly canvas: HTMLCanvasElement) {}

  get backend() { return this.session.backend; }
  get timestampQuery() { return Boolean(this.session.renderer.device?.features.has('timestamp-query')); }
  ok() { return this.session.renderer.ready; }

  gpuStatus() {
    const gpu = this.session.renderer.gpu;
    // A paused context (page hidden) is not a lost one.
    return {ok: gpu.phase === 'ready', recoveries: gpu.telemetry.recoveryCount, reason: gpu.lastError || null,
      lossReason: gpu.lastLoss || null,
      unavailable: gpu.adapterGone, workerRestarts: gpu.workerRestarts, workerReason: gpu.workerReason};
  }

  begin(): Saved {
    const s = this.session;
    const saved: Saved = {
      scenario: s.activeScenario.id, params: structuredClone(s.params), camera: structuredClone(s.camera),
      obs: structuredClone(s.obs), customBands: [...s.customBands], continuousRender: s.continuousRender,
      timelinePlaying: s.timelinePlaying, scripted: s.scriptedRafActive,
      clockNow: s.clock.now,
      system: s.starSystem.saved ? structuredClone(s.starSystem.saved) : null,
    };
    // The runner owns every display callback until end(). It probes canvas
    // sizes on its own ladder, above an area learned from an earlier loss.
    s.renderer.gpu.probeArea = true;
    s.scriptedRafActive = true;
    s.continuousRender = false;
    s.timelinePlaying = false;
    return saved;
  }

  end(state: unknown) {
    const saved = state as Saved;
    const s = this.session;
    s.starSystem.close();
    s.setBodies(null);
    s.clock.now = saved.clockNow;
    s.applyPreset(saved.scenario);
    replace(s.params, saved.params);
    replace(s.camera, saved.camera);
    replace(s.obs, saved.obs);
    s.customBands = saved.customBands;
    s.continuousRender = saved.continuousRender;
    s.timelinePlaying = saved.timelinePlaying;
    if (saved.system) s.starSystem.open(saved.system);
    s.syncInstrument();
    s.markModelDirty();
    s.scriptedRafActive = saved.scripted;
    s.renderer.gpu.probeArea = false;
    this.loaded = null;
    this.poseKey = '';
  }

  async loadScene(scene: BenchScene): Promise<string | null> {
    this.loaded = await loadUniversePlace(this.session, scene);
    // Advance once so RendererSession opens/retargets its universe catalogue sky.
    this.session.advance(0, NO_FLY_INPUT, true);
    this.poseKey = '';
    return null;
  }

  setOptics(optics: BenchOptics) {
    const s = this.session;
    const keepUniverse = {
      universeAt: s.obs.universeAt,
      universeSeed: s.obs.universeSeed,
      enableDeepField: s.obs.enableDeepField,
      redshiftZ: s.obs.redshiftZ,
      enableForegroundStars: s.obs.enableForegroundStars,
      cirrusStrength: s.obs.cirrusStrength,
      enableLensing: s.obs.enableLensing,
    };
    const obs = makeDefaultObs();
    installIdeal(obs);
    Object.assign(obs, keepUniverse);
    replace(s.obs, obs);
    s.syncInstrument();
    if (optics.device) {
      const device = choices(s.obs.surveyPreset, currentGraph(s.obs).device).find(d => d.name === optics.device);
      if (!device) throw new Error(`Unknown optics device ${optics.device}`);
      compile(graph(device)).install(s);
    }
    s.setObs({...FIXED_OBS, ...optics.obs} as Partial<ObsState>);
    this.poseKey = '';
  }

  setCanvas(width: number, height: number) {
    this.session.setCamera({width, height});
  }

  actualSize() {
    return drawnResolution(this.session, this.canvas);
  }

  loading() {
    return stillLoading(this.session);
  }

  path(scene: BenchScene): PathFrame<CameraState>[] {
    if (!this.loaded || this.loaded.place.id !== scene.id) {
      throw new Error(`Benchmark place '${scene.id}' must be loaded before path()`);
    }
    const {width, height} = this.session.camera;
    this.poseKey = '';
    return placeTrajectory(this.loaded, width, height);
  }

  poseCounts() {
    return {flight: BENCH_FLIGHT_POSES, hold: BENCH_HOLD_POSES, reverse: BENCH_REVERSE_POSES};
  }

  setPose(pose: CameraState) {
    // A held pose is not an edit: the session must be free to go idle.
    const key = JSON.stringify(pose);
    if (key === this.poseKey) return;
    this.poseKey = key;
    for (const k of Object.keys(this.session.camera) as (keyof CameraState)[]) {
      if (!(k in pose)) delete this.session.camera[k];
    }
    Object.assign(this.session.camera, pose);
    this.session.markDirty();
  }

  edit(kind: 'model' | 'detector', apply: boolean) {
    const s = this.session;
    if (kind === 'model') {
      if (apply) {
        this.edited.dust = s.params.dust;
        s.setParams({dust: s.params.dust * 1.05 + .01});
      } else s.setParams({dust: this.edited.dust!});
    } else if (apply) {
      this.edited.metering = s.obs.meteringMode;
      s.setObs({meteringMode: s.obs.meteringMode === 'spot' ? 'matrix' : 'spot'});
    } else s.setObs({meteringMode: this.edited.metering});
  }

  frame(now: number): EngineFrame {
    const s = this.session;
    const renderer = s.renderer;
    s.advance(1 / 60, NO_FLY_INPUT, true);
    const wanted = s.wantsFrame(now);
    const start = performance.now();
    const tel = s.frame(now);
    const cpuMs = performance.now() - start;
    if (!tel) {
      return {wanted, rendered: false, detectorOnly: false, cpuMs, renderCpuMs: null, activeSplats: null, refining: s.isRefining};
    }
    return {
      wanted: true, rendered: true, detectorOnly: Boolean(tel.detectorOnly), cpuMs,
      renderCpuMs: tel.cpuMs, activeSplats: tel.activeSplatCount,
      gpu: renderer.submittedTimings,
      done: renderer.device?.queue.onSubmittedWorkDone(),
      refining: s.isRefining,
    };
  }

  askAgain() { return this.session.renderer.gpu.askAgain(); }

  setProfiling(on: boolean) {
    this.session.renderer.setProfiling('benchmark', on);
  }

  memory() {
    const memory = this.session.renderer.gpu.memory;
    return memory?.active ? memory.snapshot() : null;
  }

  resetPeak() {
    this.session.renderer.gpu.memory?.resetPeak();
  }

  quality(): QualityRecord {
    const s = this.session;
    const t = s.renderer.telemetry;
    return {
      qualityTier: s.qualityTier,
      settings: {
        place: this.loaded?.place.id ?? null,
        address: this.loaded?.place.number ?? null,
        nStellar: s.params.nStellar, nDustEmit: s.params.nDustEmit, nFgStars: s.params.nFgStars,
        renderScale: t.renderScale, gpuTier: t.gpuTier, catalogueReduced: t.catalogueReduced,
        reducedFeatures: t.reducedFeatures,
        surveyPreset: s.obs.surveyPreset, cameraPreset: s.obs.cameraPreset ?? null,
        filmDevice: s.obs.filmDevice ?? null, presentMode: s.obs.presentMode,
        preferHdrDisplay: s.obs.preferHdrDisplay ?? null, motionBlurStrength: s.obs.motionBlurStrength ?? null,
        compactSort: s.renderer.gpu.compactSort, forceSdr: s.renderer.gpu.forceSdr,
      },
    };
  }

  boot() {
    return {...this.session.boot, ...startReport()};
  }
}
