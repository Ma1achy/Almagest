import { optics } from '../rosse-core/optical-zoom';
import { encodeReadback, type RendererSession, type EncodedReadback, type LinearReadbackOptions } from '../session/renderer-session';
import { flightFrames } from '../photometric/scene/frames';
import { galaxyScale } from '../photometric/scene/units';
import { startGoToPoint3D, stepFlyCamera, type CameraControlMode, type CameraState, type FlyInputState } from '../rosse-core/camera';
import type { DebugOverlayConfig, ObsState, ProceduralGalaxyParams, SurveyPresetId } from '../photometric/types';
import { type PerfMonitorSnapshot } from '../photometric/perf-monitor';
import { type CorePresetId } from '../photometric/procedural';
import {
  PhotometricGalaxyRenderer,
  type BenchmarkSequenceResult,
  type CpuStageTimingsMs,
  type GpuPassTimingsMs,
} from '../photometric/renderer';

type LinearSceneReadbackOptions = LinearReadbackOptions;

export interface GalaxyViewerApi {
  getState: () => {
    params: ProceduralGalaxyParams;
    camera: CameraState;
    obs: ObsState;
    debug: DebugOverlayConfig;
    lastTelemetry: RendererSession['telemetry'];
    perfSnapshot: PerfMonitorSnapshot;
    guiHidden: boolean;
  };
  getPerfSnapshot: () => PerfMonitorSnapshot;
  resetPerfMonitor: () => void;
  setContinuousRender: (enabled: boolean) => void;
  recordScriptedRafSequence: (
    cameras: CameraState[],
    opts?: { warmupFrames?: number; measureContinuity?: boolean },
  ) => Promise<{
    snapshot: PerfMonitorSnapshot;
    frames: Array<{
      frameIndex: number;
      rafTimestampMs: number;
      rafDeltaMs: number;
      cpu: CpuStageTimingsMs | undefined;
      gpu: GpuPassTimingsMs | null | undefined;
      activeSplats: number;
    }>;
    continuity: BenchmarkSequenceResult['continuity'];
  }>;
  setPreset: (idOrRosseName: string | CorePresetId) => void;
  surpriseMe: () => void;
  setGuiVisible: (visible: boolean) => void;
  setParams: (patch: Partial<ProceduralGalaxyParams>) => void;
  applySceneConditioning: (input: unknown) => void;
  setObs: (patch: Partial<ObsState>) => void;
  setCamera: (patch: Partial<CameraState>) => void;
  setCameraMode: (mode: CameraControlMode) => void;
  setZoom: (zoom: number, panGal?: [number, number, number]) => void;
  setWavelengthUm: (centerUm: number) => void;
  setSurveyPreset: (preset: SurveyPresetId) => void;
  setDebugOverlay: (patch: Partial<DebugOverlayConfig>) => void;
  stepFly: (input: Partial<FlyInputState>, dtSec: number) => void;
  flyToTarget3D: (targetPos: [number, number, number], opts?: { standoffHr?: number; durationSec?: number }) => void;
  renderSceneLinear: (opts?: LinearSceneReadbackOptions) => Promise<number[]>;
  renderSceneLinearB64: (opts?: LinearSceneReadbackOptions) => Promise<EncodedReadback>;
  readAutoExposureState: () => Promise<[number, number, number, number]>;
  benchmarkCameraSequence: (
    cameras: CameraState[],
    opts?: { warmupFrames?: number; measureContinuity?: boolean },
  ) => Promise<BenchmarkSequenceResult>;
}

declare global {
  interface Window {
    __galaxyRenderer?: PhotometricGalaxyRenderer;
    __galaxyViewer?: GalaxyViewerApi;
  }
}

export function installViewerApi(session: RendererSession, viewportRoot: HTMLElement, actions: {
  syncModeUi(): void;
  applyPreset(id: string): void;
  runSurprise(): void;
  setAllGuiVisible(visible: boolean): void;
  switchCameraMode(mode: CameraControlMode): void;
}) {
  const {params, camera, obs, renderer, debug: debugCfg, perfMonitor} = session;
  const {syncModeUi, applyPreset, runSurprise, setAllGuiVisible, switchCameraMode} = actions;
  const markDirty = () => session.markDirty();
  const applyParamPatch = (patch: Partial<ProceduralGalaxyParams>): void => {
    session.setParams(patch);
    syncModeUi();
  };

  window.__galaxyViewer = {
    getState: () => ({
      params,
      camera,
      obs,
      debug: debugCfg,
      lastTelemetry: session.telemetry,
      perfSnapshot: perfMonitor.getSnapshot(),
      guiHidden: viewportRoot.classList.contains('ui-cinema-hidden'),
    }),
    getPerfSnapshot: () => perfMonitor.getSnapshot(),
    resetPerfMonitor: () => perfMonitor.reset(),
    setContinuousRender: (enabled) => {
      session.continuousRender = Boolean(enabled);
      if (session.continuousRender) markDirty();
    },
    recordScriptedRafSequence: async (cameras, opts) => {
      if (cameras.length === 0) {
        throw new Error('recordScriptedRafSequence requires at least 1 CameraState');
      }
      const generation = renderer.generation;
      const nextFrame = (draw: FrameRequestCallback) => new Promise<void>((resolve, reject) => {
        requestAnimationFrame(now => {
          if (renderer.generation !== generation || !renderer.ready) {
            reject(new DOMException('Graphics interrupted during sequence', 'AbortError'));
            return;
          }
          try { draw(now); resolve(); } catch (error) { reject(error); }
        });
      });
      const warmup = Math.max(0, Math.floor(opts?.warmupFrames ?? 6));
      session.scriptedRafActive = true;
      renderer.setProfiling('script', true);
      try {
        // Warm-up pass over real requestAnimationFrame callbacks so pipelines & LOD blocks settle
        for (let w = 0; w < warmup; w++) {
          await nextFrame(() => {
            Object.assign(camera, cameras[0]!);
            renderer.render(
              params,
              camera,
              obs,
              false,
              Boolean(debugCfg.showCriticalCaustics),
              false,
              session.paramsEpoch,
              // Timed like the session: the dust march refines across frames.
              undefined, false, null, true,
            );
          });
        }

        perfMonitor.reset();
        const frames: Array<{
          frameIndex: number;
          rafTimestampMs: number;
          rafDeltaMs: number;
          cpu: CpuStageTimingsMs | undefined;
          gpu: GpuPassTimingsMs | null | undefined;
          activeSplats: number;
        }> = [];
        let prevNow = -1;

        // Prime t_0 rAF anchor so frameIndex=0..N-1 every have an exact consecutive rAF delta
        await nextFrame((now0) => {
          performance.mark('galaxy_perf_seq_anchor');
          prevNow = now0;
          Object.assign(camera, cameras[0]!);
          const tel0 = renderer.render(
            params,
            camera,
            obs,
            false,
            Boolean(debugCfg.showCriticalCaustics),
            false,
            session.paramsEpoch,
            undefined, false, null, true,
          );
          session.lastTelemetry = tel0;
          perfMonitor.recordRenderedRafFrame(
            now0,
            Boolean(tel0.hasTimestampQuery),
            tel0.cpuStages,
            tel0.gpuPasses,
            tel0.hierarchy,
            tel0.starfield,
            tel0.activeSplatCount,
          );
        });

        for (let i = 0; i < cameras.length; i++) {
          await nextFrame((now) => {
            performance.mark(`galaxy_perf_seq_frame_${i}`);
            Object.assign(camera, cameras[i]!);
            const tel = renderer.render(
              params,
              camera,
              obs,
              false,
              Boolean(debugCfg.showCriticalCaustics),
              false,
              session.paramsEpoch,
              // Timed like the session: the dust march refines across frames.
              undefined, false, null, true,
            );
            session.lastTelemetry = tel;
            perfMonitor.recordRenderedRafFrame(
              now,
              Boolean(tel.hasTimestampQuery),
              tel.cpuStages,
              tel.gpuPasses,
              tel.hierarchy,
              tel.starfield,
              tel.activeSplatCount,
            );
            const dt = prevNow >= 0 ? now - prevNow : 0;
            prevNow = now;
            frames.push({
              frameIndex: i,
              rafTimestampMs: Number(now.toFixed(3)),
              rafDeltaMs: Number(dt.toFixed(3)),
              cpu: tel.cpuStages,
              gpu: tel.gpuPasses,
              activeSplats: tel.activeSplatCount,
            });
          });
        }

        const snapshot = perfMonitor.getSnapshot();
        let continuity: BenchmarkSequenceResult['continuity'] = null;
        if (opts?.measureContinuity) {
          const contRes = await renderer.benchmarkCameraSequence(params, cameras, obs, {
            warmupFrames: 2,
            measureContinuity: true,
          });
          continuity = contRes.continuity;
        }
        return { snapshot, frames, continuity };
      } finally {
        session.scriptedRafActive = false;
        renderer.setProfiling('script', false);
        markDirty();
      }
    },
    setPreset: (id) => applyPreset(id),
    surpriseMe: () => runSurprise(),
    setGuiVisible: (visible) => setAllGuiVisible(visible),
    setParams: applyParamPatch,
    applySceneConditioning: (input) => {
      if (session.applySceneConditioning(input)) syncModeUi();
    },
    setObs: (patch) => {
      session.setObs(patch);
      if (patch.bandIds) session.customBands = [...patch.bandIds];
      syncModeUi();
    },
    setCamera: (patch) => {
      session.setCamera(patch);
      syncModeUi();
    },
    setCameraMode: (m) => switchCameraMode(m),
    setZoom: (zm, pan) => {
      const lens=optics(camera,obs);
      session.setCamera(lens.adjustable ? {focalLength_mm:lens.relay*lens.focal*zm/camera.zoom} : {zoom:zm});
      if (pan) camera.panGal = [...pan] as [number, number, number];
      markDirty();
    },
    setWavelengthUm: (um) => { session.applyContinuousWavelength(um); syncModeUi(); },
    setSurveyPreset: (pid) => { session.applySurveyPreset(pid); syncModeUi(); },
    setDebugOverlay: (patch) => {
      Object.assign(debugCfg, patch);
      if (patch.shaderDebugMode !== undefined) {
        obs.shaderDebugMode = patch.shaderDebugMode;
      }
      syncModeUi();
      markDirty();
    },
    stepFly: (inp, dtSec) => {
      if (camera.mode !== 'fly') switchCameraMode('fly');
      stepFlyCamera(
        camera,
        {
          forward: inp.forward ?? 0,
          right: inp.right ?? 0,
          up: inp.up ?? 0,
          roll: inp.roll ?? 0,
          yawDeltaRad: inp.yawDeltaRad ?? 0,
          pitchDeltaRad: inp.pitchDeltaRad ?? 0,
        },
        dtSec,
        renderer.getStructureAnchors(),
        flightFrames(galaxyScale(session.params)),
      );
      markDirty();
    },
    flyToTarget3D: (targetPos, opts) => {
      startGoToPoint3D(camera, targetPos, opts);
      syncModeUi();
      markDirty();
    },
    renderSceneLinear: async (options) => Array.from((await session.readback(options)).planar),
    renderSceneLinearB64: async (options) => encodeReadback(await session.readback(options)),
    readAutoExposureState: () => renderer.readAutoExposureState(),
    benchmarkCameraSequence: async (cameras, opts) => {
      const res = await renderer.benchmarkCameraSequence(params, cameras, obs, opts);
      markDirty();
      return res;
    },
  };
}
