import { views } from './engine/debug-views';
import { barePanel, pictureMode } from './app/bare-picture';
import { missingLight } from './session/missing-light';
import { runFrameLoop } from './session/frame-loop';
// Headless entry (headless.html): one RendererSession on a bare canvas, with no UI, banner or
// stamp. Batch tools drive it through window.__galaxySession; Galaxy-JEPA's
// tools/realism_loop/webgpu_batch_render.mjs does so when a batch spec sets `entry: "headless"`.
// The frame loop is the app's (session.advance + session.frame on every animation frame), so a
// headless render settles exactly as the app does.

import type { CameraControlMode, CameraState } from './core/camera';
import type { ObsState, ProceduralGalaxyParams, SurveyPresetId } from './makers/galaxy/types';
import type { BodyScene } from './engine/body/scene';
import { INITIAL_SCENARIO } from './engine/config/initial-scenario';
import { NO_FLY_INPUT, RendererSession, defaultSessionState, encodeReadback, type BackendKind, type EncodedReadback, type SessionState } from './session/renderer-session';
import type { LinearReadbackOptions } from './engine/camera/readback';

export interface HeadlessSessionApi {
  backend: BackendKind;
  bareFlight(width: number, height: number, fps: number): ReturnType<typeof import('./app/bare-flight').bareFlight>;
  flightError?: string;
  flight?: Awaited<ReturnType<HeadlessSessionApi['bareFlight']>>;
  clock: RendererSession['clock'];
  atRest(): boolean;
  deepField?: ReturnType<typeof import('./app/measure/deep-field').deepField>['json'];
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
  /** Put a star system in the scene (engine/body/scene.ts), or take it out. */
  setBodies: (scene: BodyScene | null) => void;
  /** The scene's place in the catalogue's universe, once it is open. */
  universe: () => RendererSession['universe'];
  /** Star systems from seeds and from the galaxy's own stars (session/star-system.ts). */
  starSystem: RendererSession['starSystem'];
  /** Seconds a changed frame stands for, for films drawn slower than they play; undefined: the clock's. */
  frameSeconds: (seconds?: number) => void;
  /** Keep the exposure the meter chose for the picture shown, for comparisons: [seconds, f-number]. */
  holdExposure: () => Promise<[number, number]>;
  /** Seconds, f-number, metered light, ISO, frames, and the black, white and stretch the picture is shown with. */
  exposure: () => Promise<number[]>;
  readback: (options?: LinearReadbackOptions) => Promise<EncodedReadback>;
  picture: () => Promise<string>;
  /** Any number of registered bands, each with a colour (engine/camera/observe/band-colours.ts); returns what is wrong, if anything. */
  bandPalette: RendererSession['applyBandPalette'];
  /** The session itself, for the views that read it. */
  session: RendererSession;
  /** The renderer itself, for tools that must reach inside it. */
  renderer: RendererSession['renderer'];
  /** Galaxies marched, rays cut short, and why any galaxy is missing. `counted`: the picture is drawn once more for its longest walks. */
  march: (counted?: boolean) => ReturnType<RendererSession['renderer']['marchReport']>;
  state: () => SessionState;
  telemetry: () => RendererSession['telemetry'];
  /** Any three channels, 100 Hz to 1e20 eV; returns what the picture leaves out. */
  observeBands: (channels: Parameters<RendererSession['observeBands']>[0]) => string[];
}

declare global {
  interface Window {
    __galaxySession?: HeadlessSessionApi;
    /** Set by a tool before the page loads: called once with the session, before its first frame. */
    __beforeFrames?: (api: HeadlessSessionApi, session: RendererSession) => void;
  }
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('galaxy-canvas') as HTMLCanvasElement;
  const query = new URLSearchParams(location.search), picture = pictureMode(query);
  const scenarioId = query.get('scenario') ?? INITIAL_SCENARIO;
  const session = await RendererSession.create(canvas, () =>
    defaultSessionState(Math.max(256, window.innerWidth), Math.max(256, window.innerHeight), scenarioId),
  scenarioId, picture);
  const showBare = barePanel(session);
  if (picture.bare && query.has('place')) {
    const { loadUniversePlace } = await import('./app/bench/load-place');
    const { findPlace } = await import('./app/bench/places');
    await loadUniversePlace(session, findPlace(query.get('place')!));
  }
  if (picture.bare) session.debug.hideGalaxies = query.get('galaxies') === '0';
  if (picture.bare && query.has('cells')) {
    const channel = query.get('cells'), choices = views.flatMap(v => v.channel ?? []);
    if (!choices.some(c => c === channel)) throw Error('Choose ' + choices.join(', '));
    Object.assign(session.debug, { showOctree: true, octreeChannel: channel, fillCells: query.get('fill') === '1' });
  }
  // The batch perf tools read per-pass GPU timings from this entry.
  session.renderer.setProfiling('headless', true);

  const field = new URLSearchParams(location.search).has('deep-field')
    ? (await import('./app/measure/deep-field')).deepField(session, canvas) : undefined;
  if (!field) window.addEventListener('resize', () => {
    session.setCamera({
      width: Math.max(256, window.innerWidth),
      height: Math.max(256, window.innerHeight),
    });
  });

  window.__galaxySession = {
    backend: session.backend,
    bareFlight: async (width, height, fps) => (await import('./app/bare-flight')).bareFlight(session, width, height, fps),
    clock: session.clock,
    atRest: () => session.atRest(performance.now()),
    deepField: field?.json,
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
    setBodies: (scene) => session.setBodies(scene),
    universe: () => session.universe,
    starSystem: session.starSystem,
    bandPalette: (bands) => session.applyBandPalette(bands),
    frameSeconds: (seconds) => { session.frameSeconds = seconds; },
    holdExposure: async () => {
      const [exposureTimeSec, fNumber, , iso, stackCount] = await session.renderer.readExposurePlan();
      session.setObs({ exposureProgram: 'M', exposureTimeSec, iso, stackCount: Math.max(1, Math.round(stackCount)) });
      return [exposureTimeSec, fNumber];
    },
    exposure: () => session.renderer.readExposurePlan(),
    readback: async (options) => encodeReadback(await session.readback(options)),
    picture: async () => {
      await session.renderer.filmFetched(session.obs);
      for (let tries = 0; tries < 200; tries++) {
        // A frame is refused while others are under way: a heavy scene's last one can outlast its settling.
        const busy = session.renderer.isGpuQueueSaturated();
        if (session.frame(performance.now(), true)) return canvas.toDataURL('image/png').split(',')[1]!;
        if (!busy) throw new Error('the renderer gave no snapshot frame, with the queue free');
        console.warn('picture: queue busy, waiting');
        await session.renderer.waitForGpuIdle();
        await new Promise((r) => setTimeout(r, 20));
      }
      throw new Error('no snapshot frame: the queue stayed busy');
    },
    session,
    renderer: session.renderer,
    march: (counted) => session.renderer.marchReport(counted ? () => window.__galaxySession!.picture() : undefined),
    state: () => ({ params: session.params, camera: session.camera, obs: session.obs }),
    telemetry: () => session.telemetry,
    observeBands: (channels) => {
      session.observeBands(channels);
      return missingLight(session);
    },
  };

  window.__beforeFrames?.(window.__galaxySession, session);

  if (query.get('flight') === '1') {
    const { liveFlight } = await import('./app/live-flight');
    try { return await liveFlight(session, canvas, window.__galaxySession); }
    catch (error) { window.__galaxySession.flightError = String(error); throw error; }
  }
  if (query.get('flight') === 'capture') return;
  let lastFrameTime = performance.now();
  const tick = (now: number): void => {
    if (!session.scriptedRafActive) {
      const dtSec = Math.min(Math.max((now - lastFrameTime) * 0.001, 0.001), 0.1);
      lastFrameTime = now;
      session.advance(dtSec, NO_FLY_INPUT);
      if (session.frame(now) && picture.bare && query.get('numbers') !== '0') showBare();
    }
  };
  runFrameLoop(session, canvas, tick);
}

boot().catch((error: unknown) => {
  console.error('Headless renderer failed to start', error);
});
