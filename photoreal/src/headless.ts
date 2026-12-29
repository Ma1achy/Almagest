import { runFrameLoop } from './session/frame-loop';
// Headless entry (headless.html): one RendererSession on a bare canvas, with no UI, banner or
// stamp. Batch tools drive it through window.__galaxySession; Galaxy-JEPA's
// tools/realism_loop/webgpu_batch_render.mjs does so when a batch spec sets `entry: "headless"`.
// The frame loop is the app's (session.advance + session.frame on every animation frame), so a
// headless render settles exactly as the app does.

import type { CameraControlMode, CameraState } from './rosse-core/camera';
import type { ObsState, ProceduralGalaxyParams, SurveyPresetId } from './photometric/types';
import { INITIAL_SCENARIO } from './photometric/generated/config';
import {
  NO_FLY_INPUT,
  RendererSession,
  defaultSessionState,
  encodeReadback,
  type BackendKind,
  type EncodedReadback,
  type LinearReadbackOptions,
  type SessionState,
} from './session/renderer-session';

export interface HeadlessSessionApi {
  backend: BackendKind;
  /** Scene in application order: preset first, then the param patch, then scene conditioning. */
  setScene: (scene: {
    preset?: string;
    params?: Partial<ProceduralGalaxyParams>;
    sceneConditioning?: unknown;
  }) => void;
  /** Instrument in application order: survey preset first, then the obs patch. */
  setInstrument: (instrument: { surveyPreset?: SurveyPresetId; obs?: Partial<ObsState> }) => void;
  setCameraMode: (mode: CameraControlMode) => void;
  setCamera: (patch: Partial<CameraState>) => void;
  readback: (options?: LinearReadbackOptions) => Promise<EncodedReadback>;
  /** The converged frame as a base64 PNG, every sample marched in it: the same pixels on every run. */
  picture: () => string;
  state: () => SessionState;
  telemetry: () => RendererSession['telemetry'];
}

declare global {
  interface Window {
    __galaxySession?: HeadlessSessionApi;
  }
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('galaxy-canvas') as HTMLCanvasElement;
  const scenarioId = new URLSearchParams(location.search).get('scenario') ?? INITIAL_SCENARIO;
  const session = await RendererSession.create(canvas, () =>
    defaultSessionState(Math.max(256, window.innerWidth), Math.max(256, window.innerHeight), scenarioId),
  scenarioId);
  // The batch perf tools read per-pass GPU timings from this entry.
  session.renderer.setProfiling('headless', true);

  window.addEventListener('resize', () => {
    session.setCamera({
      width: Math.max(256, window.innerWidth),
      height: Math.max(256, window.innerHeight),
    });
  });

  window.__galaxySession = {
    backend: session.backend,
    setScene: ({ preset, params, sceneConditioning }) => {
      if (preset) session.applyPreset(preset);
      if (params) session.setParams(params);
      if (sceneConditioning !== undefined) session.applySceneConditioning(sceneConditioning);
    },
    setInstrument: ({ surveyPreset, obs }) => {
      if (surveyPreset) session.applySurveyPreset(surveyPreset);
      if (obs) session.setObs(obs);
    },
    setCameraMode: (mode) => {
      session.setCameraMode(mode);
    },
    setCamera: (patch) => session.setCamera(patch),
    readback: async (options) => encodeReadback(await session.readback(options)),
    picture: () => {
      if (!session.frame(performance.now(), true)) throw new Error('no snapshot frame');
      return canvas.toDataURL('image/png').split(',')[1]!;
    },
    state: () => ({ params: session.params, camera: session.camera, obs: session.obs }),
    telemetry: () => session.telemetry,
  };

  let lastFrameTime = performance.now();
  const tick = (now: number): void => {
    if (!session.scriptedRafActive) {
      const dtSec = Math.min(Math.max((now - lastFrameTime) * 0.001, 0.001), 0.1);
      lastFrameTime = now;
      session.advance(dtSec, NO_FLY_INPUT);
      session.frame(now);
    }
  };
  runFrameLoop(session, canvas, tick);
}

boot().catch((error: unknown) => {
  console.error('Headless renderer failed to start', error);
});
