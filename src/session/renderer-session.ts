import { mark } from '../core/start';
import { bareParts } from './old-stage/parts';
import { heard } from '../core/spawn';
import { commonIn } from '../universe/common';
import { seedOf } from '../names/universe';
import type { UniverseChanges } from '../names/changes';
import { ChangeShelf } from '../names/change-shelf';
import { GalaxyChanges } from './galaxy-changes';
import { galaxyOf } from './galaxy-scene';
import { universeWish } from './universe-wish';
import { CHANGES_DISC, keepPlaces } from '../makers/galaxy/physics/gas/place-disc';
import { leadBands, paletteProblems, type BandColour } from '../engine/camera/observe/band-colours';
import { UniverseClock } from '../universe/clock';
import { isDisplaced } from '../makers/galaxy/scene/displaced';
import { isGroup } from '../makers/galaxy/scene/galaxy-spec';
import { syncScene, TIMELINE_RATE } from './scene-time';
import { filmDevice } from '../engine/film/device';
import { setFocalLength, optics } from '../engine/camera/optical-zoom';
import { installIdeal, installLook } from '../engine/camera/graph/observe';
import { DEFAULT_LOOK } from '../engine/camera/graph/looks';
import { absolutePitchOffset, USE_GALAXY_POTENTIAL } from '../makers/galaxy/physics/galaxy-model';
import { bindCamera, instrumentFor, placeTarget } from '../engine/camera/camera-state';
import { openedAs, pageFraming } from '../engine/drawn/first/page';
import { luminosityDistanceMpc } from '../universe/scene-cosmology';
import { flightFrames } from '../universe/scene-frames';
import { systemFrames, type BodyScene } from '../engine/body/scene';
import { StarSystemHost } from './star-system';
import { galaxyScale, renderGrid } from '../makers/galaxy/scene/units';
import { INITIAL_SCENARIO } from '../engine/config';
// One renderer session: the GPU device and renderer, plus the scene, camera and instrument state
// they draw and the frame cadence that draws it. It touches no DOM beyond its canvas, so the app
// (main.ts, the lil-gui shell) and the headless entry (headless.ts, the batch tools) are both thin
// clients of it. docs/RENDERER_ARCHITECTURE.md (f) in Galaxy-JEPA; migration step J1.
//
// J1 moved this logic out of main.ts verbatim. Behaviour is pinned by the golden harness, so
// anything here that looks wrong is reported, not fixed.

import {
  defaultCamera,
  enterFlyFromOrbit,
  cameraEye,
  cameraViewKey,
  enterOrbitFromFly,
  jumped,
  ride,
  stepFlyCamera,
  type CameraControlMode,
  type CameraGeometryPolicy,
  type CameraState,
  type FlyInputState,
} from '../core/camera';
import { anyVectorOverlayActive } from '../engine/debug-overlay';
import { viewCamera } from '../engine/film/camera';
import { FramePerformanceMonitor } from '../engine/perf-monitor';
import { InputSnapshot } from '../core/input-snapshot';
import { findScenario, type GalaxyScenarioSpec } from '../makers/galaxy/presets';
import { type CorePresetId } from '../makers/galaxy/procedural';
import type { FrameTelemetry, LinearSceneStage } from '../engine/renderer';
import { RendererOwner } from '../engine/renderer-owner';
import { parseSceneConditioning } from '../makers/galaxy/scene-conditioning';
import {
  isDynamicalMergerEnabled,
} from '../makers/galaxy/sim/merger-sim';
import { REGISTERED_BANDS, SURVEY_PRESETS } from '../makers/galaxy/spectra';
import { CENTRE_UM, channelBand, wavelengthLabel } from '../makers/galaxy/physics/spectrum/passband';
import { tierBudgets } from '../makers/galaxy/subsystems/galaxy-field';
import type {
  DebugOverlayConfig,
  ObsState,
  ProceduralGalaxyParams,
  QualityTierId,
  SurveyPresetId,
} from '../makers/galaxy/types';
import {
  continuousWavelengthTriplet,
  ensureParamDefaults,
  makeDefaultDebugConfig,
  makeDefaultObs,
} from './defaults';

/** One channel of `observeBands`. */
export interface ChannelChoice { um: number; width?: number | null }

export type BackendKind = Awaited<ReturnType<RendererOwner['init']>>;

/** The three state objects a session draws. The session keeps their identity for its lifetime. */
export interface SessionState {
  params: ProceduralGalaxyParams;
  camera: CameraState;
  obs: ObsState;
}

export interface LinearReadbackOptions {
  width?: number;
  height?: number;
  bandIds?: [string, string, string];
  bandWavelengthsUm?: [number, number, number];
  stage?: LinearSceneStage;
  geometryPolicy?: CameraGeometryPolicy;
  /** Angular size of one readback pixel, when the caller has fixed it by its framing. */
  pixelScaleArcsec?: number;
}

export interface ReadbackUnits {
  fluxUnit: 'nMgy/px' | 'dimensionless';
  pixelScaleArcsec: number;
  pixelScaleBasis: 'caller-declared' | 'camera';
}

export interface LinearReadback extends ReadbackUnits {
  planar: Float32Array;
  width: number;
  height: number;
  stage: LinearSceneStage;
}

/** Fly input with no keys held and no pointer motion. */
export const NO_FLY_INPUT: Readonly<FlyInputState> = Object.freeze({
  forward: 0,
  right: 0,
  up: 0,
  roll: 0,
  yawDeltaRad: 0,
  pitchDeltaRad: 0,
});

/** The app's first frame: a scenario (the initial one by default), the default instrument and
 * the scenario's camera at the given size. A scenario with an in-situ pose starts there. */
export function defaultSessionState(width: number, height: number, scenarioId: string = INITIAL_SCENARIO): SessionState {
  const scenario = findScenario(scenarioId);
  const obs=makeDefaultObs();
  installLook(obs, DEFAULT_LOOK);
  Object.assign(obs, scenario.obsPatch);
  return {
    params: ensureParamDefaults(structuredClone(scenario.params)),
    camera: {
      ...defaultCamera(width, height),
      inclDeg: scenario.camera.inclDeg,
      azDeg: scenario.camera.azDeg,
      paDeg: scenario.camera.paDeg,
      zoom: 0.68,
      ...structuredClone(scenario.camera.pose),
    },
    obs,
  };
}

/** Exposure and display levels go two thirds of the way to a new light in this time, or slower where the picture would step (auto-exposure-hist.wgsl). */
const LIGHT_SECONDS = .45;
/** Seconds of pictures in which light that is to be kept is read. */
const LIGHT_READ = 1;


/** Milliseconds that the shutter waits for a standing view to settle. */
const PICTURE_WAITS = 4000;
/** Why an opening ended that a later one took the place of. */
const CALLED_OFF = 'Another universe was asked for';

/** All that a lens is: a scene sets some of it, and the next one starts from the defaults again. */
const LENS = ['lensMode', 'einsteinRadius', 'lensAxisRatioQ', 'lensCoreRadius', 'lensPaDeg', 'lensLock', 'shearGamma', 'shearPhiDeg', 'enableLensedSource', 'sourceOffsetX', 'sourceOffsetY', 'sourceScale', 'sourceRedshiftZ'] as const satisfies readonly (keyof ObsState)[];

export class RendererSession {
  readonly params: ProceduralGalaxyParams;
  readonly camera: CameraState;
  readonly obs: ObsState;
  readonly debug: DebugOverlayConfig = makeDefaultDebugConfig();
  readonly perfMonitor = new FramePerformanceMonitor(240);

  activeScenario: GalaxyScenarioSpec = findScenario(INITIAL_SCENARIO);
  /** Earth-foreground sky layers and observer distance the loaded scenario set for itself; a saved link sets none. */
  private scenarioSky: Partial<Pick<ObsState, 'enableForegroundStars' | 'cirrusStrength' | 'distanceMpc' | 'redshiftZ'>> = {};
  /** The tier a scenario change keeps; params.qualityTier can be patched apart from it. */
  qualityTier: QualityTierId;
  /** Red, green and blue channel band ids that the 'custom_bands' filter set uses. */
  customBands: [string, string, string];

  private dirtyNow = true;
  get dirty(): boolean { return this.dirtyNow; }
  set dirty(on: boolean) { this.dirtyNow = on; if (on) { this.asked = true; this.onWake?.(); } }
  /** A frame was asked for while another was being drawn: it must not be lost at the end of that one. */
  private asked = false;
  /** The frame loop may have gone to sleep. */
  onWake?: () => void;
  continuousRender = false;
  /** A scripted sequence or readback owns the renderer; the frame loop stands aside. */
  scriptedRafActive = false;
  paramsEpoch = 1;
  interactiveScrub = false;
  timelinePlaying = false;
  /** The universe's time (docs/clock.md). */
  readonly clock = new UniverseClock();
  saveOf: () => number = () => 0;
  private stores?: ChangeShelf;
  get changeShelf(): ChangeShelf {
    if (!this.stores) { this.stores = new ChangeShelf(); this.stores.clock = () => this.clock.now; }
    return this.stores;
  }
  get changes(): UniverseChanges { return this.changeShelf.of(seedOf(this.obs), commonIn(this.obs), this.saveOf()); }
  private galaxies?: GalaxyChanges;
  get galaxy(): GalaxyChanges {
    const s = this;
    return this.galaxies ??= new GalaxyChanges({ get params() { return s.params; }, get changes() { return s.changes; }, galaxyAt: () => galaxyOf(s) });
  }
  changesMoved(): void {
    if (this.galaxy.lay()) this.markModelDirty();
    this.starSystem?.refresh();
    this.markDirty();
  }
  /** Views by echo and laser may be chosen (senses/): off until their pictures have been judged. */
  senses = false;
  private applied?: bigint;
  lastTelemetry: FrameTelemetry | null = null;
  private bootTimes?: {firstFrameMs: number | null; settledMs: number | null};
  private adaptUntil = 0;
  private readonly lastOpticalView = new InputSnapshot();
  private lastPattern?: ObsState['meteringMode'];
  private lastDevelopment?: number;
  private lastTemperature?: number;
  private refining = false;
  private scrubSettleTimer: ReturnType<typeof setTimeout> | null = null;

  private constructor(
    readonly renderer: RendererOwner,
    readonly backend: BackendKind,
    initial: SessionState,
    scenarioId?: string,
  ) {
    if (scenarioId) this.useScenario(findScenario(scenarioId));
    this.params = initial.params;
    this.camera = initial.camera;
    this.obs = initial.obs;
    if (!this.camera.deviceId) bindCamera(this.camera,this.params,this.obs);
    this.qualityTier = (this.params.qualityTier ?? 'desktop_96k') as QualityTierId;
    this.customBands = [this.obs.bandIds[0], this.obs.bandIds[1], this.obs.bandIds[2]];
    renderer.gpu.onOpticsReady = () => this.markDirty();
  }

  /** `scenarioId` names the scenario `initial` was built from; omit it for a saved link. */
  static async create(
    canvas: HTMLCanvasElement,
    initial: (renderer: RendererOwner) => SessionState,
    scenarioId?: string,
    picture?: { bare: boolean; uncapped?: boolean; font: import('../engine/flat-scene').BitmapFont },
  ): Promise<RendererSession> {
    const renderer = new RendererOwner(canvas, async () => (await import('../engine/renderer')).RenderResources, picture?.bare, bareParts(picture?.font ?? {}));
    const state = initial(renderer);
    renderer.first = state.params;
    const backend = await renderer.init();
    renderer.first = undefined;
    const session = new RendererSession(renderer, backend, state, scenarioId);
    session.uncapped = !!picture?.uncapped;
    return session;
  }

  /** The scene's place among the galaxies of the catalogue (session/universe.ts), once it is open. */
  universe: import('./universe').Universe | null = null;
  private universeAsked = false;
  /** Where the next universe that is opened begins (session/universe.ts); told when it is open, or why not. */
  private beginning: { start: import('./universe').Start; done(why?: string): void } | null = null;
  /** The opening under way: for which settings, and how to stop it. A later one always stops the earlier. */
  private coming: { wish: string; stop(why: string): void } | null = null;
  /** Settings for which no universe could be opened: they are not tried again at every frame. */
  refused = '';
  /** What the settings name. */
  /** Opens the universe that the settings name anew, in a galaxy of this kind. Settles when one is there. */
  beginUniverse(start: import('./universe').Start): Promise<void> {
    if (typeof Worker === 'undefined') return Promise.reject(new Error('No workers here'));
    this.beginning?.done(CALLED_OFF); this.leaveUniverse(CALLED_OFF);
    return new Promise((yes, no) => { this.beginning = { start, done: why => { if (why) no(new Error(why)); else yes(); } }; this.markDirty(); });
  }
  /** The next frame looks anew at what the settings name. */
  private leaveUniverse(why: string) {
    this.coming?.stop(why); this.universe?.close(); this.universe = null;
    this.universeAsked = false; this.refused = '';
  }
  private openUniverse(): void {
    const begin = this.beginning, wish = universeWish(this.obs, this.clock.now); this.beginning = null;
    let made: import('./universe').Universe | undefined, over = false;
    const mine = this.coming = { wish, stop: (why: string) => { if (over) return; over = true; if (this.coming === mine) this.coming = null; made?.close(); begin?.done(why); } };
    import('./arrival').then(async ({ openUniverse }) => {
      if (over) return;
      const u = await openUniverse(this, this.obs.universeAt, begin?.start, x => { made = x; });
      if (over) return;
      over = true; this.coming = null; this.universe = u; begin?.done();
    }).catch((e: unknown) => {
      if (over) return;
      over = true; this.coming = null;
      // After a wish that failed, whatever the settings name by the next frame is opened; what they name by themselves is asked for once.
      if (begin) { this.universeAsked = false; begin.done(e instanceof Error ? e.message : String(e)); this.markDirty(); }
      else { this.refused = wish; console.error('The catalogue cannot be opened; there are no far galaxies.', e); }
    });
  }
  private followUniverse(dt: number, fly: FlyInputState): void {
    // Once open it stays, whether its galaxies are shown or not.
    if (typeof Worker === 'undefined') {
      this.beginning?.done(CALLED_OFF); this.beginning = null;
      if (this.universeAsked) { this.leaveUniverse(CALLED_OFF); delete this.obs.universeAt; }
      return;
    }
    // Undone, or another link, while one is on its way or after one was refused.
    if (this.coming ? this.coming.wish !== universeWish(this.obs, this.clock.now) : this.refused && this.refused !== universeWish(this.obs, this.clock.now)) this.leaveUniverse(CALLED_OFF);
    if (!this.universeAsked) { this.universeAsked = true; this.openUniverse(); }
    // A link or an undone step names another galaxy.
    if (this.universe?.elsewhere()) { this.leaveUniverse(CALLED_OFF); this.markDirty(); return; }
    this.universe?.tick(dt, fly);
  }

  /** A system made from a seed or a star of the galaxy (star-system.ts); none until one is opened. */
  readonly starSystem = new StarSystemHost(this);
  /** Its bodies in the frames of the camera; in the picture only when `shown`. */
  showSystem(scene: BodyScene, shown: boolean): void {
    this.renderer.bodies = shown ? scene : null;
    this.systemOf = scene; this.system = systemFrames(scene);
    ride(this.camera, this.flightFrames());
    this.markDirty();
  }
  /** Put a star system in the scene, or take it out. */
  setBodies(scene: BodyScene | null): void {
    this.renderer.bodies = scene;
    this.systemOf = scene; this.system = scene ? systemFrames(scene) : undefined;
    ride(this.camera, this.flightFrames());
    this.markDirty();
  }
  private system?: ReturnType<typeof systemFrames>;
  private systemOf: BodyScene | null = null;
  flightFrames() {
    // Ground whose heights were not known when the scene was set: they may be by now, and the clock may stand.
    if (this.systemOf && this.system?.solid.some(s => s.waits)) {
      this.system = systemFrames(this.systemOf);
      // What stands on land whose height has just become known is lifted onto it, and an eye beside it goes along.
      if (this.system.near && !this.system.solid.some(s => s.waits)) ride(this.camera, flightFrames(galaxyScale(this.params), this.system));
    }
    return flightFrames(galaxyScale(this.params), this.system);
  }

  private useScenario(scenario: GalaxyScenarioSpec): void {
    this.activeScenario = scenario;
    const {enableForegroundStars, cirrusStrength, distanceMpc, redshiftZ} = scenario.obsPatch ?? {};
    this.scenarioSky = Object.fromEntries(Object.entries({enableForegroundStars, cirrusStrength, distanceMpc, redshiftZ})
      .filter(([, value]) => value !== undefined));
  }

  // ------------------------------------------------------------------ dirty tracking

  markDirty(): void {
    this.dirty = true;
  }

  private requestCatalogue(): void {
    // Coalesce all changes in this input event, without waiting an
    // extra display interval to start generation. frame() owns commits.
    const epoch = this.paramsEpoch;
    if (this.renderer.bare || !this.lastTelemetry || !this.renderer.prepareEdit) return;
    queueMicrotask(() => {
      if (this.renderer.ready && this.dirty && epoch === this.paramsEpoch && !this.interactiveScrub && !this.timelinePlaying)
        this.renderer.prepareEdit(this.params, epoch, false, () => {
          // An isolated edit need not wait another display interval after
          // generation. Input, scripted captures and GPU backpressure still win.
          if (this.renderer.ready && this.dirty && epoch === this.paramsEpoch &&
              !this.scriptedRafActive && !this.interactiveScrub && !this.timelinePlaying)
            this.frame(performance.now());
        });
    });
  }

  markModelDirty(): void {
    if (this.scrubSettleTimer !== null) {
      clearTimeout(this.scrubSettleTimer);
      this.scrubSettleTimer = null;
    }
    this.interactiveScrub = false;
    this.paramsEpoch++;
    this.dirty = true;
    this.requestCatalogue();
  }

  markScrubDirty(): void {
    this.interactiveScrub = true;
    this.paramsEpoch++;
    this.dirty = true;
    this.requestCatalogue();
    if (this.scrubSettleTimer !== null) {
      clearTimeout(this.scrubSettleTimer);
    }
    this.scrubSettleTimer = setTimeout(() => {
      this.scrubSettleTimer = null;
      this.interactiveScrub = false;
      this.paramsEpoch++;
      this.dirty = true;
    }, 90);
  }

  // ------------------------------------------------------------------ scene

  applyQualityTier(tier: QualityTierId): void {
    this.qualityTier = tier;
    this.params.qualityTier = tier;
    const b = tierBudgets(tier);
    this.params.nStellar = b.nStellarMacro;
    this.params.nDustEmit = this.params.dust > 0.01 ? b.nDustMacro : 0;
    this.markModelDirty();
  }

  /** Replace the scene with a scenario: its params (at the current tier), framing and obs patch. */
  applyScenarioSpec(
    specParams: ProceduralGalaxyParams,
    specCam: GalaxyScenarioSpec['camera'],
    specObsPatch?: Partial<ObsState>,
    scenarioId?: string,
  ): void {
    const { params, camera, obs } = this;
    this.timelinePlaying = false;
    // A scenario that is itself the Milky Way turns off the Earth-foreground
    // sky layers, and a real galaxy sets its measured distance. The next
    // scenario gets the defaults back unless it sets them too.
    const sky = makeDefaultObs();
    for (const key of Object.keys(this.scenarioSky) as (keyof typeof this.scenarioSky)[]) {
      if (specObsPatch?.[key] === undefined) Object.assign(obs, {[key]: sky[key]});
    }
    this.scenarioSky = {};
    this.renderer.freshScene?.();
    if (scenarioId) {
      this.useScenario(findScenario(scenarioId));
    }
    const currentTier = this.qualityTier;
    const nextParams = ensureParamDefaults(structuredClone(specParams));
    for (const k of Object.keys(params) as (keyof ProceduralGalaxyParams)[]) {
      delete params[k];
    }
    Object.assign(params, nextParams);
    this.applyQualityTier(currentTier);

    camera.mode = 'orbit';
    camera.inclDeg = specCam.inclDeg;
    camera.azDeg = specCam.azDeg;
    camera.paDeg = specCam.paDeg;
    camera.zoom = specCam.zoom;
    camera.orbitDistance = undefined;
    camera.digitalZoom = 1;
    camera.panGal = [0, 0, 0];
    // An in-situ observer replaces the framing above. Reset camera returns to it.
    Object.assign(camera, structuredClone(specCam.pose));

    // Reset transient overlay/lens overrides cleanly while preserving user's active survey & sky toggle
    for (const key of LENS) Object.assign(obs, {[key]: sky[key]});
    obs.enableLensing = false;
    obs.lensedDrawing = undefined;
    obs.artefactMode = 'none';
    obs.ccdBleed = 0.0;
    if (specObsPatch) {
      this.setObs(specObsPatch);
    }
    if (obs.drawn) obs.drawn = openedAs(obs.drawn, scenarioId);
    if (!specCam.pose) pageFraming(camera,obs,params);
    bindCamera(camera,params,obs);
    this.universe?.replaced();
    this.galaxy.given();
    syncScene(this);
  }

  applyPreset(idOrName: string | CorePresetId): void {
    const sc = findScenario(idOrName);
    this.applyScenarioSpec(sc.params, sc.camera, sc.obsPatch, sc.id);
  }

  setParams(patch: Partial<ProceduralGalaxyParams>): void {
    const before = galaxyScale(this.params);
    if (CHANGES_DISC.some(k => k in patch) && patch.placeThick === undefined) keepPlaces(this.params);
    Object.assign(this.params, patch);
    if (USE_GALAXY_POTENTIAL && patch.pitchDeg !== undefined && patch.pitchOffsetDeg === undefined) {
      this.params.pitchOffsetDeg = absolutePitchOffset(this.params);
    }
    const ratio = galaxyScale(this.params)/before;
    if (this.camera.orbitDistance) {
      this.camera.orbitDistance /= ratio;
      this.camera.zoom *= ratio;
    } else if (ratio!==1 && this.camera.flyPos) {
      this.camera.flyPos=this.camera.flyPos.map(x=>x/ratio) as typeof this.camera.flyPos;
    }
    this.markModelDirty();
  }

  /** Apply a scene-conditioning record; returns whether it changed any param. */
  applySceneConditioning(input: unknown): boolean {
    const patch = parseSceneConditioning(input);
    const keys = Object.keys(patch) as Array<keyof typeof patch>;
    if (!keys.some(key => patch[key] !== this.params[key]) &&
        !(USE_GALAXY_POTENTIAL && patch.pitchDeg !== undefined &&
          absolutePitchOffset(this.params) !== this.params.pitchOffsetDeg)) return false;
    this.setParams(patch);
    return true;
  }

  /** Has a merger, a group, a ring on its way out or a time-delay lens, so that time can be played. */
  hasTimeline(): boolean {
    return (
      isDynamicalMergerEnabled(this.params) || isGroup(this.params) || (isDisplaced(this.params) && (this.params.collisionalRing ?? 0) > 0) ||
      (Boolean(this.obs.enableLensing) && this.obs.lensMode === 'quasar_cross')
    );
  }

  // ------------------------------------------------------------------ instrument

  // Commit the physical camera together with the graph, even when the GPU
  // queue is full and the next frame will be coalesced.
  syncInstrument(): void {
    if (this.camera.deviceId !== instrumentFor(this.obs).presetId) bindCamera(this.camera,this.params,this.obs);
  }

  setObs(patch: Partial<ObsState>): void {
    if (patch.focalLengthM !== undefined && !(Number.isFinite(patch.focalLengthM*1000) && patch.focalLengthM>0))
      throw new RangeError('Invalid focal length');
    if (patch.apertureDiameterM !== undefined && !(Number.isFinite(patch.apertureDiameterM) && patch.apertureDiameterM>0))
      throw new RangeError('Invalid pupil diameter');
    // A look and its bands belong together, whoever sets it.
    if (!patch.bandIds && patch.look && patch.look !== this.obs.look) installLook(this.obs, patch.look);
    else if (!patch.bandIds && 'look' in patch && !patch.look && this.obs.look) installIdeal(this.obs);
    Object.assign(this.obs, patch);
    // One look by its name is a choice; whole settings say themselves whether they were chosen.
    if (patch.look && !patch.bandIds) this.obs.lookChosen = true;
    if (patch.redshiftZ !== undefined || patch.distanceMpc !== undefined) {
      if (patch.redshiftZ === undefined) this.obs.redshiftZ = 0;
      if (this.obs.redshiftZ) this.obs.distanceMpc = luminosityDistanceMpc(this.obs.redshiftZ);
      placeTarget(this.camera,this.params,this.obs);
    }
    this.syncInstrument();
    if (patch.unlockOptics === false) {
      this.obs.apertureDiameterM = undefined;
      const id = this.obs.filmDevice;
      if (id && id !== 'telescope') this.obs.filmAperture = filmDevice(id).lens.fRange![0];
    }
    if (patch.focalLengthM !== undefined || patch.unlockOptics === false || patch.zoomLens !== undefined) {
      const lens = optics(this.camera,this.obs);
      setFocalLength(this.camera,this.obs,patch.focalLengthM !== undefined ? patch.focalLengthM*1000 : lens.focal);
    }
    this.markDirty();
    const film = this.obs.filmDevice && this.obs.filmDevice !== 'telescope';
    const lens = patch.focalLengthM !== undefined || patch.apertureDiameterM !== undefined;
    if (!this.renderer.bare && this.lastTelemetry && (film || lens) && !this.instrumentEditPending && this.renderer.ready) {
      // Coalesce lens and film edits in this turn. Submit as soon as a
      // submission slot is available. The ordinary frame loop may get there first.
      this.instrumentEditPending = true;
      const draw = async () => {
        try {
          if (this.renderer.isGpuQueueSaturated(true)) await this.renderer.waitForGpuIdle();
          if (this.renderer.ready && this.dirty && !this.scriptedRafActive &&
              !this.interactiveScrub && !this.timelinePlaying) this.frame(performance.now());
        } catch (error) {
          this.renderer.gpu.frameFailed(error);
        } finally {
          this.instrumentEditPending = false;
        }
      };
      queueMicrotask(() => heard(draw(), 'A lens or film edit could not be drawn'));
    }
  }

  private instrumentEditPending = false;

  applySurveyPreset(pid: SurveyPresetId): void {
    const obs = this.obs;
    delete obs.pressProcessing;
    delete obs.look;
    delete obs.showAtRest;
    obs.surveyPreset = pid;
    delete obs.bandPalette;
    delete obs.bandWhiteK; delete obs.bandTint;
    delete obs.gainEPerAdu;
    delete obs.surveyReplay;
    if (pid !== 'custom_lambda' && pid !== 'custom_bands') {
      const s = SURVEY_PRESETS[pid];
      obs.bandIds = [...s.bandIds] as [string, string, string];
      obs.bandWavelengthsUm = [...s.wavelengthsUm] as [number, number, number];
      obs.bandLabels = [...s.bandLabels] as [string, string, string];
      obs.halphaNarrowbandWeight = s.halphaNarrowbandWeight ?? 0;
      obs.luptonQ = s.luptonQ ?? 6.2;
      // Switching survey automatically adopts that survey's exact physical camera, pupil diffraction spikes & detector defaults!
      obs.meteringMode = 'matrix';
      obs.cameraPreset = undefined;
      obs.exposureProgram = 'Auto';
      obs.autoExposure = false;
      obs.surveyStretch = true;
      obs.iso = undefined;
      if (pid==='alexa65_rgb') {
        obs.exposureProgram='Auto';
        obs.iso=800;
        obs.surveyStretch=undefined;
        obs.autoExposure=false;
      }
      obs.apertureDiameterM = undefined;
      obs.focalLengthM = undefined;
      obs.exposureTimeSec = undefined;
      obs.stackCount = s.stackCount;
      obs.fullWellElectrons = undefined;
      obs.readNoiseElectrons = undefined;
      obs.skyMagArcsec2 = undefined;
      if (s.defaultSpikeMode) {
        obs.spikeMode = s.defaultSpikeMode;
      }
      this.customBands = [s.bandIds[0], s.bandIds[1], s.bandIds[2]];
    } else if (pid === 'custom_bands') {
      obs.halphaNarrowbandWeight = 0;
      const findB = (id: string) =>
        REGISTERED_BANDS.find((b) => b.id === id) ?? REGISTERED_BANDS[4]!;
      const br = findB(this.customBands[0]);
      const bg = findB(this.customBands[1]);
      const bb = findB(this.customBands[2]);
      obs.bandIds = [br.id, bg.id, bb.id];
      obs.bandWavelengthsUm = [
        br.effectiveWavelengthUm,
        bg.effectiveWavelengthUm,
        bb.effectiveWavelengthUm,
      ];
      obs.bandLabels = [
        `${br.id} (${br.effectiveWavelengthUm.toFixed(2)} µm)`,
        `${bg.id} (${bg.effectiveWavelengthUm.toFixed(2)} µm)`,
        `${bb.id} (${bb.effectiveWavelengthUm.toFixed(2)} µm)`,
      ];
    }
    this.markDirty();
  }

  /**
   * Any number of registered bands at once, each in its own colour (engine/camera/observe/band-colours.ts: PALETTES, paletteOfSurvey, gradientPalette).
   * Returns what is wrong with them; then nothing has changed.
   */
  applyBandPalette(bands: readonly BandColour[]): string[] {
    const wrong = paletteProblems(bands);
    if (wrong.length) return wrong;
    this.customBands = leadBands(bands);
    this.applySurveyPreset('custom_bands');
    this.obs.bandPalette = bands.map((b) => ({ ...b }));
    this.markDirty();
    return [];
  }

  /** Observe three neighbouring bands about `centerUm`, held inside the spectrum's physical ends (`CENTRE_UM`); returns the centre used. */
  applyContinuousWavelength(centerUm: number): number {
    const centre = Math.min(Math.max(centerUm, CENTRE_UM[0]), CENTRE_UM[1]);
    this.observeBands(continuousWavelengthTriplet(centre).map((um) => ({ um })) as [ChannelChoice, ChannelChoice, ChannelChoice]);
    return centre;
  }

  /**
   * Observe any three channels: a centre (um) and a width in ln(wavelength)
   * each, from 100 Hz radio to 1e20 eV gamma rays, in any mix. Without a
   * width the filter is the default 14 % Gaussian. Throws outside that range.
   * `whiteK`: the heat of a black body that shows as white in them; `tint`: the colour that white is printed in, as observatories print one band.
   */
  observeBands(channels: readonly [ChannelChoice, ChannelChoice, ChannelChoice], whiteK?: number, tint?: [number, number, number]): void {
    for (const { um, width } of channels) channelBand(um, width);
    const obs = this.obs;
    obs.surveyPreset = 'custom_lambda';
    delete obs.bandPalette;
    obs.bandWhiteK = whiteK; obs.bandTint = tint;
    obs.halphaNarrowbandWeight = 0;
    obs.bandIds = ['custom_r', 'custom_g', 'custom_b'];
    obs.bandWavelengthsUm = channels.map((c) => c.um) as [number, number, number];
    obs.bandWidths = channels.some((c) => c.width != null) ? channels.map((c) => c.width ?? null) as ObsState['bandWidths'] : undefined;
    obs.bandLabels = channels.map((c) => wavelengthLabel(c.um)) as [string, string, string];
    this.markDirty();
  }

  // ------------------------------------------------------------------ camera

  setCamera(patch: Partial<CameraState>): void {
    if (patch.mode) this.setCameraMode(patch.mode);
    if (patch.zoom !== undefined || 'persp' in patch) this.camera.orbitDistance = undefined;
    const {focalLength_mm,...rest} = patch;
    Object.assign(this.camera, rest);
    if (patch.zoom !== undefined || patch.fovYDeg !== undefined || 'persp' in patch ||
        patch.baseScale256 !== undefined || patch.orbitDistance !== undefined) bindCamera(this.camera,this.params,this.obs);
    if (focalLength_mm !== undefined) {
      // CameraState stores the detector-side length, including relay optics.
      const {relay}=optics(this.camera,this.obs);
      setFocalLength(this.camera,this.obs,focalLength_mm/relay);
    }
    this.markDirty();
  }

  /** Switch orbit/fly keeping the view; returns false when already in that mode. */
  setCameraMode(targetMode: CameraControlMode): boolean {
    const cur = this.camera.mode ?? 'orbit';
    if (cur === targetMode) return false;
    if (targetMode === 'fly') {
      enterFlyFromOrbit(this.camera);
    } else {
      enterOrbitFromFly(this.camera);
    }
    this.markDirty();
    return true;
  }

  // ------------------------------------------------------------------ frame loop

  /**
   * Advance time-dependent state by one display frame: the merger timeline when it plays, and
   * the fly camera under `fly` input, unless it has been `flown` already, step by step. Returns whether the timeline moved.
   */
  advance(dtSec: number, fly: FlyInputState, flown = false): boolean {
    const flat = this.renderer.flat, start = flat ? performance.now() : 0;
    const timelineMoved = this.timelinePlaying;
    if (timelineMoved) this.clock.pass(dtSec, TIMELINE_RATE);
    if (this.applied !== this.clock.now) {
      this.applied = this.clock.now;
      syncScene(this);
      if (this.starSystem?.system) this.starSystem.update();
      else if (this.systemOf && this.systemOf.time !== this.clock.now) this.setBodies({ ...this.systemOf, time: this.clock.now });
    }
    if (!flown) this.fly(dtSec, fly);
    this.followUniverse(dtSec, fly);
    if (flat) flat.numbers.advanceMs = performance.now() - start;
    return timelineMoved;
  }
  /** What the last picture shown was made with: overlays are drawn to it and not to the camera, which may be ahead of it. */
  shownCamera?: CameraState;
  shownTime?: typeof this.clock.now;
  shownFrames?: ReturnType<typeof flightFrames>;
  shownBodies?: BodyScene | null;
  /** The scene stays as it is while the eye moves: the map's own camera flies out over it. */
  holdScene = false;
  /** One step of flying. `fast`: how many times the speed that is set. */
  fly(dtSec: number, fly: FlyInputState, fast = 1): void {
    const c = this.camera; if (c.mode !== 'fly') return;
    // Between galaxies the way to the nearest sets the pace.
    const pace = this.holdScene ? Math.max(1, Math.hypot(...cameraEye(c)) / 45) : this.universe?.pace() ?? 1, speed = c.flySpeed;
    if (pace > 1) c.flySpeed = (speed ?? 1.8) * pace;
    const moved = stepFlyCamera(c, fly, dtSec, this.renderer.getStructureAnchors(), this.flightFrames(), fast);
    if (pace > 1) c.flySpeed = speed;
    if (moved) this.dirty = true;
  }

  /**
   * Render one display frame if anything changed. Returns its telemetry, or null when nothing was
   * drawn (clean, or the GPU queue is saturated and the frame is coalesced onto the next one).
   */
  /** Seconds a changed frame stands for, instead of the clock's: a film whose frames take longer to draw. */
  frameSeconds?: number;
  private lastDrawn = 0;
  private following = false;
  private lightKey?: InputSnapshot;
  private lightCut = false;
  private lightCamera?: InputSnapshot<CameraState>;
  /** The light is held as it is read now: far out on the map our galaxy grows small, and the picture must not be opened up to the empty sky for it. */
  keepLight = false;
  private lightKept = 0;

  /**
   * How far this frame's exposure and display levels go towards its light. All the way at rest and after a cut: a new place, instrument or
   * scene, and as long as its content still refines unless the camera flies on.
   */
  private lightShare(now: number, snapshot: boolean): number {
    const seconds = this.frameSeconds === undefined ? Math.min(.1, Math.max(0, now - this.lastDrawn) / 1000) : this.dirty ? this.frameSeconds : 0;
    this.lastDrawn = now;
    const from = (this.lightCamera ??= new InputSnapshot<CameraState>()).value;
    const again = (this.lightKey ??= new InputSnapshot()).changed([this.obs, this.activeScenario?.id, !!this.renderer.bodies && !this.starSystem?.system]) || snapshot;
    const cut = again || !from || jumped(from, this.camera, this.flightFrames()) ||
      (this.lightCut && this.refining && cameraViewKey(from) === cameraViewKey(this.camera));
    this.lightCut = cut;
    this.lightCamera.changed(this.camera);
    // Read for a moment after it was asked for or a setting changed, and then kept, however the eye moves.
    this.lightKept = !this.keepLight || (cut && again) ? 0 : this.lightKept + (seconds || 1 / 60);
    if (this.lightKept > LIGHT_READ) { this.renderer.frameSeconds = seconds; this.following = false; return 0; }
    this.renderer.frameSeconds = cut ? Infinity : seconds;
    this.following = !cut && this.frameSeconds === undefined && this.obs.exposureGlide !== false &&
      (this.dirty || this.moreToCome || this.needsLight);
    if (this.keepLight && !cut && !this.following) this.lightKept = LIGHT_READ + 1;
    return cut || (this.frameSeconds === undefined && !this.following) ? 1 : 1 - Math.exp(-seconds / LIGHT_SECONDS);
  }

  private get needsLight() {
    return this.following && !this.refining && this.lastTelemetry?.exposure?.settled === false;
  }

  /** The next frame brings something this one had not. */
  private get moreToCome(): boolean { return this.refining && !this.lastTelemetry?.waiting; }

  uncapped = false;
  setBare(on: boolean) {
    this.renderer.setBare(on);
    this.shownCamera = this.shownTime = this.shownFrames = this.shownBodies = undefined;
    this.lastTelemetry = null;
    this.refining = this.following = false;
    this.lightKey?.clear();
    this.lastOpticalView.clear();
    this.markDirty();
  }

  /** frame(now) would draw: something changed, content is still refining, or exposure is adapting. */
  wantsFrame(now: number): boolean {
    if (this.renderer.bare) return this.dirty || this.again || !!this.renderer.flat?.onFree;
    // It waits for shaders: they call when they are made.
    if (this.lastTelemetry?.held && !this.dirty) return false;
    const film = this.obs.filmDevice && this.obs.filmDevice !== 'telescope';
    const adapting = film && this.obs.filmAutomatic && this.obs.presentMode===1 && now<this.adaptUntil;
    return Boolean(this.dirty || this.moreToCome || this.continuousRender || adapting || this.needsLight);
  }

  private again = false;
  /** The settled picture is wanted on the canvas once more. Nothing has changed: no light is gathered anew, and the exposure stays. */
  showAgain(): void { this.again = true; this.onWake?.(); }
  /** Nothing changes and nothing is still on its way: what the canvas shows is the finished picture. */
  atRest(now: number): boolean { return !!this.lastTelemetry && !this.lastTelemetry.held && !this.lastTelemetry.unfinished && !this.dirty && !this.refining && !this.wantsFrame(now); }
  /**
   * A frame for the shutter. `keep`: the canvas holds the picture to be kept, in this very turn. At rest that is the settled picture, developed
   * once more from the light that is there. A view that stands but still refines is waited for. One that moves, or takes longer than
   * PICTURE_WAITS, gets a frame that gathers all its light at once. That frame
   * is softer than a settled one and would be taken for finished, so the view settles anew after it.
   */
  pictureFrame(now: number, askedAt: number): { tel: FrameTelemetry | null; keep: boolean } {
    if (this.lastTelemetry && !this.lastTelemetry.held && !this.dirty && !this.continuousRender && !this.timelinePlaying && now - askedAt < PICTURE_WAITS) {
      if (this.atRest(now)) this.again = true;
      const tel = this.frame(now);
      return { tel, keep: !!tel && this.atRest(now) };
    }
    const tel = this.frame(now, true);
    if (tel) { this.renderer.settleAnew?.(); this.markDirty(); }
    return { tel, keep: !!tel && !tel.held };
  }

  /** The galaxy that is the scene: its place in the universe, or what the scene was made from. */
  get address() {
    return this.obs.universeAt || `${this.activeScenario.id}/${this.params.seed}`;
  }

  frame(now: number, snapshot = false): FrameTelemetry | null {
    const start = performance.now();
    if (!(this.wantsFrame(now) || this.again || snapshot)) {
      this.perfMonitor.notifyIdleTick();
      return null;
    }
    // Backpressure guard: if >= 2 GPU command buffers are already in flight in Dawn/Metal,
    // coalesce input onto the next rAF instead of blocking on CAMetalLayer 3-drawable swapchain exhaustion!
    if (this.renderer.isGpuQueueSaturated(this.dirty)) return null;
    if (this.renderer.mayDraw && !this.renderer.mayDraw(this.params, this.camera, this.obs)) return null;
    if (this.starSystem?.system && (this.dirty || snapshot)) this.starSystem.update();
    this.syncInstrument();
    const { again } = this, { flat } = this.renderer;
    // From here on this frame uses the state: whoever asks later asks for the next one.
    this.asked = this.again = false;
    const drawn = { camera: structuredClone(this.camera), time: this.clock.now, bodies: this.systemOf, frames: this.flightFrames() };
    const tel = flat ? flat.render(this, snapshot || again, start) : this.photograph(now, snapshot, again);
    if (!tel) return null;
    this.dirty = this.asked;
    this.lastTelemetry = tel;
    if (!tel.held) {
      this.shownCamera = flat ? drawn.camera : viewCamera({ ...drawn.camera, ...this.renderer.drawnSize }, this.obs);
      this.shownTime = drawn.time;
      this.shownBodies = drawn.bodies;
      this.shownFrames = drawn.frames;
      this.boot.firstFrameMs ??= performance.now();
      if (this.universe?.ready) mark('universe picture');
    }
    if (this.boot.settledMs === null && (flat ? !tel.held && !tel.unfinished && !this.dirty
      : tel.stands && !tel.opticsPending && !tel.waiting && this.atRest(now))) { this.boot.settledMs = performance.now(); mark('rest'); }
    return tel;
  }

  private photograph(now: number, snapshot: boolean, again: boolean): FrameTelemetry | null {
    const film = this.obs.filmDevice && this.obs.filmDevice !== 'telescope';
    const metering = film ? this.obs.filmAutomatic : this.obs.exposureProgram && this.obs.exposureProgram!=='M';
    const wantOverlay = anyVectorOverlayActive(this.debug);
    const refineOnly = !snapshot && !this.dirty && this.moreToCome && !this.continuousRender && !again;
    const scene = !snapshot && this.dirty && this.renderer.prepareEdit
      ? this.renderer.prepareEdit(this.params, this.paramsEpoch, this.interactiveScrub || this.timelinePlaying)
      : this.params;
    if (!scene) return null;
    // Reweighting a meter or developing a negative again uses the same
    // optical samples. Compare the other inputs as edits may coalesce.
    // The renderer separately checks ownership of the submitted buffers.
    const canReuse = !snapshot && !this.refining && !this.continuousRender && scene === this.params;
    let detectorOnly = canReuse && !this.dirty;
    if (!detectorOnly) {
      const {meteringMode, filmDevelopmentMin, filmTemperatureC, ...optics} = this.obs;
      const view = !snapshot && (film || metering) && scene === this.params
        ? [this.paramsEpoch, this.camera, optics, this.debug]
        : undefined;
      const patternChanged = meteringMode !== this.lastPattern;
      const developmentChanged = film && (filmDevelopmentMin !== this.lastDevelopment || filmTemperatureC !== this.lastTemperature);
      const sameOptics = !this.lastOpticalView.changed(view);
      detectorOnly = canReuse && !!view && sameOptics && !!(patternChanged || developmentChanged);
      // Processing the same negative does not restart metering. Preserve
      // any existing adaptation window if the camera moved recently.
      if (film && this.dirty && (!detectorOnly || patternChanged)) {
        this.adaptUntil = now + .85*5000;
      }
      this.lastPattern = meteringMode;
      this.lastDevelopment = filmDevelopmentMin;
      this.lastTemperature = filmTemperatureC;
    }
    const share = this.lightShare(now, snapshot);
    this.renderer.lightShare = this.obs.exposureGlide === false ? 1 : share;
    const tel = this.renderer.render(
      scene,
      this.camera,
      this.obs,
      wantOverlay,
      Boolean(this.debug.showCriticalCaustics),
      this.interactiveScrub,
      scene === this.params ? this.paramsEpoch : undefined,
      undefined,
      snapshot,
      detectorOnly ? this.lastTelemetry : null,
      // The session redraws while the dust march refines (telemetry
      // dustAccumulating), so it may show the first frame of the mean.
      !snapshot, refineOnly,
    );
    this.perfMonitor.recordRenderedRafFrame(
      now,
      Boolean(tel.hasTimestampQuery),
      tel.cpuStages,
      tel.gpuPasses,
      tel.hierarchy,
      tel.starfield,
      tel.activeSplatCount,
    );
    this.asked ||= scene !== this.params;
    this.refining =
      tel.hierarchy.spawnsThisFrame > 0 ||
      Boolean(tel.dustAccumulating);
    // The exposure's jump to a new instrument belongs to the first frame that shows it.
    if (tel.held) this.lightKey?.clear();
    return tel;
  }

  /** Milliseconds from navigation start to the first submitted frame and to the first converged one. */
  get boot(): {firstFrameMs: number | null; settledMs: number | null} {
    return this.bootTimes ??= {firstFrameMs: null, settledMs: null};
  }

  /** The last frame left work to refine over the next frames (LOD spawns, dust mean, star fade-in). */
  get isRefining(): boolean {
    return this.refining;
  }

  get telemetry() {
    // Readback or device loss can change quality after the last display submission.
    // Preserve submission identity. Polling the viewer twice must not
    // signal a new frame while an edit is still waiting for the GPU.
    return this.lastTelemetry && Object.assign(this.lastTelemetry, this.renderer.telemetry);
  }

  // ------------------------------------------------------------------ readback

  /** Render the current view offscreen into a planar (3, H, W) linear image at `stage`. */
  async readback(options?: LinearReadbackOptions): Promise<LinearReadback> {

    const prevScripted = this.scriptedRafActive;
    this.scriptedRafActive = true;
    try {
      const width = Math.max(32, Math.floor(options?.width ?? this.camera.width));
      const height = Math.max(32, Math.floor(options?.height ?? this.camera.height));
      const camSnap = { ...this.camera, width, height };
      const obsSnap: ObsState = {
        ...this.obs,
        ...(options?.bandIds ? { bandIds: options.bandIds, surveyPreset: 'custom_bands' } : {}),
        ...(options?.bandWavelengthsUm ? { bandWavelengthsUm: options.bandWavelengthsUm } : {}),
      };
      const grid = renderGrid(this.params, camSnap, obsSnap);
      const units = readbackUnits(options, grid.pixelScaleArcsec);
      if (options?.pixelScaleArcsec !== undefined) {
        const ratio = grid.pixelScaleArcsec / units.pixelScaleArcsec;
        camSnap.zoom *= ratio;
        if (camSnap.sensorShortMm) camSnap.sensorShortMm /= ratio;
        camSnap.fovYDeg = 360 / Math.PI * Math.atan(height * units.pixelScaleArcsec * Math.PI / 1296000);
      }
      const planar = await this.renderer.renderSceneLinearReadback(
        this.params, camSnap, obsSnap, options?.stage, options?.geometryPolicy,
      );
      if (options?.stage === 'tauV' || options?.stage === 'tauVColumn') units.fluxUnit = 'dimensionless';
      return { planar, width, height, stage: options?.stage ?? 'scene', ...units };
    } finally {
      this.scriptedRafActive = prevScripted;
      this.markDirty();
    }
  }
}

export function readbackUnits(options?: Pick<LinearReadbackOptions, 'pixelScaleArcsec'>, derived?: number): ReadbackUnits {
  const declared = options?.pixelScaleArcsec ?? derived;
  if (!(typeof declared === 'number' && Number.isFinite(declared) && declared > 0)) {
    throw new RangeError(`pixelScaleArcsec must be a positive number, got ${String(declared)}`);
  }
  return { fluxUnit: 'nMgy/px', pixelScaleArcsec: declared, pixelScaleBasis: options?.pixelScaleArcsec == null ? 'camera' : 'caller-declared' };
}

/** A readback as page.evaluate can return it: shape, base64 planar float32, stage and units. */
export interface EncodedReadback extends ReadbackUnits {
  shape: [number, number, number];
  b64: string;
  stage: LinearSceneStage;
}

export function encodeReadback(r: LinearReadback): EncodedReadback {
  return {
    shape: [r.stage === 'tauV' ? 1 : 3, r.height, r.width],
    b64: planarToBase64(r.planar),
    stage: r.stage,
    fluxUnit: r.fluxUnit,
    pixelScaleArcsec: r.pixelScaleArcsec,
    pixelScaleBasis: r.pixelScaleBasis,
  };
}

function planarToBase64(planar: Float32Array): string {
  const bytes = new Uint8Array(planar.buffer, planar.byteOffset, planar.byteLength);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
