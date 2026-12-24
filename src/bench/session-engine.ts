// The web benchmark engine: the runner's BenchEngine over one RendererSession.
// Scenes and flights come from tests/motion-paths.ts, the same poses the
// motion and live-fps harness replays. Optics modes install Observe-library
// devices exactly as the device picker does.

import { origin, placements, trajectory } from '../../tests/motion-paths';
import { compile, currentGraph, graph, installIdeal } from '../graph/observe';
import { choices } from '../ui/device-picker';
import { findScenario } from '../photometric/presets';
import { buildGalaxyScene } from '../photometric/scene/galaxy-spec';
import { makeDefaultObs } from '../session/defaults';
import type { RendererSession } from '../session/renderer-session';
import type { CameraState } from '../core/camera';
import type { ObsState, ProceduralGalaxyParams } from '../photometric/types';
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
}

function replace<T extends object>(target: T, source: T) {
  for (const key of Object.keys(target) as (keyof T)[]) delete target[key];
  Object.assign(target, structuredClone(source));
}

export class SessionEngine implements BenchEngine<CameraState> {
  private poseKey = '';
  private readonly counts = new Map<string, {flight: number; hold: number; reverse: number}>();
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
    s.applyPreset(saved.scenario);
    replace(s.params, saved.params);
    replace(s.camera, saved.camera);
    replace(s.obs, saved.obs);
    s.customBands = saved.customBands;
    s.continuousRender = saved.continuousRender;
    s.timelinePlaying = saved.timelinePlaying;
    s.syncInstrument();
    s.markModelDirty();
    s.scriptedRafActive = saved.scripted;
    s.renderer.gpu.probeArea = false;
    this.poseKey = '';
  }

  loadScene(scene: BenchScene): string | null {
    const s = this.session;
    s.applyPreset(scene.preset);
    if (scene.placements) {
      s.setParams({placements} as Partial<ProceduralGalaxyParams>);
      const galaxies = buildGalaxyScene(s.params).galaxies.length;
      if (galaxies !== placements.length) return `Engine has no rigid galaxy placements (${galaxies} galaxy rendered)`;
    }
    this.poseKey = '';
    return null;
  }

  setOptics(optics: BenchOptics) {
    const s = this.session;
    // Start from the scenario's own instrument, as a new page would.
    const obs = makeDefaultObs();
    installIdeal(obs);
    Object.assign(obs, findScenario(s.activeScenario.id).obsPatch);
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
    return {width: this.canvas.width, height: this.canvas.height};
  }

  path(scene: BenchScene): PathFrame<CameraState>[] {
    const s = this.session;
    const {width, height} = s.camera;
    s.setCamera(origin(scene.path, s.params));
    s.setCamera({width, height});
    const frames = trajectory(scene.path, structuredClone(s.camera));
    const firstHold = frames.findIndex(f => f.hold);
    this.poseKey = '';
    return frames.map((f, i) => ({
      pose: {...f.pose, width, height},
      phase: f.hold ? 'hold' : firstHold >= 0 && i > firstHold ? 'reverse' : 'flight',
    }));
  }

  poseCounts(scene: BenchScene) {
    let counts = this.counts.get(scene.path);
    if (!counts) {
      const frames = trajectory(scene.path, structuredClone(this.session.camera));
      const hold = frames.filter(f => f.hold).length;
      const flight = frames.findIndex(f => f.hold);
      counts = {flight, hold, reverse: frames.length - flight - hold};
      this.counts.set(scene.path, counts);
    }
    return counts;
  }

  setPose(pose: CameraState) {
    // A held pose is not an edit: the session must be free to go idle.
    const key = JSON.stringify(pose);
    if (key === this.poseKey) return;
    this.poseKey = key;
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
        scenario: s.activeScenario.id,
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
    return {...this.session.boot};
  }
}
