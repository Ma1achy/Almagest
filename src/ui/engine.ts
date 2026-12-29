/**
 * What the interface asks of the engine and what it reads back: the scene, the eye, time, pictures. Nothing here is made up; what the
 * engine cannot do has no function.
 */
import type { LookId } from '../graph/looks';
import { lookOf, senseOf, type Lent } from './scene-look';
import type { SenseObs } from '../senses/sense';
import { convert, convertVector, settle, type Frame, type FramePosition } from '../core/frames';
import { cameraEye, cameraFocalPx, cameraPlace, cameraRotationMatrix, enterFlyFromOrbit, mat3ToQuat, orbitDragScreenDelta, panOrbitScreenDelta, projectPoint3DToScreen,
  screenPointToGalaxyTarget3D, startGoToPoint3D, stepFlyCamera, zoomOrbitAtScreenPoint, type CameraState, type FlightFrames, type FlyInputState } from '../core/camera';
import { setFocalLength, optics } from '../core/optical-zoom';
import { filmCamera } from '../photometric/film/camera';
import { galaxyScale } from '../photometric/scene/units';
import { drawnOf, twoSuns, type BodyScene, type Sphere } from '../photometric/body/scene';
import { heldCount } from '../photometric/body/land/held';
import { Feet } from '../engine/solid/feet';
import type { Put } from '../engine/solid/space';
import { inWorker } from '../photometric/body/land/made';
import { mapNote } from '../photometric/body/living/relief';
import { beside, lookOf as gazeOf, reliefAbout, type Stand } from '../photometric/body/arrive';
import { answer, type StandJob } from '../photometric/body/arrive-worker';
import { MILKY_WAY_KPC_PER_UNIT, MILKY_WAY_SCENARIO_ID, SUN_POSITION, galacticDirection } from '../photometric/milky-way';
import { findScenario, ALL_SCENARIOS } from '../photometric/presets';
import { generateSurpriseGalaxy } from '../photometric/surprise';
import { ensureParamDefaults } from '../session/defaults';
import { mulberry32 } from '../photometric/from-votes-photometric';
import { NO_FLY_INPUT, type ChannelChoice, type RendererSession } from '../session/renderer-session';
import { readSystem, type HeldStar, type SavedSystem } from '../session/star-system';
import { bodyOf, luminosity, periodOf, STEFAN, stars, SUN_KG, type Body, type StarSystem } from '../universe/systems/record';
import { values, type Value as BodyValue } from '../universe/systems/edit';
import { fromUnixMs, moment, read as readMoment, seconds, steps, toUnixMs, written, ZERO_UNIX_MS } from '../universe/clock';
import { missingLight } from '../session/missing-light';
import { showStatus } from '../status-banner';
import { commonIn, setCommon, specIn, type Common } from '../universe/common';
import { USUAL_UNIVERSE, isUniverse, seedOf, universeOf } from '../names/universe';
import { FIRST, STARTING, Universes, type Made, fromFile, randomSeed, toFile } from './universes';
import { INITIAL_SCENARIO } from '../photometric/generated/config';
import { bindCamera } from '../core/camera-state';
import { UniversePage } from './universe-page';
import { MenuPage } from './menu-page';
import { DatePage } from './date-page';
import { poleOf } from '../universe/systems/orbit';
import { spiralArmAngleAtR } from '../photometric/subsystems/disc-pattern';
import { OwnNames } from '../names/own';
import { SearchPage } from './search-page';
import type { VotedGalaxy } from '../votes/service';
import { PicturesPage } from './pictures-page';
import { toSaved, type PlaceRecord } from '../names/place';
import { Namer } from '../names/name';
import { sights, type Sight } from '../names/sights';
import { isAddress, worldKind, type GalaxyAt, type Where } from '../names/where';
import { galaxyOf } from '../session/galaxy-scene';
import { specOf, starKind, type Look } from '../search/find';
import { numberOf } from '../names/number';
import type { Address } from '../universe/interface';
import type { Sign } from './rows';
import { ChangesPage } from './changes-page';
import { MeasurePage } from './measure-page';
import { LookPage } from './look-page';
import { JourneyPage } from './journey-page';
import { ObservePage } from './observe-page';
import { DayPage } from './day-page';
import { GuidePage } from './guide-page';
import { settingRows } from './settings-page';
import { Sky } from '../observe/ours';
import { down, during, line, told, ways, type Way } from '../journey/ride';
import { momentAt, watchAt } from '../journey/record';
import { outward } from '../photometric/body/system';
import { CameraPage } from './camera-page';
import { makeSystem } from '../universe/systems/make';
import { wet } from '../photometric/body/living/record';
import { levelOver } from '../photometric/body/living/globe';
import { livingPlanet } from '../photometric/body/system';
import { gasAndBirths, galaxyInput, lightFor, stellarBudget } from '../photometric/physics/galaxy-model';
import { GalaxyPotential } from '../photometric/physics/potential';
import { SCENE_RD } from '../photometric/physics/units';
import type { ObsState, ProceduralGalaxyParams } from '../photometric/types';
import { chart } from './chart';
import { PlacesNear, type NamedPlace } from './places-near';
import * as lays from './over';
import type { Digicam } from './digicam';
import type { Start } from '../session/universe';
import * as film from './film-parts';
import { Previews } from './previews';
import type { FilmId } from '../photometric/film/device';
import { MODES } from '../photometric/drawn/paper';
import { DrawingPage } from './drawing-page';
import { LINE, MARKS, MapsPage } from './maps-page';
import { flatOf } from '../photometric/body/giants/look';
import { flatSlices, lay, marks } from '../photometric/body/maps/flat';
import { worldPictures } from '../photometric/gpu/world-map';
import { inSlices } from '../photometric/slices';
import type { Torch, WhiteTorch } from '../engine/light/carried-lamps';
import type { WorldMapObs } from '../photometric/types';
import { MapsNear, type Ball } from './maps-near';
import type { WorldMap } from '../photometric/body/maps/record';
import { FlightLines } from './flight-lines';
import { cameraFields } from '../photometric/export';
import { STEPS } from '../controls/hands';
import { moves, STILL, type Move } from '../controls/pilot';
import { Recorder, Replay, quiet, type Mark, type Noted, type Track } from '../controls/track';
import type { Control, Value } from './schema';
import { readLink, type ViewerHistory } from './history';
import * as say from './say';
import { LIST } from './listed';
import { JETS, PLACES, regionView, type Place } from './places';
import { NEBULAE, REGIONS, sceneRegion, type NebulaScene, type RegionScene } from '../photometric/study/scenes';
import { isStudy, studyBuild } from '../photometric/study/index';
import { shellLook } from '../photometric/study/shells';
import { hasCrafted } from '../photometric/physics/nebular/crafted';
import { stromgrenPc } from '../photometric/physics/gas/ionisation';
import { studyPlace, STUDY_FOV_DEG } from '../photometric/study/place';
import { seededJets } from '../photometric/volume/flow';
import { SYSTEMS, systemOf as worldOf } from '../photometric/body/living/scenes';
import { GALAXY_TO_ATOM, SMALL_SCENES, cameraAt, frameOf, sceneOf, smallScene, viewOf } from '../small/scenes';
import { LADDERS } from '../small/ladder';
import { onSheet, sandNamed, type SmallThing } from '../small/thing';
import { sandUnder, withSand } from '../small/ground';
import { wayIn } from '../small/way';
import { moved, smallNow, told as smallTold, type SmallNow } from './small';
import { sceneName } from './scene-name';
import { type Named, namedPlace, stands as standing } from './by-name';
import { nextFlare } from '../photometric/body/star';
import { sunLike, sunNow as groupsNow, sunSpots } from '../photometric/body/sun';
import { DISCS, SHADOW_RG } from '../universe/systems/hole';
import { held as heldFar, middleAt, round125, standAt, stepAt, STEP_NAMES, type Step, type Stop } from './map-zoom';
import { add, cross, dot, facing, flight, len, round, steered, turned, unit, type Flight, type Pose, type Rows, type V3 } from './travel';

const M_PER_PC = 3.0856775814913673e16;
/** So long a way down stays high at most for the chooser's answer, ms. On a busy machine that takes some three seconds, most of which the way down takes anyway. */
const SEARCH_MS = 8000;
/** A way down that begins low waits this far along. */
const EARLY = .15;
/** Height of the eyes of someone standing, m. */
const EYES = 1.7;
/** Nothing stands about. */
const BARE: readonly Put[] = [];
/** World seconds a second, while time runs in a star system. */
export const RATES = [1, 60, 600, 3600, 21600, 86400] as const, PACES = ['Real time', '1 min/s', '10 min/s', '1 h/s', '6 h/s', '1 day/s'] as const;

export interface Target { id: string; name: string; kind: string; /** A star, or a hole in its place. */ sun: boolean; /** m */ distance: number; /** Dots of the camera's picture, or null out of sight. */ at: [number, number] | null }
export interface Taken { file: Blob; view: SavedView; eye: V3 }
type Quat = [number, number, number, number];
/** Steps in which the eyes go back to the way. */
const HOME = 42;
const mixed = (a: Quat, b: Quat, k: number): Quat => {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((v, i) => v + (s * b[i]! - v) * k) as Quat, l = Math.hypot(...q); return q.map(v => v / l) as Quat;
};
export interface SavedView { hash: string; /** Seed of its universe, where that is not the usual one. */ universe?: number; system?: string | SavedSystem; moment: string; place?: { frame: string; offset: V3 }; walking?: boolean; /** Id of the ball turned about. */ about?: string; name: string; when: number }
export interface Time { kind: 'none' | 'system' | 'merger'; text: string; playing: boolean; rate: string }

const NAMES: Record<string, string> = { 'sun a': 'Sun A', 'sun b': 'Sun B', world: 'World', moon: 'Moon' };
const KINDS: Record<string, string> = { rock: 'Rocky world', cloud: 'Cloudy world', sea: 'World with a sea', ice: 'Icy world', soot: 'Dark world' };
const discKind = (d: string) => /^(age-\d\d|needle|off|clumps|zodiacal)/.test(d) ? 'Star with debris' : 'Young star';
const kindOf = (s: Sphere, own?: StarSystem | null) => { const b = own && bodyOf(own, s.id); return b ? b.fed ? 'Black hole' : b.birth ? discKind(b.birth) : b.kind === 'star' ? starWords(b) : b.kind === 'comet' ? 'Comet' : b.twin ? 'Double planet' : b.kind === 'moon' ? b.make === 'sea' ? 'Moon with a sea' : 'Moon' : ofGas(b) ? gasWords(b) : KINDS[b.make]! : plainKind(s); };
const ofGas = (b: Pick<Body, 'make'>) => b.make === 'giant' || b.make === 'neptune', gasWords = (b: Body) => { const k = worldKind(b); return k[0]!.toUpperCase() + k.slice(1); };
/** A ball of gas is air all the way down: it has no ground for a pressure to be told at. */
const airOf = (b: Pick<Body, 'air' | 'make'>) => ofGas(b) ? 'Air of hydrogen and helium, no surface' : airText(b.air), airText = (pa: number) => pa > 0 ? 'Air ' + (pa >= 100 ? say.value(pa / 1e5) + ' bar' : say.value(pa) + ' Pa') : 'No air';
const suns = (kg: number) => { const m = kg / SUN_KG; return m >= 1e9 ? say.value(m / 1e9) + ' billion suns' : m >= 1e6 ? say.value(m / 1e6) + ' million suns' : say.value(m) + (m === 1 ? ' sun' : ' suns'); };
/** A star by its surface and size (search/find.ts), in one or two words. */
const starWords = (b: Pick<Body, 'temperature' | 'radius' | 'gone'>) => ({ 'white dwarf': 'White dwarf', 'neutron star': 'Neutron star', 'black hole': 'Black hole', 'red dwarf': 'Red dwarf', 'sunlike star': 'Yellow star', 'white star': 'White star', 'blue star': 'Blue star', 'giant star': 'Giant star' })[starKind(b)];
const plainKind = (s: Sphere) => s.albedo === undefined ? 'Star' : s.id === 'moon' ? 'Moon' : 'Rocky world';
export { sceneName } from './scene-name';

/** A journey on true orbits: the worlds' clock runs with it. `fast`: how much quicker than its own pace; `until`: hurries to this watched second. */
export interface Ride { way: Way; fast: number; until?: number }
interface Trip { ride?: Ride; /** Into the map or out of it: when it was last moved on, ms. */ seen?: number; way: Flight; u: number; frame: Frame; name: string; speed: number; end?: () => void; /** A landing: the height of the ground it was laid for, m. */ stands?: number; /** Height over the sphere it was last put at, m, and how far that is from where it should be by now. */ high?: number; raised?: number; /** Whether the ground below it is drawn as well as it can be. */ fine?: boolean; /** How far the ground known now shifts the way it was laid, m. */ shift?: number; /** The chooser is still asked where to land: no farther along than `u`, for `left` s more. */ asks?: { u: number; left: number }; /** Share of its usual pace, which such a wait takes from it and gives back. */ pace?: number }

/** Into the map, between its steps, and back. */
const MAP_SECONDS = .6;
/** Light years round one that the map of the stars near shows, and a light year, m. */
const NEAR_LY = 12, LY = 9.4607304725808e15;
/** A star on the map. */
export interface MapStar { star: StarAt; at: V3; /** Under or over it, on the plane of the planets. */ foot: V3; /** m */ far: number; /** '' for the lesser ones. */ name: string }
/** A closed way as a function of the angle round it. */
const along = (p: readonly V3[]) => (a: number): V3 => { const x = ((a / 2 / Math.PI) % 1 + 1) % 1 * (p.length - 1), i = Math.min(p.length - 2, Math.floor(x)); return add(p[i]!, add(p[i + 1]!, p[i]!, -1), x - i); };
/** Times white: on the map a sun has a small round glow, or it would hide the worlds near it. */
const MAP_GLARE = 300;
/** The list's one entry that is a flight, and how far off it begins, m: 100,000 light years. */
const AFAR_M = 9.5e20;
/** So near a leaf or a drop, m, the picture is an instrument's. */
const BENCH_M = 0.6;
/** Ground so near can be gone down into, m; the first view of its sand is a hand's breadth across. */
const REACH_M = 60, HAND_M = 0.11;
/** A system of the scene list by its name, those of the small world with it. */
const opened = (id: unknown): BodyScene | null => worldOf(id) ?? (s => s ? smallScene(s) : null)(sceneOf(id === GALAXY_TO_ATOM ? 'leaf-to-atom' : id));
export class Engine {
  trip: Trip | null = null;
  /** The map offers ways on true orbits, and Land takes one down. */
  travels = true;
  /** On the ground the camera says what it would get of a thing, and the clock shows its night. Off until its pictures have been judged; ?observe=1 turns it on (boot.ts). */
  observes = false;
  /** Photographs fill the guide, under Places. Off until the owner has seen it: it has no approved drawing; ?guide=1 turns it on (boot.ts). */
  guides = false;
  /** Share of the side one sees of a ball that its sun lights, 0 to 1. */
  litShare(id: string): number { const b = this.sphere(id); if (!b || !this.system) return 0; const sun = unit(add(this.sunOf(b.position).position, b.position, -1)), eye = unit(add(this.here().offset as V3, b.position, -1)); return (1 + dot(sun, eye)) / 2; }
  walking = false;
  /** Turning about a thing of the star system. */
  about: { id: string } | null = null;
  rate = 3;
  playing = false;
  /** Values of the scene as it was loaded, for the list of changes. */
  private base = new Map<string, Value>();
  private made: string | null = null;
  private wanted: { done: (b: Taken) => void; fail: (e: unknown) => void; since?: number } | null = null;
  /** The view a map was opened from. */
  private home: { camera: CameraState; walking: boolean; about: { id: string } | null; playing: boolean } | null = null;
  mapped = false;
  history!: ViewerHistory;
  controls: Control[] = [];
  onChange: () => void = () => {};

  readonly film = film;
  readonly scenes = ALL_SCENARIOS;
  readonly places: readonly { id: string; name: string; kind: string }[] = [...PLACES.filter(p => !p.unlisted), ...NEBULAE, ...REGIONS, JETS];
  /** Set out as soon as the galaxy's young clusters are known. */
  private toJet = false;
  private toRegion: RegionScene | null = null;
  /** Finished things to go to (listed.ts), and whether those not yet accepted are shown too, for who judges them (?all=1). */
  readonly list = LIST; all = false;
  /** Names the visitor gave. */ own = new OwnNames();
  /** Star systems that can be opened by name. */
  readonly systems: readonly { id: string; name: string; text?: string }[] = [...SYSTEMS, ...SMALL_SCENES.map(s => ({ id: s.id, name: s.name, text: s.thing === 'leaf' ? 'Leaf' : 'Water' })), { id: GALAXY_TO_ATOM, name: 'Galaxy to atom', text: 'Flight' }];
  readonly nameOf = sceneName;
  /** What the present bands leave out, in words. */
  missing() { return missingLight(this.session); }

  /** The scene is put down on paper: what is written over it must be dark. */
  get pale() { const d = this.session.obs.drawn; return !!d && !MODES[d.mode].light; }
  readonly previews: Previews;
  constructor(readonly session: RendererSession) { this.previews = new Previews(session, () => this.onChange()); }
  connect(controls: Control[], history: ViewerHistory) {
    this.controls = controls;
    // In a saved universe its record says how common life is; a step back or on brings the view, and the view follows the record.
    const follow = (go: () => boolean) => () => { const went = go(); if (went) { const u = this.madeHere(); if (u) { setCommon(session.obs, commonIn(u)); session.markDirty(); } } return went; }, session = this.session;
    this.history = Object.create(history, { undo: { value: follow(history.undo) }, redo: { value: follow(history.redo) } }) as ViewerHistory;
    this.keepBase();
  }
  private keepBase() {
    this.base = new Map(); this.gasGiven = this.session.params.gasFraction !== undefined;
    for (const c of this.controls) if (c.scope === 'params' && c.read) this.base.set(c.id, c.read());
    this.baseKey = this.galaxyKey(); this.bases.set(this.baseKey, { base: this.base, gas: this.gasGiven });
  }
  private galaxyKey() { return this.session.activeScenario.id + '/' + this.session.params.seed; }
  /** The bases of the galaxies one had: Undo leads back to one of them. */
  private bases = new Map<string, { base: Map<string, Value>; gas: boolean }>(); private baseKey = '';
  private rebase() { const key = this.galaxyKey(), b = key !== this.baseKey && this.bases.get(key); if (b) { this.baseKey = key; this.base = b.base; this.gasGiven = b.gas; } }
  changed() { this.session.markDirty(); this.onChange(); }
  control(id: string) { return this.controls.find(c => c.id === id); }

  // ---------------------------------------------------------------- the star system

  get system(): BodyScene | null { return this.host?.scene ?? this.session.renderer.bodies ?? null; }
  private get host() { return this.session.starSystem; }
  /** The record of a system made from a seed or a star; null at the built-in one and in the galaxy. */
  get record(): StarSystem | null { return this.host?.system ?? null; }
  /** Radius of all there is to see of a body, m: a hole's disc is wider than the hole. */
  private wide(b: Sphere) { const fed = this.record && bodyOf(this.record, b.id)?.fed; return fed ? b.radiusM * DISCS[fed.disc ?? 'thin'].outerRg / SHADOW_RG : b.radiusM; }
  called(id: string): string { const r = this.record; return !r ? NAMES[id] ?? id : r.spec.fed || r.spec.birth || r.spec.compact || `${id}.name` in this.edits ? bodyOf(r, id)?.name ?? id : this.names(r).get(id) ?? bodyOf(r, id)?.name ?? id; }
  private named: { of: StarSystem | null; seed: number; names: Map<string, string> } = { of: null, seed: -1, names: new Map() };
  /** The words for every body of the system (names/name.ts), made once. */
  private names(r: StarSystem) { if (this.named.of !== r || this.named.seed !== this.universe) this.named = { of: r, seed: this.universe, names: new Namer(null, this.universe).bodyNames(this.galaxy(), r.spec, r) }; return this.named.names; }
  /** The galaxy one is in: its address in the catalogue, or the scene. */
  private galaxy(): GalaxyAt { return galaxyOf(this.session); }
  /** A scene of bent light or flight goes by its own name, and says where it is made up. */
  private bentName() { const b = this.session.starSystem?.saved?.bent, key = (x: unknown) => JSON.stringify({ ...x as object, at: undefined }), p = b && PLACES.find(q => q.system.bent && key(q.system.bent) === key(b)); return p ? p.name + (p.kind.startsWith('Hypothetical') ? ' (hypothetical)' : '') : null; }
  sysName() { const r = this.record, bent = this.bentName(); if (bent) return bent; return r ? r.spec.fed ? 'Black hole' : r.spec.birth || r.spec.compact ? this.called(r.bodies[0]!.id) : this.called(r.bodies[0]!.id).replace(/ A$/, '') + "'s system" : 'Two suns'; }
  /** The sun that gives a place most light. */
  private sunOf(at: V3): Sphere { const all = this.system!.spheres.filter(s => s.albedo === undefined), light = (s: Sphere) => { const d = add(s.position, at, -1); return s.radiusM ** 2 * s.temperatureK ** 4 / (dot(d, d) || 1); }; return this.sphere('sun a') ?? all.reduce((a, b) => light(b) > light(a) ? b : a); }
  /** The world to go to when none is named: one with a sea, else ground to stand on, else the first. */
  private get world(): string { const r = this.record; if (!r) return 'world'; const p = r.bodies.filter(b => b.kind === 'planet'); return (p.find(b => b.make === 'sea') ?? p.find(b => b.make === 'rock') ?? p[0] ?? r.bodies.find(b => b.kind !== 'star') ?? r.bodies[0]!).id; }
  private lent: Lent | null = null; private lentSense: SenseObs | null = null;
  /** The look an old picture was made in comes with its scene and goes with it. */
  private lend(scene: BodyScene | null) {
    // The bands of a place go with it, unless they were changed there.
    const t = this.tinted; this.tinted = null; if (t && this.session.obs.bandWhiteK === t.white) this.session.setObs(t.before);
    const next = lookOf(scene?.seenIn, this.session.obs, this.lent); this.lent = next.lent; if (next.obs) this.session.setObs(next.obs);
    const by = senseOf(scene?.sensed, this.session.obs, this.lentSense); this.lentSense = by.lent; if (by.obs) this.session.setObs(by.obs);
  }
  private tinted: { white: number; before: ObsState } | null = null;
  private noSystem() { this.lend(null); if (this.host?.system) this.host.close(); else this.session.setBodies(null); }
  /** Puts a system from a link or a list in the scene, at the clock's time. */
  private openSystem(x: unknown) {
    const named = opened(x) ?? namedPlace(x)?.make(this.session.clock.now) ?? null, own = named ? null : readSystem(x);
    this.lend(named);
    if (own) { this.host.open(own); return; }
    if (this.host?.system) this.host.close();
    this.session.setBodies(named && { ...named, time: this.session.clock.now });
  }
  /** m in a unit of the scene. */
  get unitM() { return galaxyScale(this.session.params) * 1000 * M_PER_PC; }
  private get frames(): FlightFrames { return this.session.flightFrames(); }
  /** m in a unit of a frame. */
  private metres(f: Frame) { return f.unitPc * M_PER_PC; }
  /** The frame flights are worked out in: the star system's, or the scene's. */
  private get stage(): Frame { return this.system?.frame ?? this.frames.scene; }
  private here(frame = this.stage): FramePosition { return convert(cameraPlace(this.session.camera, this.frames), frame); }
  private rows(): Rows { const r = cameraRotationMatrix(this.session.camera); return [0, 3, 6].map(k => [r[k]!, r[k + 1]!, r[k + 2]!]) as Rows; }
  private pose(): Pose { return { at: [...this.here().offset] as V3, rows: this.rows() }; }
  private put(p: Pose, frame = this.stage) {
    const c = this.session.camera, frames = this.frames, at = settle({ frame, cell: [0, 0, 0], offset: [...p.at] }, frames.known), flyPos = [...convert(at, frames.scene).offset] as V3;
    if (c.mode !== 'fly') this.session.setCameraMode('fly');
    Object.assign(c, { flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat(p.rows.flat()), flyVel: [0, 0, 0], goToFlight: null, aim: undefined, flyBankRad: 0 });
    this.session.markDirty();
  }
  /** Also of what the picture leaves out as too faint. */
  sphere(id: string): Sphere | undefined { return this.system?.spheres.find(s => s.id === id) ?? this.host?.ball(id); }
  /** The ball the eye is nearest to, by its own size. */
  nearest(): Sphere | null {
    const s = this.system;
    if (!s) return null;
    const p = this.here(s.frame).offset as V3, mine = this.about && this.sphere(this.about.id);
    // Beside a small moon its planet can be the nearer in radii: what one circles goes first.
    if (mine && len(add(p, mine.position, -1)) < 60 * mine.radiusM) return mine;
    return s.spheres.reduce((a, b) => len(add(p, a.position, -1)) / a.radiusM < len(add(p, b.position, -1)) / b.radiusM ? a : b);
  }
  private solid(id: string) { return this.frames.solid?.find(s => s.frame.id.endsWith('/' + id)); }
  /** What one stands on at a place, m over the sphere, `u` on the ground's axes: the ground, or the sea that lies over it. */
  private stands(s: Sphere, u: V3): number { const h = this.solid(s.id)?.height?.(u) ?? 0; return s.planet && wet(s.planet) ? Math.max(h, 0) : h; }
  /** Height over a ball's ground or its sea, for an eye under the sea over its floor, and the place below, in degrees. */
  over(s: Sphere): { height: number; lat: number; lon: number } {
    const solid = this.solid(s.id);
    if (!solid) return { height: len(add(this.here(this.system!.frame).offset as V3, s.position, -1)) - s.radiusM, lat: 0, lon: 0 };
    const o = this.here(solid.ground).offset as V3, d = len(o), u = unit(o), h = d - solid.radius;
    return { height: solid.height && h < .05 * solid.radius ? h - (h < 0 ? solid.height(u) : this.stands(s, u)) : h, lat: Math.asin(u[2]) * 180 / Math.PI, lon: Math.atan2(u[1], u[0]) * 180 / Math.PI };
  }
  /** The leaf or the drop one is at. */
  smallHere(): SmallNow | null { return this.system?.small ? smallNow(this.system, this.session.camera, this.frames) : null; }
  /** The look there was before the small world's own one. */
  private lookBefore: LookId | null = null;
  /** At a leaf or a drop a look made for galaxies gives way to the bench's; it comes back when one goes away. A look or a camera somebody chose there stays. */
  private bench(): void {
    const { obs } = this.session, near = !!this.system?.small && !!smallNow(this.system, this.session.camera, this.frames, BENCH_M);
    if (near && obs.look && obs.look !== 'bench' && this.lookBefore === null) { this.lookBefore = obs.look; this.session.setObs({ look: 'bench' }); }
    else if (!near && this.lookBefore !== null) { const look = this.lookBefore; this.lookBefore = null; if (obs.look === 'bench') this.session.setObs({ look }); }
  }
  /** What the picture of a small thing says of itself. */
  says() { const n = this.smallHere(); return n && { ...smallTold(n), field: n.field }; }
  private putSmall(p: Parameters<typeof cameraAt>[0], n: Pick<SmallNow, 'frame'>) {
    Object.assign(this.session.camera, cameraAt(p, n.frame, this.frames), { flyVel: [0, 0, 0], goToFlight: null, aim: undefined, flyBankRad: 0 });
    this.session.markDirty();
  }
  /** Puts the sand of a place into the scene. One at a time: the last one goes, and an eye that was told in its frame is told in the system's again. */
  private laySand(thing: SmallThing): void {
    const scene = this.system!; if (scene.small?.some(t => t.name === thing.name)) return;
    if (cameraPlace(this.session.camera, this.frames).frame.id.includes('/sand@')) this.put(this.pose());
    scene.small = withSand(scene.small, thing); this.session.showSystem(scene, this.session.renderer.bodies === scene); this.changed();
  }
  /** From the ground under a point of the picture down to a hand's breadth of its sand; from there one goes on to the atoms. False where there is no sand, or it is not known yet. */
  goSand(at: V3): boolean {
    const near = this.near(), s = near?.s, solid = s && this.solid(s.id); if (!s?.land || !solid || solid.waits) return false;
    const up = unit(convertVector(add(at, s.position, -1), this.stage, solid.ground) as V3), thing = sandUnder(s, up, solid.height?.(up) ?? 0); if (!thing) return false;
    this.laySand(thing); this.goInward(thing, HAND_M); return true;
  }
  /** From here to the nucleus of one atom of the leaf, or into the cell in the drop, in one flight. */
  goInward(thing = this.system?.small?.[0], to?: number) {
    const scene = this.system; if (!thing) return;
    const frames = this.frames, frame = frameOf(scene!, frames, thing), from = smallNow(scene!, this.session.camera, frames, Infinity)!, up = convertVector([...thing.up] as V3, frame.parent!, frame), front: V3 = [0, 0, -1], l = len(up), over = onSheet([front[0] + up[0] / l, front[1] + up[1] / l, front[2] + up[2] / l]);
    const way = wayIn(from.pose, thing.id, to ?? (thing.id === 'pond' ? 130e-9 : LADDERS[thing.id].least), from.half, over);
    this.about = null; this.walking = false; this.playing = false; this.landing = null;
    // The flight's own places are told in the thing's frame, where they lose nothing.
    this.trip = { way: { seconds: way.seconds, at: u => { const c = cameraAt(way.at(u), frame, frames), m = cameraRotationMatrix({ ...this.session.camera, ...c }); return { at: [...c.place!.at.offset] as V3, rows: [0, 3, 6].map(k => [m[k]!, m[k + 1]!, m[k + 2]!]) as Rows }; } }, u: 0, frame, name: LADDERS[thing.id].name, speed: 0, end: () => { this.about = { id: thing.id }; } };
    this.changed();
  }
  private near(): { s: Sphere; height: number; up: V3 } | null {
    const s = this.nearest();
    if (!s || s.albedo === undefined || !this.solid(s.id)) return null;
    const { height } = this.over(s);
    return height > .2 * s.radiusM ? null : { s, height, up: unit(add(this.here().offset as V3, s.position, -1)) };
  }
  /** Is there ground to walk on below the eye? */
  get ground() { return !!this.near(); }

  // ---------------------------------------------------------------- facts

  get mode(): 'orbit' | 'fly' | 'walk' { return this.walking ? 'walk' : this.about || this.mapped && this.system || (this.session.camera.mode ?? 'orbit') === 'orbit' ? 'orbit' : 'fly'; }
  private outside() { return len(cameraEye(this.session.camera) as V3) > 6; }
  name(): string {
    const t = this.smallHere(); if (t) return t.ladder.name;
    const n = this.nearest();
    if (n) { const d = len(add(this.here(this.system!.frame).offset as V3, n.position, -1)); if (d < 60 * n.radiusM) return this.called(n.id); if (!this.outside() && (d < 6e13 || this.record)) return this.sysName(); }
    return this.made ?? sceneName(this.session.activeScenario);
  }
  kind(): string {
    const t = this.smallHere(); if (t) return smallTold(t).eye;
    const p = this.session.params, o = this.session.obs, n = this.nearest();
    if (n && this.name() === this.called(n.id)) return kindOf(n, this.record);
    if (n && this.name() === this.sysName()) return 'Star system';
    if (p.subjectMode === 'star') return 'Star';
    if (p.subjectMode === 'artefact') return 'Exposure';
    if (p.mergerActive) return 'Merging galaxies';
    if (o.enableLensing) return 'Gravitational lens';
    if (p.arms < .5) return p.bulge > .75 ? 'Elliptical galaxy' : 'Lenticular galaxy';
    return p.bar > .2 ? 'Barred spiral' : 'Spiral';
  }
  /** m from the eye to what is looked at. */
  distance(): number {
    const t = this.smallHere(); if (t) return t.field / 2 / t.half;
    const n = this.nearest(), c = this.session.camera;
    if (n && this.kind() !== 'Star system') { const h = this.over(n).height; if (this.name() === this.called(n.id)) return h; }
    // Between the worlds: from the star that they go round.
    if (this.system && this.kind() === 'Star system') return len(add(this.here().offset as V3, this.mapMiddle(), -1));
    return (c.mode === 'fly' ? len(cameraEye(c) as V3) : c.orbitDistance ?? 0) * galaxyScale(this.session.params) * 1000 * M_PER_PC;
  }
  facts(): string[] {
    const t = this.smallHere(); if (t) { const w = smallTold(t); return [w.eye, w.what, say.length(t.field) + ' across']; }
    const n = this.nearest(), p = this.session.params, out = [this.kind()];
    if (n && this.name() === this.called(n.id)) {
      if (out[0] === this.name()) out.pop();
      const own = this.record && numberOf({ galaxy: this.galaxy(), star: this.host.star ?? {}, body: n.id }); if (own) out.unshift(own);
      const b = this.record && bodyOf(this.record, n.id), o = this.over(n);
      if (this.onGround) return [...out, ...(n.gravity ? [say.value(n.gravity / 9.80665) + ' g'] : []), ...(b ? [airOf(b)] : []), this.placeText(), say.length(o.height)];
      out.push(b?.fed ? suns(b.mass) : say.length(2 * n.radiusM)); return out;
    }
    out.push(say.length(this.distance()));
    if (this.kind() !== 'Star system') out.unshift(this.number() ?? 'Seed ' + p.seed);
    return out;
  }
  /** On the ground of a world, or low over it. */
  get onGround() { return !this.smallHere() && (this.walking || (this.near()?.height ?? Infinity) < 2e4); }
  /** Where on the ground, as one can type it: 12.41° N 63.07° E. */
  placeText(typed = false): string { const n = this.nearest(); if (!n) return ''; const { lat, lon, height } = this.over(n), one = (v: number, p: string, m: string) => Math.abs(v).toFixed(2) + (typed ? ' ' : '° ') + (v < 0 ? m : p); return one(lat, 'N', 'S') + ' ' + one(lon, 'E', 'W') + (typed ? ' ' + (((v: number) => Math.abs(v) < 10 ? v.toFixed(1) : String(Math.round(v)))(height + (this.groundAt(lat, lon) ?? 0))) + ' m' : ''); }
  /** The number of the galaxy one is in, where the catalogue has it. */
  number(): string | null { return numberOf({ galaxy: this.galaxy() }); }
  /** What a star of the galaxy is, before one goes there: its name, its kind, how many planets. The system is made for it, and kept while it is asked for. */
  private asked: { key: string; star: { name: string; kind: string; planets: number } } = { key: '', star: { name: '', kind: '', planets: 0 } };
  starInfo(s: HeldStar) {
    const spec = this.host.ofStar(s), key = `${this.universe}/${spec.seed}/${JSON.stringify(this.common)}`; if (this.asked.key !== key) { const made = makeSystem(specIn(spec, this.common)), main = stars(made).reduce((a, b) => luminosity(b) > luminosity(a) ? b : a), g = this.galaxy(); this.asked = { key, star: { name: new Namer(null, this.universe).starWord(g, spec), kind: starWords(main), planets: made.bodies.filter(b => b.kind === 'planet').length } }; }
    return this.asked.star;
  }
  /** What else is known of it: only what its record or its values hold. */
  further(): string[] {
    if (this.smallHere()) return [];
    const n = this.nearest(), r = this.record, p = this.session.params, out: string[] = [], years = (gyr: number) => gyr >= 1 ? say.value(gyr) + ' billion years' : say.value(gyr * 1000) + ' million years';
    if (n && this.name() === this.called(n.id)) {
      const b = r && bodyOf(r, n.id);
      if (b?.fed) return [...out, 'Spin 0', say.value(b.fed.eddington * 1.257e31 * (b.mass / SUN_KG) / (.0572 * 299792458 ** 2) * 31557600 / SUN_KG) + ' suns a year'];
      if (n.gravity && n.albedo !== undefined) out.push(say.value(n.gravity / 9.80665) + ' g');
      if (n.albedo === undefined && n.temperatureK) out.push(say.grouped(Math.round(n.temperatureK / 10) * 10) + ' K');
      if (!b || !r) return out;
      if (b.kind === 'star') { out.unshift(suns(b.mass)); if (b.day) out.push('Spin ' + say.duration(b.day)); }
      else {
        if (b.warmth > 0) out.push(say.heat(b.warmth));
        if (!['giant', 'neptune'].includes(b.make)) out.push(airOf(b));
        if (b.day) out.push('Day ' + say.duration(b.day));
        const year = periodOf(r, b.id); if (Number.isFinite(year)) out.push((b.kind === 'moon' ? 'Round in ' : 'Year ') + say.duration(year));
      }
      if (r.spec.age > 0) out.push(years(r.spec.age));
      if (b.kind === 'star') { const c = r.bodies.filter(x => x.kind === 'planet').length; if (c) out.push(c + (c > 1 ? ' planets' : ' planet')); }
    } else if (this.system && r) {
      const count = (k: string, one: string, more: string) => { const c = r.bodies.filter(b => b.kind === k).length; if (c) out.push(c + ' ' + (c > 1 ? more : one)); };
      count('star', 'star', 'stars'); count('planet', 'planet', 'planets'); count('moon', 'moon', 'moons');
      if (r.spec.age > 0) out.push(years(r.spec.age));
    } else if (!this.system && !p.mergerActive && p.subjectMode === undefined && p.intrinsicLum1e6LsunR > 0) { const g = gasAndBirths(p); out.push(suns(stellarBudget(p).stellarMass * SUN_KG), 'Gas ' + Math.round(g.gas * 100) + ' %', say.value(g.births) + ' new suns a year'); if (p.arms >= .5 && this.kind().includes('piral')) out.push(Math.round(p.arms) + ' arms'); }
    return out;
  }
  /** m/s. */
  speed(): number {
    if (this.trip) return this.trip.speed;
    if (this.walking) return this.stride;
    return len((this.session.camera.flyVel ?? [0, 0, 0]) as V3) * galaxyScale(this.session.params) * 1000 * M_PER_PC;
  }
  view(): CameraState {
    const { camera, obs } = this.session, id = obs.filmDevice;
    return id && id !== 'telescope' ? filmCamera(camera, id, obs.filmCrop, obs.filmPresentation) : camera;
  }
  /** Where a place shows in the camera's picture. `at` in m of the system, or units of the scene. */
  project(at: V3): [number, number, number] | null {
    const c = this.view();
    if (!this.system) { const p = projectPoint3DToScreen(c, ...at); return p && [p[0], p[1], p[2]]; }
    const d = add(at, this.here().offset as V3, -1), r = this.rows(), z = -dot(r[2], d);
    if (!(z > 0)) return null;
    const f = cameraFocalPx(c) * (c.digitalZoom ?? 1);
    return [c.width / 2 + dot(r[0], d) / z * f, c.height / 2 + dot(r[1], d) / z * f, z];
  }
  axes(): Rows { return this.rows(); }
  focal() { const c = this.view(); return cameraFocalPx(c) * (c.digitalZoom ?? 1); }
  /** Away from the ground below, or from the galaxy's plane. */
  up(): V3 { const n = this.system && this.nearest(); return n && n.albedo !== undefined ? unit(add(this.here().offset as V3, n.position, -1)) : [0, 0, 1]; }
  /** From how far a ball of this radius fills most of the picture, whatever the lens. */
  private fit(radius: number, share = .74) { const c = this.view(), half = Math.atan(Math.min(c.width, c.height) / 2 / this.focal()); return Math.max(1.15 * radius, radius / Math.sin(share * half)); }
  /** m covered by a pixel at the distance of what is looked at. */
  perPixel(): number {
    const t = this.smallHere(); if (t) return t.field / this.view().width;
    const n = this.nearest(), about = this.system && (this.mapped || this.kind() === 'Star system') ? this.mapped ? this.mapFar : len(add(this.here().offset as V3, this.mapMiddle(), -1)) : n && this.kind() !== 'Star system' && this.name() === this.called(n.id) ? Math.max(this.over(n).height, this.mapped ? n.radiusM : 0) : 0;
    return (about || this.distance()) / this.focal();
  }
  /** What there is to read off, by name. */
  sizes(): [string, string][] {
    const c = this.view(), n = this.nearest(), f = this.focal(), wide = (px: number) => 2 * Math.atan(px / 2 / f) * 180 / Math.PI, angle = (deg: number) => deg >= 1 ? say.value(deg) + '°' : deg * 60 >= 1 ? say.value(deg * 60) + '′' : say.value(deg * 3600) + '″';
    const out: [string, string][] = [['Name', this.name()], ['Kind', this.kind()]];
    if (n && this.name() === this.called(n.id)) {
      const o = this.over(n);
      out.push(['Height', say.length(o.height)], ['Radius', say.length(n.radiusM)]);
      if (n.albedo === undefined) out.push(['Surface', say.heat(n.temperatureK)]);
      else out.push(['Latitude', say.value(Math.abs(o.lat)) + '° ' + (o.lat < 0 ? 'S' : 'N')], ['Longitude', say.value(Math.abs(o.lon)) + '° ' + (o.lon < 0 ? 'W' : 'E')]);
      if (n.gravity) out.push(['Gravity', say.value(n.gravity) + ' m/s²']);
      if (n.spin) out.push(['Turns in', say.duration(n.spin.periodS)]);
    } else out.push(['Distance', say.length(this.distance())], ['Seed', String(this.session.params.seed)]);
    out.push(['View', angle(wide(c.width)) + ' × ' + angle(wide(c.height))], ['A pixel', angle(1 / f * 180 / Math.PI)], ['Across it', say.length(this.perPixel())]);
    return out;
  }
  /** Every ball of the system, in an order that stays while they move. */
  ids(): string[] { return this.system ? (this.host?.balls() ?? this.system.spheres).map(b => b.id) : []; }
  targets(): Target[] {
    const s = this.system;
    if (!s) return [];
    const eye = this.here(s.frame).offset as V3, c = this.session.camera;
    return (this.host?.balls() ?? s.spheres).map(b => {
      const p = this.project(b.position);
      return { id: b.id, name: this.called(b.id), kind: kindOf(b, this.record), sun: b.albedo === undefined, distance: Math.max(0, len(add(eye, b.position, -1)) - b.radiusM), at: p && p[0] >= 0 && p[1] >= 0 && p[0] < c.width && p[1] < c.height ? [p[0], p[1]] as [number, number] : null };
    }).sort((a, b) => a.distance - b.distance);
  }

  // ---------------------------------------------------------------- scenes

  /** Somebody chose a place: what was left out of the picture there after losses (gpu/losses.ts) comes back. */
  private wants() { this.session.renderer.askFor?.('living planet', 'black hole'); }
  private leaveAll() { this.well = 0; this.glance = null; this.again = null; this.toJet = false; this.toRegion = null; this.landing = null; this.glide = this.yaw = this.pitch = 0; this.trip = null; this.walking = false; this.about = null; this.playing = false; this.mapped = false; this.home = null; }
  /** The named place that is being fetched, and the one that is open and waits for its ground. */
  private coming: Named | null = null; private arriving: { place: Named; here: (there: boolean) => void } | null = null;
  /**
   * A place that stands in no list (by-name.ts). Its world is shown at once from high over the place, since only the map of a world that is shown is made (living.ts `choose`); when its
   * ground stands, the eye goes to where its old picture was taken from. True when it is there.
   */
  async openNamed(n: Named): Promise<boolean> {
    this.coming = n; showStatus(n.name, 'notice');
    try { await n.soon(); } catch (e) { if (this.coming === n) { this.coming = null; showStatus(n.name + ' did not open'); } console.error(e); return false; }
    if (this.coming !== n) return false;
    this.coming = null; this.wants();
    this.history.edit(() => {
      this.leaveAll(); this.noSystem(); this.session.applyPreset(MILKY_WAY_SCENARIO_ID); this.made = null; this.openSystem(n.id); this.session.camera.freeZeroGFly = true;
      const w = this.sphere('world')!, up = unit(n.up(this.system!)), side = unit(cross(Math.abs(up[2]) < .9 ? [0, 0, 1] : [1, 0, 0], up));
      this.put({ at: add(w.position, up, w.radiusM + 3e4), rows: facing(add(side, up, -.5), up) }); this.about = null;
    });
    const there = new Promise<boolean>(here => { this.arriving = { place: n, here }; });
    this.keepBase(); this.arrive(); this.changed(); return there;
  }
  /** Goes to the eye of the old picture once the ground there is known. */
  private arrive() {
    const a = this.arriving; if (!a) return;
    if (this.system?.frame.id !== a.place.id) { this.arriving = null; a.here(false); return; }
    if (!standing(this.system)) return;
    this.arriving = null;
    if (this.session.camera.mode !== 'fly') this.session.setCameraMode('fly');
    Object.assign(this.session.camera, a.place.camera(this.system, galaxyScale(this.session.params)), { goToFlight: null, focalLength_mm: undefined });
    this.session.markDirty(); this.keepBase(); this.changed(); a.here(true);
  }
  loadScene(id: string) {
    this.entering?.();
    const named = opened(id) ? undefined : namedPlace(id); this.coming = null;
    if (named) { void this.openNamed(named); return; }
    this.wants();
    const own = /^system:(\d{1,15})$/.exec(id), place = PLACES.find(p => p.id === id), nebula = NEBULAE.find(n => n.id === id), region = REGIONS.find(n => n.id === id), now = id === JETS.id ? JETS.galaxy : opened(id) || own || place || nebula || region ? MILKY_WAY_SCENARIO_ID : id;
    this.history.edit(() => {
      this.leaveAll();
      this.noSystem();
      this.session.applyPreset(now);
      this.made = null;
      if (opened(id)) this.enterSystem(id);
      if (id === GALAXY_TO_ATOM) this.fromAfar();
      if (place) this.enterPlace(place);
      if (nebula) this.enterNebula(nebula);
      if (region) { this.session.setParams({ craftedGas: region.crafted }); this.toRegion = region; }
      if (id === JETS.id) { this.session.setParams({ jets: JETS.count }); this.toJet = true; }
      if (own) this.enterSystem({ seed: Number(own[1]), mass: 1, age: 4.6, metals: 0, at: this.besideSun() });
    });
    this.keepBase();
    this.changed();
  }
  /** A place some parsecs from the Sun, where the galaxy's night sky is known. */
  private besideSun(): V3 { return [SUN_POSITION[0] + 4e-4, SUN_POSITION[1] - 3e-4, SUN_POSITION[2] + 1e-4]; }
  private enterSystem(own: string | SavedSystem) {
    this.openSystem(own);
    this.session.camera.freeZeroGFly = true;
    const small = sceneOf(own === GALAXY_TO_ATOM ? 'leaf-to-atom' : own), scene = this.system;
    if (small && scene?.small) {
      const c = this.session.camera; if (c.mode !== 'fly') this.session.setCameraMode('fly');
      Object.assign(c, { fovYDeg: small.fov, focalLength_mm: undefined }); this.putSmall(viewOf(small, c.width, c.height), { frame: frameOf(scene, this.frames, scene.small[0]!) }); this.about = { id: small.thing }; return;
    }
    const w = this.sphere(this.world)!, look = this.system?.look;
    if (look) { this.put({ at: look.eye, rows: facing(look.fwd, look.up) }); Object.assign(this.session.camera, { fovYDeg: look.fov, focalLength_mm: undefined }); }
    else this.put(this.places2(w, 3.2, 40));
    this.about = { id: w.id };
  }
  /** Where the flight from a galaxy to an atom begins: outside the galaxy, looking at the leaf that is too small to be seen by twenty-two powers of ten. */
  private fromAfar() {
    const scene = this.system!, thing = scene.small![0]!, frames = this.frames, frame = frameOf(scene, frames, thing), up = onSheet(convertVector([...thing.up] as V3, frame.parent!, frame)), dir = unit(add(unit(up as V3), [0, 0, 1])), rows = facing([-dir[0], -dir[1], -dir[2]], [0, 1, 0]).map(r => [...r]) as Rows;
    // facing() works on left-handed axes, the sheet's are not.
    rows[0] = [-rows[0][0], -rows[0][1], -rows[0][2]]; if (rows[1][1] > 0) { rows[0] = [-rows[0][0], -rows[0][1], -rows[0][2]]; rows[1] = [-rows[1][0], -rows[1][1], -rows[1][2]]; }
    this.putSmall({ at: [dir[0] * AFAR_M, dir[1] * AFAR_M, dir[2] * AFAR_M], rows }, { frame }); this.goInward();
  }
  /** A studied nebula from where its old picture was taken, with a long lens and in that picture's light. */
  private enterNebula(n: NebulaScene) {
    this.session.setParams({ study: n.study });
    // It is seen from beside it: narrow bands must find its lines at rest.
    this.session.setObs({ redshiftZ: 0 });
    if (n.channels) this.session.observeBands(n.channels);
    if (n.palette) this.session.applyBandPalette(n.palette);
    const pc = 1000 * MILKY_WAY_KPC_PER_UNIT, p = isStudy(n.study) ? studyPlace(studyBuild(n.study), pc) : shellLook(n.study, pc, STUDY_FOV_DEG);
    if (this.session.camera.mode !== 'fly') this.session.setCameraMode('fly');
    this.put({ at: p.eye, rows: facing(p.ahead, p.up) }, this.frames.scene);
    Object.assign(this.session.camera, { fovYDeg: STUDY_FOV_DEG, focalLength_mm: undefined });
  }
  /** Three of its radii from a young region, once the galaxy that holds it is made. */
  private besideRegion(s: RegionScene) {
    const seed = this.session.params.seed >>> 0, r = sceneRegion(this.session.renderer.getRegions(), s.crafted ? c => hasCrafted(seed, c.key, c.ageMyr) : undefined);
    if (!r) return;
    this.toRegion = null;
    const far = 3 * stromgrenPc(r.q, 30) * M_PER_PC / this.unitM, dir = unit([.35, -.55, .75]), at = [...r.centre] as V3;
    this.put({ at: add(at, dir, far), rows: facing([-dir[0], -dir[1], -dir[2]], [0, 0, 1]) }, this.frames.scene);
    this.changed();
  }
  private besideJet() {
    const p = this.session.params, jet = seededJets(this.session.renderer.getStructureAnchors(), p.seed, p.jets ?? 0)[0];
    if (!jet) return;
    this.toJet = false;
    const far = JETS.farPc * M_PER_PC / this.unitM, dir = unit([.4, -.8, .35]), at = [...jet.centre] as V3;
    this.put({ at: add(at, dir, far), rows: facing([-dir[0], -dir[1], -dir[2]], [0, 0, 1]) }, this.frames.scene);
    this.changed();
  }
  private enterPlace(p: Place) {
    const bent = p.system.bent;
    // What falls or passes begins now, from where its picture was taken.
    // A disc's record holds for the moment one comes to it.
    this.openSystem(bent?.kind === 'fall' || bent?.kind === 'path' && bent.balls.length ? { ...p.system, bent: { ...bent, at: String(this.session.clock.now) } } : p.view ? { ...p.system, since: written(this.session.clock.now) } : p.system);
    this.session.camera.freeZeroGFly = true;
    if (p.ground) {
      const { world, lat, lon, heightM } = p.ground; this.setMoment(readMoment(p.ground.moment)); this.host!.keep(world);
      // Beside the world first: only there is it given its ground, whose axes say where the place is. Then over the place, and down.
      const over = (up: V3) => { const w = this.sphere(world)!; this.put({ at: add(w.position, up, 1.15 * w.radiusM), rows: facing([-up[0], -up[1], -up[2]], [0, 0, 1]) }); this.host!.update(); };
      over([1, 0, 0]); const g = this.solid(world)?.ground, a = lat * Math.PI / 180, o = lon * Math.PI / 180;
      if (!g) return; over(unit(convertVector([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)], g, this.stage) as V3));
      // A bookmark says about where: the chooser finds the spot, and is waited for.
      if (heightM < 10) void this.landWell(lat, lon, Infinity); else this.land(lat, lon, heightM); return;
    }
    if (p.bands) {
      this.tinted = { white: p.bands.white, before: { bandWhiteK: undefined, bandTint: undefined, ...structuredClone(this.session.obs) } };
      this.session.setObs({ look: undefined, filmDevice: undefined }); const { um, width, white, tint } = p.bands; this.session.observeBands(um.map(x => ({ um: x, ...(width ? { width } : {}) })) as [ChannelChoice, ChannelChoice, ChannelChoice], white, tint);
    }
    if (p.view) {
      const b = this.sphere(this.record!.bodies[0]!.id)!, r = p.view.region, pair = r && [...groupsNow(b, this.session.clock.now).pairs].sort((x, y) => y.area - x.area || x.uid - y.uid)[r.pair], seen = r && pair ? regionView(r, pair.plus, pair.minus) : null, { eye, look, up } = seen ?? p.view, fov = seen?.fov ?? p.view.fov, a = p.view.pair || p.view.eater ? b.eats!.axes : b.birth?.axes ?? b.compact?.still ?? b.gassy?.axes ?? b.hole?.axes ?? b.star!.axes.map((x, i) => i > 2 && i < 6 ? -x : x), unit = p.view.pair ? Math.hypot(...add(this.sphere(b.eats!.giver)!.position, b.position, -1)) : p.view.radii || p.view.eater ? b.radiusM : 149597870700, on = (v: V3) => [0, 1, 2].map(k => v[0] * a[k]! + v[1] * a[3 + k]! + v[2] * a[6 + k]!) as V3;
      this.put({ at: add(b.position, on(eye), unit), rows: facing(on(add(look, eye, -1)), on(up)) });
      Object.assign(this.session.camera, { fovYDeg: 2 * Math.atan(Math.tan(fov * Math.PI / 360) / 1.6) * 180 / Math.PI, focalLength_mm: undefined }); this.about = { id: b.id };
      return;
    }
    const id = this.record!.bodies[0]!.id, seen = this.system?.look;
    if (p.system.bent && seen) { this.put({ at: seen.eye, rows: facing(seen.fwd, seen.up) }); Object.assign(this.session.camera, { fovYDeg: seen.fov, focalLength_mm: undefined }); this.about = { id }; return; }
    const star = () => this.sphere(id)!, look = star().star;
    let side: V3 | null = null;
    if (p.flare && look) {
      const f = nextFlare(look, star().temperatureK, this.session.clock.now, sunLike(star()) ? t => sunSpots(star(), t) : undefined);
      if (f) { this.setMoment(f.time); const a = star().star!.axes; side = [0, 1, 2].map(i => f.at[0] * a[i]! + f.at[1] * a[3 + i]! + f.at[2] * a[6 + i]!) as V3; }
    }
    const b = star(), axes = b.hole?.axes ?? b.star!.axes, up = axes.slice(6, 9) as V3, a = p.above * Math.PI / 180, dir = side ? unit(add(side, up, .15)) : unit(add([0, 0, 0], axes.slice(0, 3) as V3, Math.cos(a)).map((x, i) => x + Math.sin(a) * up[i]!) as V3);
    this.put({ at: add(b.position, dir, p.radii * b.radiusM), rows: facing([-dir[0], -dir[1], -dir[2]], up) });
    this.about = { id };
  }
  /** Beside a ball, `radii` from its middle, its sunlit side ahead. */
  private places2(b: Sphere, radii: number, turnDeg: number): Pose {
    const sun = this.sunOf(b.position), light = b.albedo === undefined ? [1, 0, 0] as V3 : unit(add(sun.position, b.position, -1)), dir = unit(add(turned(light, [0, 0, 1], turnDeg * Math.PI / 180), [0, 0, 1], .25));
    return { at: add(b.position, dir, radii * this.wide(b)), rows: facing([-dir[0], -dir[1], -dir[2]], [0, 0, 1]) };
  }
  surprise() {
    this.history.edit(() => {
      this.leaveAll();
      this.noSystem();
      const { params, camera, obsPatch, baseScenario } = generateSurpriseGalaxy();
      this.session.applyScenarioSpec(params, camera, obsPatch, baseScenario.id);
      this.made = 'Galaxy ' + params.seed;
    });
    this.keepBase();
    this.changed();
  }
  /** A galaxy as the votes of Galaxy Zoo's volunteers have it. */
  voted(g: VotedGalaxy) {
    this.history.edit(() => {
      this.leaveAll();
      this.noSystem();
      this.session.applyScenarioSpec(g.made.params, g.made.cameraPatch, g.made.obsPatch, 'gz2_spiral');
      this.made = 'Galaxy Zoo ' + g.objid;
    });
    this.keepBase();
    this.changed();
  }
  /** Turns the quality one step down; null at the lowest. */
  lessQuality(): (() => void) | null { const c = this.control('qualityTier'), all = Object.values(c?.options ?? {}), at = all.indexOf(c?.read?.() as never); return c && at > 0 ? () => c.write!(all[at - 1] as Value) : null; }
  setSeed(seed: number) {
    this.history.edit(() => { this.session.setParams({ seed: Math.min(999999, Math.max(1, Math.round(seed))) }); this.made = 'Galaxy ' + this.session.params.seed; });
    this.changed();
  }
  /** Five more galaxies by seed, everything rolled again: the same seed always gives the same. Single ones, without a lens before them. */
  kin(from: number): { seed: number; params: ProceduralGalaxyParams }[] {
    return [1, 2, 3, 4, 5].flatMap(i => {
      const seed = (Math.imul(from + i * 7919, 1664525) >>> 0) % 99999 + 1, r = mulberry32(seed);
      for (let k = 0; k < 400; k++) { const { params: p, obsPatch: o } = generateSurpriseGalaxy(r, false); if (!p.mergerActive && !o.enableLensing && p.subjectMode === undefined && !p.companions) return [{ seed, params: ensureParamDefaults({ ...p, seed }) }]; }
      return [];
    });
  }
  /** Puts one of them in the place of the present galaxy, seen as before, and lays what was changed over it. `again`: no step of its own for Undo. */
  takeSeed(seed: number, params: ProceduralGalaxyParams, again: boolean) {
    const kept = this.changes(), go = () => {
      // What only the old one had is taken away.
      this.session.setParams({ ...Object.fromEntries(Object.keys(this.session.params).map(k => [k, undefined])), ...structuredClone(params), seed } as Partial<ProceduralGalaxyParams>); this.session.applyQualityTier(this.session.qualityTier); this.made = 'Galaxy ' + seed; this.keepBase();
      for (const x of kept) this.holding(x.control.id, () => x.control.write!(x.is));
    };
    if (again) go(); else this.history.edit(go); this.changed();
  }
  /** The value a changed one had. */
  was(c: Control): Value | undefined { this.rebase(); return c.scope === 'params' && !(c.id === 'intrinsicLum1e6LsunR' && this.lightFollows()) ? this.base.get(c.id) : undefined; }
  /** What follows from a galaxy's values, as it was loaded and as it is: mass of its stars and what is born, Suns and Suns a year. */
  follows() {
    this.rebase();
    const now = this.session.params, was = this.loaded();
    const of = (p: ProceduralGalaxyParams) => ({ mass: stellarBudget(p).stellarMass, births: gasAndBirths(p).births }); return { was: of(was), now: of(now) };
  }
  /** Of the stars of a galaxy with these values, Suns. */
  massOf(p: ProceduralGalaxyParams) { return stellarBudget(p).stellarMass; }
  private gasGiven = false;
  /** Changes a galaxy with the mass of its stars held: more gas or a smaller bulge makes the same mass shine brighter, not weigh less. */
  holding(id: string, work: () => void) {
    const p = this.session.params, light = 'intrinsicLum1e6LsunR'; if (this.system || id === light || p.ages || !(p.intrinsicLum1e6LsunR > 0) || !['bulge', 'gasFraction', 'knots', 'quenchRadius', 'seed'].includes(id)) { work(); return; }
    const mass = stellarBudget(p).stellarMass, before = p.intrinsicLum1e6LsunR; work();
    const now = lightFor(p, mass) / 1e6, first = Number(this.base.get(light)); if (now > 0) p.intrinsicLum1e6LsunR = Math.abs(now / first - 1) < 1e-6 ? first : Math.abs(now / before - 1) < 1e-6 ? before : now;
  }
  /** The light of the stars as it was loaded. */
  light0() { const v = this.base.get('intrinsicLum1e6LsunR'); if (typeof v === 'number') this.session.params.intrinsicLum1e6LsunR = v; }
  /** Is the light of the stars another only because of what was changed beside it? */
  private lightFollows() { const p = this.session.params, first = this.loaded(); return Math.abs(stellarBudget(p).stellarMass / stellarBudget(first).stellarMass - 1) < 1e-4; }
  /** The values as they were loaded. */
  private loaded(): ProceduralGalaxyParams { const p = { ...this.session.params } as unknown as Record<string, unknown>; for (const [k, v] of this.base) if (k in p) p[k] = k === 'gasFraction' && !this.gasGiven ? undefined : v; return p as unknown as ProceduralGalaxyParams; }
  changes(): { control: Control; was: Value; is: Value }[] {
    this.rebase();
    return this.controls.filter(c => c.scope === 'params' && c.read && this.base.has(c.id) && c.given?.() !== false).map(c => ({ control: c, was: this.base.get(c.id)!, is: c.read!() })).filter(x => x.was !== x.is && !(x.control.id === 'intrinsicLum1e6LsunR' && this.lightFollows()));
  }

  /** As it was before the changes, while a key is held: no step of undo, and nothing is lost. */
  private kept: { params?: string; edits?: Engine['edits']; key: string } | null = null;
  get before() { return !!this.kept; }
  /** False where nothing was changed. */
  showBefore(on: boolean): boolean {
    const s = this.session, key = () => this.record ? 'star/' + this.record.spec.seed : this.galaxyKey();
    if (on) {
      if (this.kept) return true;
      if (this.record) { const edits = { ...this.edits }; if (!Object.keys(edits).length) return false; this.kept = { edits, key: key() }; this.host.edit(Object.fromEntries(Object.keys(edits).map(k => [k, undefined]))); }
      else { const all = this.changes(); if (!all.length) return false; this.kept = { params: JSON.stringify(s.params), key: key() }; for (const x of all) x.control.write!(x.was); this.light0(); s.markModelDirty(); }
    } else {
      const k = this.kept; if (!k) return false; this.kept = null; if (k.key !== key()) return false;
      if (k.edits) this.host.edit(k.edits);
      else { for (const f of Object.keys(s.params)) Reflect.deleteProperty(s.params, f); Object.assign(s.params, JSON.parse(k.params!)); s.markModelDirty(); }
    }
    this.changed(); return true;
  }

  // ---------------------------------------------------------------- the way one came

  /** Places on it, the oldest first: closer together the nearer one is to something. */
  readonly came: { place?: { frame: string; offset: V3 }; system?: true; at?: V3; scene?: string }[] = [];
  private track() {
    if (this.mapped || this.again) return;
    const last = this.came.at(-1), at = last && this.whereWas(last), here = this.system ? this.here().offset as V3 : cameraEye(this.session.camera), n = this.system && this.nearest(), near = n ? Math.max(.02 * n.radiusM, len(add(here, n.position, -1)) - n.radiusM) : Math.max(.05, len(here));
    if (at && len(add(here, at, -1)) < .04 * near) return;
    const p = this.system && cameraPlace(this.session.camera, this.frames);
    this.came.push(p ? { system: true, place: { frame: p.frame.id, offset: [...p.offset] } } : { at: [...here], scene: this.session.activeScenario.id + '/' + this.session.params.seed });
    // Too long: every second one of the older half goes.
    if (this.came.length > 600) this.came.splice(0, 300, ...this.came.slice(0, 300).filter((_, i) => i % 2));
  }

  // ---------------------------------------------------------------- moving

  private stride = 0;
  setMode(mode: 'orbit' | 'fly') {
    this.walking = false;
    if (this.system) { const n = this.nearest()!; this.about = mode === 'orbit' ? { id: n.id } : null; }
    else { this.about = null; if ((this.session.camera.mode ?? 'orbit') !== mode) this.session.setCameraMode(mode); }
    this.changed();
  }
  /** Stops a flight, or whatever still glides. */
  halt() {
    this.well = 0; this.landing = null; this.again = null;
    if (this.trip) { this.trip = null; this.changed(); }
    const c = this.session.camera;
    c.flyVel = [0, 0, 0]; c.goToFlight = null;
  }
  /**
   * Height over the sphere, m, of what one stands on below a point by all that is known now, the sea where it lies over the ground (`under`: for an eye under it, the floor). `best`: as it is;
   * `drawn`: that, or the ground as it is drawn where that is higher; `clear`: what neither can rise over when finer pages come; `fine`: whether what is drawn is as good as it gets.
   */
  private groundBelow(s: Sphere, up: V3, under = false): { best: number; drawn: number; clear: number; fine: boolean } | null {
    const solid = this.solid(s.id); if (!solid || solid.waits) return null;
    const d = unit(convertVector(up, this.stage, solid.ground) as V3), own = under ? solid.height?.(d) ?? 0 : this.stands(s, d), p = s.land ? drawnOf(s.land, s.radiusM, d) : null;
    if (!p) return { best: own, drawn: own, clear: own, fine: true };
    return { best: p.known ? own : Math.max(p.high, !under && s.planet && wet(s.planet) ? 0 : -Infinity), drawn: Math.max(own, p.high), clear: Math.max(own, p.high + p.slack), fine: p.slack < 1 || p.sampleM < .5 };
  }
  /** A pose of a flight, kept over the ground as it is known and drawn at this moment. A landing comes down on that ground, not on the one it was laid for. */
  private clear(p: Pose, t: Trip, dt: number): Pose {
    const s = this.system?.spheres.find(x => x.albedo !== undefined && !!this.solid(x.id) && len(add(p.at, x.position, -1)) < 1.05 * x.radiusM); if (!s) { t.high = t.raised = t.shift = undefined; return p; }
    const out = add(p.at, s.position, -1), up = unit(out), raw = len(out) - s.radiusM, g = this.groundBelow(s, up, raw < 0);
    // Without heights, not yet there or gone in the middle of it: no lower than over any mountain, or than it is.
    if (!g) { const high = Math.max(raw, Math.min(t.high ?? raw, 2.5e4)); t.high = high; t.raised = high - raw; return high === raw ? p : { ...p, at: add(s.position, up, s.radiusM + high) }; }
    const near = t.stands === undefined ? 0 : 1 - Math.min(1, Math.max(0, raw - t.stands) / (.01 * s.radiusM)), goal = near * (g.best - (t.stands ?? 0)), floor = g.clear + (t.stands === undefined ? .3 : EYES);
    // Finer heights shift the way gently; only the ground itself may push at once.
    t.shift = goal + ((t.shift ?? 0) - goal) * Math.exp(-dt / .3); const want = raw + t.shift; let high = Math.max(want, floor);
    // What was lifted sinks back, it does not drop.
    if ((t.raised ?? 0) > 0 && t.high !== undefined && high < t.high) high += (t.high - high) * Math.exp(-dt / .3);
    t.high = high; t.raised = Math.max(high - want, Math.abs(high - raw - goal)); t.fine = g.fine; return Math.abs(high - raw) < 1e-6 ? p : { ...p, at: add(s.position, up, s.radiusM + high) };
  }
  private fly(to: Pose, ball: { centre: V3; radius: number }, name: string, end?: () => void, least?: number) {
    const from = this.pose();
    if (this.session.camera.mode !== 'fly') this.session.setCameraMode('fly');
    this.about = null; this.walking = false; this.playing = false; this.landing = null;
    this.trip = { way: flight(from, to, ball, least), u: 0, frame: this.stage, name, speed: 0, end };
    if (this.mapped) { this.trip.way = { ...this.trip.way, seconds: MAP_SECONDS }; this.trip.seen = performance.now(); }
    this.changed();
  }
  /** Flies to a ball of the star system, or out of it to the galaxy. */
  go(id: string) {
    if (id === 'galaxy') return this.leave();
    if (!this.system) { this.history.edit(() => { const pose = this.scenePose(); this.session.setBodies(twoSuns()); this.session.camera.freeZeroGFly = true; this.put(pose, this.frames.scene); }); }
    const b = this.sphere(id);
    if (!b) return;
    const from = unit(add(this.here().offset as V3, b.position, -1)), sun = this.sunOf(b.position), light = b.albedo === undefined ? from : unit(add(sun.position, b.position, -1));
    // A lit ball is met as a half or a crescent, its light from the side, never full in the face (body/arrive.ts); a star from where one comes.
    const way = (s: Sphere) => unit(add(s.position, b.position, -1)), rest = this.system!.spheres.filter(s => s.id !== id && s.id !== sun.id);
    const view = b.albedo === undefined ? null : beside({ from, suns: [light, ...rest.filter(s => s.albedo === undefined && !s.hole).map(way)], pole: b.spin?.pole ?? [0, 0, 1], ring: !!b.ring, behind: rest.filter(s => s.albedo !== undefined).map(way), half: Math.atan(this.view().height / 2 / this.focal()), wide: this.view().width / this.view().height });
    const dir = view?.dir ?? from, far = this.fit(this.wide(b), b.albedo === undefined ? .4 : .6);
    this.fly({ at: add(b.position, dir, far), rows: facing([-dir[0], -dir[1], -dir[2]], view?.up ?? [0, 0, 1]) }, { centre: b.position, radius: this.wide(b) }, this.called(id), () => { this.about = { id }; });
  }
  // The journeys' axes are right-handed, the scene's left-handed: the ground's second axis is turned about (body/system.ts), so longitudes there have the other sign.
  private seen: { key: string; sky: Sky } | null = null;
  /** The sky over the place one stands at, on a world of a star system. */
  sky(any = false): Sky | null {
    const s = this.record, n = (any || this.observes) && s && this.onGround ? this.nearest() : null; if (!s || !n || !bodyOf(s, n.id) || n.albedo === undefined) return null;
    const { lat, lon } = this.over(n), high = Math.max(0, len(add(this.here().offset as V3, n.position, -1)) - n.radiusM), key = [n.id, lat.toFixed(4), lon.toFixed(4), this.session.clock.now].join();
    if (this.seen?.key !== key) this.seen = { key, sky: new Sky(s, this.session.clock.now, { world: n.id, lat: lat * Math.PI / 180, lon: -lon * Math.PI / 180, heightM: high }, id => this.sphere(id)?.albedo ?? .2) };
    return this.seen.sky;
  }

  // ---------------------------------------------------------------- journeys on true orbits

  /** The planet or moon one is at, and how far from its middle. */
  private berth(): { id: string; high: number } | null {
    const at = this.you() ?? this.here().offset as V3, all = this.record?.bodies.filter(b => b.kind !== 'star' && b.kind !== 'comet').map(b => ({ id: b.id, high: len(add(at, this.sphere(b.id)!.position, -1)), size: b.radius })) ?? [];
    return all.length ? all.reduce((a, b) => b.high / b.size < a.high / a.size ? b : a) : null;
  }
  /** The ways to another world of this system. */
  waysTo(id: string): Way[] { if (!this.travels) return []; const from = this.berth(); return this.record && from && bodyOf(this.record, id)?.kind !== 'star' ? ways(this.record, this.session.clock.now, from.id, from.high, id) : []; }
  /** A way as places of the scene, round the world both ends share as it stands now. */
  wayLine(w: Way, from?: number): V3[] { const top = w.sys.common(w.journey.from.world, w.journey.to.world), flip = outward(this.record!), o = this.sphere(top)?.position ?? [0, 0, 0]; return line(w, top, 160, from).map(p => add(flip(p), o)); }
  events(w: Way) { return told(w).map(e => ({ ...e, u: watchAt(w.journey, e.t) })); }
  private rideAt(w: Way, u: number): Pose {
    const flip = outward(this.record!), x = during(w, u), pose = { at: flip(x.at), rows: facing(flip(x.look), flip(x.up)) };
    if (w.journey.to.how !== 'ground') return pose;
    // Never under the ground, whose heights come in on the way down.
    const id = w.journey.to.world, s = this.sphere(id)!, out = add(pose.at, s.position, -1), up = unit(out), high = s.radiusM + (this.groundBelow(s, up)?.drawn ?? 0) + EYES;
    return len(out) < high ? { ...pose, at: add(s.position, up, high) } : pose;
  }
  /** Takes a way: the clock goes on to when it leaves, one flies to its beginning, and it runs. */
  ride(w: Way, end?: () => void) {
    const id = w.journey.to.world, name = this.called(id); this.mapped = false; this.home = null; this.playing = false; this.about = null; this.walking = false;
    this.setMoment(momentAt(w.journey, during(w, 0).t));
    const from = w.journey.from.world, b = this.sphere(from)!;
    this.fly(this.rideAt(w, 0), { centre: b.position, radius: b.radiusM }, name, () => {
      this.trip = { ride: { way: w, fast: 1 }, way: { seconds: w.watch, at: u => this.rideAt(w, u * w.watch) }, u: 0, frame: this.stage, name, speed: 0, end: end ?? (() => { this.about = { id }; }) };
    });
  }
  private riding(t: Trip, r: Ride, dt: number): void {
    const W = r.way.watch, u = t.u * W, left = r.until === undefined ? 0 : r.until - u; if (left <= 0) r.until = undefined;
    const pace = left > 0 ? Math.min(left / dt, Math.max(r.fast, Math.min(14, 1 + left * 3))) : r.fast;
    t.u = Math.min(1, t.u + dt * pace / W);
    const x = during(r.way, t.u * W); this.setMoment(momentAt(r.way.journey, x.t)); t.speed = x.speed; this.put(this.rideAt(r.way, t.u * W), t.frame);
    if (t.u >= 1) { this.trip = null; t.end?.(); this.changed(); }
  }
  /** A ride that waits while one looks at the map, and goes on when it is shut. */
  private heldRide: Trip | null = null; private aheadOf: { trip: Trip; now: bigint; line: V3[] } | null = null;
  /** What is left of the ride one is on, for the map: to where its world will be. */
  get ahead(): { name: string; line: V3[] } | null {
    const t = this.mapped ? this.heldRide : null, w = t?.ride?.way; if (!t || !w) return null; const now = this.session.clock.now;
    if (this.aheadOf?.trip !== t || this.aheadOf.now !== now) this.aheadOf = { trip: t, now, line: this.wayLine(w, during(w, t.u * w.watch).t) };
    return { name: t.name, line: this.aheadOf.line };
  }
  /** What a ride is doing now. */
  get riden() { const t = this.trip; return t?.ride ? { ...during(t.ride.way, t.u * t.ride.way.watch), ride: t.ride, u: t.u * t.ride.way.watch } : null; }
  /** Down to the ground of the world one is at, on an orbit, by a burn and a fall. False where there is no way. */
  comeDown(): boolean {
    if (!this.travels || !this.landable) return false;
    const b = this.berth(), s = this.record; if (!b || !s || this.trip || this.walking) return false;
    const solid = this.solid(b.id), ball = this.sphere(b.id)!, c = ball.position, flip = outward(s), axes = [flip([1, 0, 0]), flip([0, 1, 0]), flip([0, 0, 1])], r = add(this.here().offset as V3, c, -1); if (!solid) return false;
    const w = down(s, this.session.clock.now, b.id, axes.map(a => dot(a, r)) as V3, (lat, lon) => this.stands(ball, [Math.cos(lat) * Math.cos(lon), -Math.cos(lat) * Math.sin(lon), Math.sin(lat)]), EYES);
    if (!w) return false;
    this.ride(w, () => { const n = this.near(); if (n && n.height < 10) { this.walking = true; } else void this.landWell(w.lat * 180 / Math.PI, -w.lon * 180 / Math.PI); }); return true;
  }
  /** The star of the galaxy under a point of the picture, if it stands out from a crowd. */
  starAt(px: number, py: number): HeldStar | null { return this.system ? null : this.host?.starAt(px, py, 9, 3) ?? null; }
  /** Sets out for a star: its system is made now, its own point leads the way, and one arrives at the star itself; its worlds are in the list. */
  goStar(star: HeldStar) {
    this.history.edit(() => {
      const pose = this.scenePose();
      this.host.open(this.host.ofStar(star));
      this.session.camera.freeZeroGFly = true;
      this.put(pose, this.frames.scene);
    });
    this.go(stars(this.record!).reduce((a, b) => luminosity(b) > luminosity(a) ? b : a).id);
  }
  /** The brightest star in the middle of the picture, to set out for without aiming. */
  aheadStar(): HeldStar | null {
    if (this.system || this.session.params.mergerActive) return null;
    const c = this.session.camera;
    return this.host?.starAt(c.width / 2, c.height / 2, Math.min(c.width, c.height) / 3) ?? null;
  }
  /** Where one is and which stars are at hand, for the search. */
  surroundings(): Look {
    const u = this.session.universe, at = [...convert(cameraPlace(this.session.camera, this.frames), this.frames.scene).offset] as V3, star = this.host?.star;
    return { galaxy: this.galaxy(), ...(u?.ready ? { place: u.eye() } : {}), at, unitPc: this.unitM / M_PER_PC, how: this.common, stars: this.held(at), ...(star ? { star } : {}) };
  }
  /** Stars of the galaxy in the scene about as far from its middle as the Sun is from ours, nearest first. */
  starsNear(most: number): Look['stars'] { const at: V3 = [3 * SCENE_RD, 0, 0]; return (this.host?.stars(at, most) ?? []).map(s => [len(add(s.at, at, -1)), s] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]); }
  private near4: { key: string; stars: Look['stars'] } = { key: '', stars: [] };
  private held(at: V3) { const key = at.map(x => x.toPrecision(5)).join() + this.session.paramsEpoch; if (this.near4.key !== key || !this.near4.stars.length) this.near4 = { key, stars: this.host?.stars(at) ?? [] }; return this.near4.stars; }
  private sightsOf: { of: unknown; list: Sight[] } = { of: null, list: [] };
  /** The nebulae of the galaxy in the picture, with their names, nearest first, and how far each is, m. */
  nebulae(): (Sight & { distance: number })[] {
    const ctx = this.session.renderer.structure ?? null; if (!ctx) return [];
    if (this.sightsOf.of !== ctx) this.sightsOf = { of: ctx, list: sights(ctx, this.unitM / M_PER_PC) };
    const at = this.surroundings().at; return this.sightsOf.list.map(s => ({ ...s, distance: len(add(s.at, at, -1)) * this.unitM })).sort((a, b) => a.distance - b.distance);
  }
  /** Flies to one of them and stops where it fills a good part of the picture. */
  goSight(s: Sight) {
    if (this.system) { const at = this.scenePose(); this.history.edit(() => { this.leaveAll(); this.noSystem(); this.session.camera.freeZeroGFly = false; this.put(at, this.frames.scene); }); } else this.leaveAll();
    startGoToPoint3D(this.session.camera, [...s.at], { standoffHr: 4 * s.radiusPc * M_PER_PC / this.unitM }); this.changed();
  }
  /** Sets out for what the search found. False where there is no way. */
  goWhere(w: Where): boolean {
    const s = w.star;
    if (!s) {
      if (!isAddress(w.galaxy)) { this.loadScene(w.galaxy.scene); return true; }
      const u = this.session.universe; if (!u?.ready) return false;
      if (this.system) { const at = this.scenePose(); this.history.edit(() => { this.leaveAll(); this.noSystem(); this.session.camera.freeZeroGFly = false; this.put(at, this.frames.scene); }); }
      this.sail(w.galaxy); return true;
    }
    // A star of another galaxy: there first, and on to it as soon as that galaxy is the scene.
    if (isAddress(w.galaxy) && JSON.stringify(w.galaxy) !== JSON.stringify(this.galaxy())) { const { galaxy } = w; if (!this.goWhere({ galaxy })) return false; this.onward = { to: { ...w, galaxy }, waits: 0 }; return true; }
    if (this.host?.saved?.star && this.host.saved.seed === s.seed) { this.go(w.body ?? this.record!.bodies[0]!.id); return true; }
    this.history.edit(() => {
      const at = this.scenePose(); this.about = null; this.walking = false; this.trip = null;
      if (this.system) this.noSystem();
      this.host.open({ ...specOf(s), at: s.at, star: true, edits: this.own.of(w.galaxy, s.seed) });
      this.session.camera.freeZeroGFly = true; this.put(at, this.frames.scene);
    });
    this.go(w.body && this.sphere(w.body) ? w.body : stars(this.record!).reduce((a, b) => luminosity(b) > luminosity(a) ? b : a).id); return true;
  }
  private onward: { to: Where; waits: number } | null = null;
  /** The rest of a way that leads through another galaxy. Any other way chosen meanwhile ends it, and so do 30 s in which that galaxy does not come. */
  private goOn(dt: number) {
    const w = this.onward, u = this.session.universe; if (!w) return;
    if (!u?.ready || this.system || this.trip || (w.waits += u.travelling ? 0 : dt) > 30) this.onward = null;
    else if (!u.travelling && !u.empty && JSON.stringify(this.galaxy()) === JSON.stringify(w.to.galaxy)) { this.onward = null; this.goWhere(w.to); }
  }
  /** Flies to a galaxy of the catalogue, or, where the lens shows it large enough from here, turns to it. */
  private sail(galaxy: Address) { this.session.universe!.flyTo({ galaxy }).then(way => { if (way) this.turnAlong(unit(way), 'Galaxy'); }).catch((e: unknown) => { console.error(e); showStatus('That galaxy did not open'); }); this.changed(); }
  /** The small picture of a ball: what it is made of, lit as it is seen from here. */
  signOf(id: string): Sign {
    const b = this.record && bodyOf(this.record, id), s = this.sphere(id)!, r = this.rows();
    if (b?.kind === 'star' || !b && s.albedo === undefined) return b?.fed || b?.gone?.kind === 'black hole' ? { kind: 'hole' } : { kind: 'star', heat: s.temperatureK < 3900 ? 'red dwarf' : s.temperatureK > 10000 ? 'blue star' : s.temperatureK > 7300 ? 'white star' : '' };
    const to = unit(add(this.sunOf(s.position).position, s.position, -1)), back = unit(add(this.here().offset as V3, s.position, -1)), side = unit(cross(r[1], back)), down = cross(back, side);
    return { kind: !b ? id === 'moon' ? 'moon' : 'sea' : b.kind === 'comet' ? 'comet' : b.make === 'rock' && b.warmth > 1000 ? 'lava' : b.make === 'rock' && b.kind === 'moon' ? 'moon' : b.make as Sign['kind'], ring: !!(b?.ring ?? s.ring), sun: [dot(to, side), dot(to, down), dot(to, back)] };
  }
  /** Turns to a place of the sky, degrees of the equator's coordinates of 2000. Only the Milky Way has them. */
  get hasSky() { return this.session.activeScenario.id === MILKY_WAY_SCENARIO_ID; }
  turnTo(ra: number, dec: number, name: string) {
    const D = Math.PI / 180, a = (ra - 192.85948) * D, d = dec * D, p = 27.12825 * D, sb = Math.sin(d) * Math.sin(p) + Math.cos(d) * Math.cos(p) * Math.cos(a);
    const l = 122.93192 * D - Math.atan2(Math.cos(d) * Math.sin(a), Math.sin(d) * Math.cos(p) - Math.cos(d) * Math.sin(p) * Math.cos(a)), look = galacticDirection(l / D, Math.asin(Math.min(1, Math.max(-1, sb))) / D);
    this.turnAlong(look, name);
  }
  private turnAlong(look: V3, name: string) {
    if (this.session.camera.mode !== 'fly') this.session.setCameraMode('fly');
    const at = this.pose().at; this.fly({ at, rows: facing(look, Math.abs(look[2]) > .999 ? [0, 1, 0] : [0, 0, 1]) }, { centre: add(at, look), radius: 0 }, name);
  }
  /** Which way a place lies from the eye: right, down, back. */
  towards(at: V3): V3 { const d = unit(add(at, this.here().offset as V3, -1)), r = this.rows(); return [dot(r[0], d), dot(r[1], d), dot(r[2], d)]; }
  /** Height of its ground over the world's zero, m; null where it is not known yet. */
  groundAt(lat: number, lon: number): number | null { const b = this.system && this.standsBy(), s = b && this.solid(b.id), a = lat * Math.PI / 180, o = lon * Math.PI / 180; return !s || s.waits || !s.height ? null : s.height([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]); }
  /** The named places of the world stood by, the largest of each kind first: peaks, seas, craters and what else its ground has. */
  readonly marked = new PlacesNear(() => this.onChange());
  private readonly mapping = new MapsNear(() => this.onChange());
  /** The ball whose maps are asked for: the one that the info view tells of. */
  private mapBall(): (Sphere & { icy?: boolean }) | null { const b = this.system && !this.smallHere() ? this.nearest() : null; return b && (b.albedo !== undefined || b.star) ? { ...b, icy: !b.land?.made && !!this.record && bodyOf(this.record, b.id)?.make === 'ice' } : null; }
  get hasMaps() { const b = this.mapBall(); return !!b && this.name() === this.called(b.id) && this.mapping.any(this.mapKnown(b)); }
  /** Its maps (photometric/body/maps); null while they are worked out. */
  worldMaps(): WorldMap[] | null { const b = this.mapBall(); return b ? this.mapping.of(this.mapKnown(b)) : []; }
  private mapKnown(b: Sphere & { icy?: boolean }): Ball {
    const solid = this.solid(b.id), own = { land: b.land, planet: b.planet, radiusM: b.radiusM, icy: b.icy }; if (b.star) return { ...own, star: { look: b.star, kelvin: b.temperatureK, time: this.session.clock.now } };
    const body = this.record && bodyOf(this.record, b.id); if (!solid || !this.system) return own;
    // As in standJob: the ground's axes stand still and the suns go round.
    const way = (v: V3) => unit(convertVector(v, this.stage, solid.ground) as V3), turn = b.spin?.periodS ?? Infinity, year = body?.orbit ? periodOf(this.record!, b.id) : Infinity, rate = 1 / turn - 1 / year, still = !!b.planet?.still || Math.abs(rate) * 1e9 < 1e-3;
    const now = this.system.spheres.filter(x => x.albedo === undefined && x.temperatureK > 0).map(x => { const d = add(x.position, b.position, -1); return { to: way(d), flux: STEFAN * x.temperatureK ** 4 * x.radiusM ** 2 / dot(d, d) }; });
    return { ...own, suns: { now, tilt: b.planet?.tilt ?? body?.tilt ?? 0, ...still ? {} : { noonS: Math.abs(1 / rate) } } };
  }
  /** The flashlight, when it is on (engine/light/carried-lamps.ts). What it was set to stays while it is off. */
  get torch(): Torch | null { return this.session.obs.torch ?? null; }
  private torchSet: Torch = { lumens: 1000, degrees: 30, kelvin: 5000 };
  /** One in infrared stays so until its light or its bulb is set. */
  lightTorch(on: boolean, set: Partial<WhiteTorch> = {}) { const now = this.torch ?? this.torchSet; this.torchSet = !('um' in now) ? { ...now, ...set } : set.lumens === undefined && set.kelvin === undefined ? { ...now, degrees: set.degrees ?? now.degrees } : { lumens: 1000, kelvin: 5000, degrees: now.degrees, ...set }; this.session.setObs({ torch: on ? { ...this.torchSet } : undefined }); this.session.markDirty(); }
  /** The map laid on the world itself, and which lie over it. It is part of the picture: links and photographs keep it. */
  get laidMap(): WorldMapObs | null { return this.session.obs.worldMap ?? null; }
  layMap(o: WorldMapObs | null) { if (JSON.stringify(o) === JSON.stringify(this.laidMap)) return; this.session.setObs({ worldMap: o ?? undefined }); this.session.markDirty(); }
  private laying = ''; private numbered = new WeakMap<object, number>(); private counted = 0;
  /** Hands the map to the picture whenever another is asked for, or its numbers have changed. It is laid out between frames. */
  private keepMap(): void {
    const of = this.session.renderer.gpu, o = this.laidMap, b = o && this.mapBall(), maps = b && this.worldMaps(), map = maps?.find(m => m.id === o!.id); if (!o || !b || !map) { this.laying = ''; if (of && worldPictures.delete(of)) this.session.markDirty(); return; }
    const over = maps!.filter(m => m !== map && o.over?.includes(m.id)), no = (m: object) => this.numbered.get(m) ?? (this.numbered.set(m, ++this.counted), this.counted), key = JSON.stringify([b.id, o, [map, ...over].map(no)]); if (key === this.laying) return;
    this.laying = key; const step = o.at ?? map.along?.first ?? 0, W = 1024, H = 512;
    inSlices(flatSlices(map, W, H, this.seaOf(), step)).then(dots => {
      if (this.laying !== key) return; let first = 0; for (const m of over) lay(m, W, H, dots, LINE); for (const m of [map, ...over]) { marks(m, m === map ? step : m.along?.first ?? 0, first, MARKS, 0xff000000, W, H, (x, y, c) => { dots[y * W + x] = c; }); first += (m.edges?.names.length ?? 0) + (m.spots?.names.length ?? 0); }
      worldPictures.set(of, { ball: b.id, width: W, height: H, dots, share: .7, ...b.planet?.giant ? { flat: flatOf(b.planet, b.radiusM) } : {} }); this.session.markDirty();
    });
  }
  overWorld() { const b = this.mapBall(); return b && this.over(b); }
  /** Whether a place of it lies under its sea; undefined where it has none. */
  seaOf(): ((d: V3) => boolean) | undefined { const b = this.mapBall(), high = b?.planet && wet(b.planet) ? this.worldMaps()?.find(m => m.id === 'height') : undefined; return high && (d => high.read(d) < 0); }
  landmarks(): NamedPlace[] { const b = this.system && this.standsBy(); return !b?.land || b.land.made ? [] : this.marked.of({ universe: this.universe, star: this.record?.spec.seed ?? 0, body: b.id, land: b.land, radiusM: b.radiusM }); }
  /** m from the eye to a place on the world stood by, `high` m over its sphere. */
  farTo(lat: number, lon: number, high = 0): number {
    const b = this.system && this.standsBy(), solid = b && this.solid(b.id); if (!b || !solid) return 0; const a = lat * Math.PI / 180, o = lon * Math.PI / 180;
    return len(add(add(b.position, convertVector([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)], solid.ground, this.stage) as V3, b.radiusM + high), this.here().offset as V3, -1));
  }
  /** The two lines of the net through a place on the world stood by. */
  netAt(lat: number, lon: number) {
    const b = this.system && this.standsBy(), solid = b && this.solid(b.id); if (!b || !solid) return null;
    const eye = this.here().offset as V3, p = (la: number, lo: number): V3 => { const a = la * Math.PI / 180, o = lo * Math.PI / 180; return add(b.position, convertVector([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)], solid.ground, this.stage) as V3, b.radiusM); };
    return { name: this.called(b.id), at: p(lat, lon), lines: [[...Array(121).keys()].map(i => p(lat, i * 3 - 180)), [...Array(61).keys()].map(i => p(i * 3 - 90, lon))], sees: (q: V3) => dot(add(q, b.position, -1), add(eye, q, -1)) > 0 };
  }
  // ---------------------------------------------------------------- the record's numbers

  /** What can be changed of a body, as the person reads it. */
  /** The same system as its seed gives it. */
  private first: { of: SavedSystem | null; how: string; made: StarSystem | null } = { of: null, how: '', made: null };
  get unedited(): StarSystem | null { const s = this.host?.saved ?? null; if (!s) return null; const how = JSON.stringify(this.common); if (!this.first.made || this.first.how !== how || this.first.of?.seed !== s.seed || this.first.of.mass !== s.mass || this.first.of.light !== s.light) this.first = { of: s, how, made: makeSystem(s.star ? specIn(s, this.common) : s) }; return this.first.made; }
  /** Warmth in the shade of air, K, and length of the year, days, as the seed has them and as they are. */
  /** Share of a world's surface under open sea and under ice, as the living planet has them (living/record.ts, globe.ts). Null where there never was a sea. */
  waters(id: string) {
    const of = (s: StarSystem | null) => {
      const b = s && bodyOf(s, id); if (!s || !b || b.make !== 'sea') return null;
      const p = livingPlanet(s, b); if (p.warmth <= 235) return { seas: 0, ice: 1 }; if (!wet(p)) return { seas: 0, ice: 0 };
      // By warmth at sea level, from the pole to the equator in belts of equal area: ground and sea freeze as they are drawn.
      let cold = 0; for (let i = 0; i < 200; i++) { const T = levelOver(p, (i + .5) / 200); cold += Math.min(1, Math.max(0, (271 - T) / 7)); } const ice = cold / 200; return { seas: p.water * (1 - ice), ice };
    }, was = of(this.unedited), now = of(this.record); return was && now ? { was, now } : null;
  }
  followsOf(id: string) { const of = (s: StarSystem | null) => { const b = s && bodyOf(s, id); return s && b?.orbit ? { warmth: b.warmth, year: periodOf(s, id) / 86400, gravity: 6.6743e-11 * b.mass / b.radius ** 2 } : null; }, was = of(this.unedited), now = of(this.record); return was && now ? { was, now } : null; }
  /** The pole of a world, on the scene's axes: as it is, with another tilt in degrees, or as its seed gave it (null). */
  poleOf(id: string, tilt?: number | null): V3 | null { const s = tilt === null ? this.unedited : this.record, b = s && bodyOf(s, id); return b ? poleOf(s!, typeof tilt === 'number' ? { ...b, tilt: tilt * Math.PI / 180 } : b) as V3 : null; }
  /** Whether the clock can go slower or faster than it does. */
  paces(d: number) { return RATES[this.rate + d] !== undefined; }
  sphereName(id: string) { return this.called(id); }
  /** Whether a ball stands before a place. */
  behind(id: string, q: V3): boolean { const b = this.sphere(id); if (!b) return false; const eye = this.here().offset as V3, way = unit(add(q, eye, -1)), to = add(b.position, eye, -1), along = dot(to, way); return along > 0 && len(add(q, eye, -1)) > along && len(add(to, way, -along)) < b.radiusM; }
  /** The crest of the galaxy's strongest arm, from its foot outwards: distance in scale lengths and angle. */
  arm(): { way: [r: number, angle: number][] } | null {
    const ctx = this.session.renderer.structure ?? null, p = this.session.params; if (this.system || !ctx?.arms?.length || p.arms < .5 || p.mergerActive) return null;
    const k = ctx.arms.reduce((b, a, i) => a.amp > ctx.arms[b]!.amp ? i : b, 0), from = Math.max(.9, 1.15 * p.barLen * (p.bar > .35 ? 1 : 0)); return { way: Array.from({ length: 33 }, (_, i) => { const r = from + (2.5 - from) * i / 32; return [r, spiralArmAngleAtR(ctx, k, r)]; }) };
  }
  /** Where water would neither freeze nor boil on this planet: the inner and the outer edge, and its way round, as places. */
  mild(id: string): { way: V3[]; edges: V3[][] } | null {
    const b = this.record && bodyOf(this.record, id), o = this.systemMap()?.orbits.find(x => x.id === id), c = b?.about && this.host.ball(b.about); if (!b || b.kind !== 'planet' || !o || !c || !(b.warmth > 0)) return null;
    const at = (k: number) => o.points.map(p => add(c.position, add(p, c.position, -1), k)); return { way: o.points, edges: [(b.warmth / 373.15) ** 2, (b.warmth / 273.15) ** 2].map(at) };
  }
  valuesBefore(id: string): BodyValue[] { const s = this.unedited; return s ? values(s, id) : []; }
  /** Puts the whole system back as its seed gave it. */
  undoEdits() { this.showBefore(false); this.history.edit(() => this.host.edit(Object.fromEntries(Object.keys(this.edits).map(k => [k, undefined])))); this.changed(); }
  valuesOf(id: string): BodyValue[] { return this.record ? values(this.record, id) : []; }
  /** Sets one as the record holds it, or takes the change back. */
  /** Several at once, as one step of undo. */
  setAll(edits: Record<string, number | string | undefined>) { this.showBefore(false); this.history.edit(() => this.host.edit(edits)); this.changed(); }
  /** The map of another record of this system, on the same axes. */
  mapOf(s: StarSystem) { return this.host.map(s); }
  setRaw(path: string, v: number | string | undefined) { this.showBefore(false); this.history.edit(() => this.host.edit({ [path]: v })); this.changed(); }
  /** Sets one of them, in the unit shown; undefined puts back what the seed gave. */
  setValue(v: BodyValue, to: number | string | undefined, again = false) { this.showBefore(false);
    const go = () => this.host.edit({ [v.path]: typeof to === 'number' ? Math.min(v.range![1], Math.max(v.range![0], to)) * v.scale : to });
    if (again) go(); else this.history.edit(go);
    const own = /^([^.]+)\.name$/.exec(v.path), star = this.surroundings().star; if (own && star) this.own.set(this.galaxy(), star, own[1]!, String(to ?? ''));
    if (this.about && !this.sphere(this.about.id)) this.about = null;
    this.changed();
  }
  get edits() { return this.host?.saved?.edits ?? {}; }
  /** Orbits, belts and names for whoever draws a map. */
  systemMap() { return this.host?.map() ?? null; }
  private scenePose(): Pose { if (this.session.camera.mode !== 'fly') enterFlyFromOrbit(this.session.camera); return { at: [...cameraEye(this.session.camera)] as V3, rows: this.rows() }; }
  private leave() {
    const n = this.nearest();
    if (!n) return;
    const unitM = this.metres(this.frames.scene), out = unit([.35, -.6, .75] as V3), centre = convert({ frame: this.frames.scene, cell: [0, 0, 0], offset: [0, 0, 0] }, this.stage).offset as V3;
    const at = add(centre, out, this.fit(3 * unitM));
    this.fly({ at, rows: facing(add(centre, at, -1), [0, 0, 1]) }, { centre: n.position, radius: n.radiusM }, 'Galaxy', () => { this.noSystem(); this.session.camera.freeZeroGFly = false; this.session.setCameraMode('orbit'); });
  }
  /** What the search for a view here depends on: the place below, its relief, and the suns' ways over a day. Null away from ground. */
  /** `aim`: near there and not near the eye, its way on the ground's axes, and within how many m; at the hour the clock says. */
  standJob(fixed = false, most = 3, aim?: { way: V3; reachM: number }): StandJob | null {
    const near = this.near(), s = near?.s ?? (aim && this.sphere(this.world)), solid = s && this.solid(s.id); if (!s || !solid || !near && !aim) return null;
    const f = this.stage, on = (v: V3) => unit(convertVector(v, f, solid.ground) as V3), pole = on(s.spin?.pole ?? [0, 0, 1]), turn = s.spin?.periodS ?? Infinity, body = this.record && bodyOf(this.record, s.id), year = body?.orbit ? periodOf(this.record!, s.id) : Infinity;
    // From noon to noon: a world that shows its star one face has no day. The ground's axes stand still and the suns go round the pole the other way.
    const rate = 1 / turn - 1 / year, dayS = Math.abs(rate) * 1e9 < 1e-3 ? Infinity : Math.abs(1 / rate), n = Number.isFinite(dayS) ? 192 : 0, suns = this.system!.spheres.filter(x => x.albedo === undefined).map(x => { const d = add(x.position, s.position, -1); return { way: on(d), light: x.radiusM ** 2 * x.temperatureK ** 4 / dot(d, d) }; }).sort((a, b) => b.light - a.light).slice(0, 2);
    const reachM = Math.min(aim?.reachM ?? 12e3, .02 * s.radiusM), from = aim?.way ?? on(near!.up);
    // Ground that only the page's makers know, at the cost of a minute and much memory each: read from the pages that have come.
    const relief = s.land && inWorker(s.land) && solid.height ? reliefAbout(from, pole, s.radiusM, solid.height, reachM) : undefined;
    return { ...relief ? { relief } : {}, land: s.land ?? null, near: from, reachM, pole, radiusM: s.radiusM, dayS, air: s.air ? .15 : .02, half: Math.atan(this.view().height / 2 / this.focal()), seed: 1, fixed, most, ...aim && { now: true }, lifts: aim || near!.height < 10 ? [EYES] : [EYES, 60, Math.min(Math.max(near!.height, 150), 2000)], lights: suns.map(x => x.light / suns[0]!.light), ways: suns.map(x => Array.from({ length: n + 1 }, (_, i) => turned(x.way, pole, Math.sign(rate) * 2 * Math.PI * i / Math.max(n, 1)))) };
  }
  /** Good places to stand near here, each with its hour, best first. Worked out beside the frame. */
  views(fixed = false, most = 3): Promise<Stand[]> { return this.searched(this.standJob(fixed, most)); }
  private async searched(job: StandJob | null): Promise<Stand[]> {
    if (!job) return [];
    if (typeof Worker === 'undefined') return answer(job);
    const w = new Worker(new URL('../photometric/body/arrive-worker.ts', import.meta.url), { type: 'module' });
    try { return await new Promise<Stand[]>((ok, no) => { w.onmessage = (e: MessageEvent<Stand[]>) => ok(e.data); w.onerror = e => no(new Error(e.message || 'The search for a view stopped')); const map = job.land && mapNote(job.land, job.radiusM); if (map) w.postMessage(map); w.postMessage(job); }); } finally { w.terminate(); }
  }
  /** Goes to one of them. The clock is everybody's: it is only set to the stand's hour when that is asked for. */
  see(v: Stand, atItsHour = false) {
    const near = this.near(), s = near?.s, solid = s && this.solid(s.id); if (!s || !solid) return;
    const pole = unit(convertVector(s.spin?.pole ?? [0, 0, 1], this.stage, solid.ground) as V3), look = gazeOf(v, pole); if (atItsHour) this.setMoment(this.session.clock.now + steps(v.wait));
    const now = this.solid(s.id)!, up = unit(convertVector(v.place, now.ground, this.stage) as V3), stands = Math.max(now.height?.(v.place) ?? 0, s.planet && wet(s.planet) ? 0 : -Infinity), ball = this.sphere(s.id)!;
    this.fly({ at: add(ball.position, up, ball.radiusM + stands + v.high), rows: facing(unit(convertVector(look, now.ground, this.stage) as V3), up) }, { centre: ball.position, radius: ball.radiusM + stands }, 'View', () => { this.walking = v.high < 10; }, v.high);
  }
  /** The nearest ball has ground to come down to, from however far. A ball of gas has none. */
  get landable() { const s = this.nearest(), b = s && this.record && bodyOf(this.record, s.id); return !!s && s.albedo !== undefined && !s.planet?.giant && !(b && ofGas(b)) && !!this.solid(s.id); }
  /** The ball that a landing is for: the one below, else the one that one is at, else the system's own world. */
  private get groundOf(): Sphere | undefined { return this.near()?.s ?? (this.landable ? this.nearest()! : this.sphere(this.world)); }
  /**
   * Comes down as a visitor does: near where they aimed, to a place with a view, looking to the side that the light makes best at the hour the clock says (body/arrive.ts). Another hour is offered in the list of
   * views, never taken. The way down begins at once and is steered to the place when the chooser names it, which it waits for up high, `wait` ms at most. Where no such place is known by then, straight down.
   * Places with a camera of their own are not asked here: they open by name.
   */
  async landWell(lat?: number, lon?: number, wait = SEARCH_MS): Promise<void> {
    if (!this.system) this.go('world');
    const s = this.groundOf, solid = s && this.solid(s.id); if (!s || !solid) return;
    this.land(lat, lon); if (this.landing) { this.well = wait; return; }
    const t = this.trip; if (!t) return;
    const a = (lat ?? 0) * Math.PI / 180, o = (lon ?? 0) * Math.PI / 180, aimed = lat !== undefined && lon !== undefined, way = aimed ? [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)] as V3 : unit(convertVector(unit(add(t.way.at(1).at, s.position, -1)), this.stage, solid.ground) as V3);
    const reachM = aimed ? 1000 : 4000, job = this.standJob(false, 1, { way, reachM }); if (!job) return;
    const over = (u: number) => len(add(t.way.at(u).at, this.sphere(s.id)!.position, -1)) - s.radiusM - t.stands!; let high = EARLY; while (high < 1 && over(high + .01) > reachM / 2) high += .01;
    t.asks = { u: high, left: wait / 1000 };
    const found = await this.searched(job).catch(() => []);
    // Whoever has stopped or gone elsewhere meanwhile is left alone.
    if (this.trip !== t) return; t.asks = undefined; if (found[0]) this.steer(t, s.id, found[0]);
  }
  /** Turns a way down towards the place that was found. One that begins low has waited where it began and goes there as to any view; one that is too low by now goes on. */
  private steer(t: Trip, id: string, v: Stand): void {
    const s = this.sphere(id), solid = this.solid(id); if (!s || !solid || t.stands === undefined) return;
    const { up, rows } = this.poseOf(v, s), ball = { centre: s.position as V3, radius: s.radiusM + t.stands }, off = Math.acos(Math.min(1, dot(up, unit(add(t.way.at(1).at, ball.centre, -1))))) * s.radiusM, high = len(add(t.way.at(t.u).at, ball.centre, -1)) - ball.radius;
    if (off <= 3 * high) t.way = steered(t.way, t.u, ball, { up, rows }); else if (t.u <= EARLY) this.see(v);
  }
  /** Upright and gaze of a stand, on the stage's axes at this moment. */
  private poseOf(v: Stand, s: Sphere): { up: V3; rows: Rows } {
    const { ground } = this.solid(s.id)!, on = (w: V3) => unit(convertVector(w, ground, this.stage) as V3), pole = unit(convertVector(s.spin?.pole ?? [0, 0, 1], this.stage, ground) as V3), up = on(v.place); return { up, rows: facing(on(gazeOf(v, pole)), up) };
  }
  /** A landing that waits for its ground asks the chooser then, for so many ms at most; 0: it goes straight down. */ private well = 0;
  /** Down to the ground below, or at `lat`, `lon` of the world. From far off: of the ball one is at. */
  land(lat?: number, lon?: number, height = EYES) {
    if (!this.system) this.go('world');
    const near = this.near(), s = this.groundOf!, solid = this.solid(s.id), f = this.stage;
    if (!solid) return;
    if (solid.waits && height < 3e4) { this.land(lat, lon, 3e4); this.landing = [lat, lon, height]; return; }
    const sun = unit(add(this.sunOf(s.position).position, s.position, -1));
    let up: V3;
    if (lat !== undefined && lon !== undefined) { const a = lat * Math.PI / 180, o = lon * Math.PI / 180; up = unit(convertVector([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)], solid.ground, f) as V3); }
    else if (near) up = near.up;
    else { const side = unit(cross([0, 0, 1], sun)); up = unit(add(add([0, 0, 0], sun, Math.sin(.4)), side, Math.cos(.4))); }
    const inGround = unit(convertVector(up, f, solid.ground) as V3), stands = this.stands(s, inGround);
    // Not into the sun, but past it: long shadows.
    const flat = add(sun, up, -dot(sun, up)), ahead = len(flat) > .05 ? turned(unit(flat), up, 1.1) : unit(cross(up, [0, 0, 1]));
    this.fly({ at: add(s.position, up, s.radiusM + stands + height), rows: facing(add(ahead, up, -.06), up) }, { centre: s.position, radius: s.radiusM + stands }, 'Ground', () => { this.walking = height < 10; }, height);
    this.trip!.stands = stands;
  }
  /** Where to land as soon as the heights there are known: until then one comes down to 30 km. */
  private landing: [lat: number | undefined, lon: number | undefined, height: number] | null = null;
  walk() {
    const n = this.near();
    if (!n || n.height > 4) { void this.landWell(); return; }
    this.about = null; this.walking = true;
    this.changed();
  }
  /** A drag or a stick, in radians for flying and in points of the picture for orbiting. */
  look(dx: number, dy: number, pan = false) {
    if (this.trip) return;
    const c = this.session.camera;
    if (!this.system && (c.mode ?? 'orbit') === 'orbit') { if (pan) { const v = this.view(); panOrbitScreenDelta(v, dx, dy); c.panGal = v.panGal; } else orbitDragScreenDelta(c, dx, dy); this.session.markDirty(); return; }
    if (this.system && this.about && pan && this.smallHere()) return this.turnAbout(0, 0, 1, -dx / c.width, -dy / c.width);
    if (this.system && (this.about || this.mapped)) return this.turnAbout(-dx * .006, -dy * .006, 1);
    if (this.system) {
      const near = this.near(), r = this.rows(), k = .0024, up: V3 = near ? near.up : [-r[1][0], -r[1][1], -r[1][2]];
      // The scene's axes are left-handed: to the right is the other way round.
      let rows = r.map(v => turned(v, up, dx * k * this.hand(r))) as Rows;
      rows = rows.map(v => turned(v, rows[0], dy * k * this.hand(r))) as Rows;
      if (near && Math.abs(dot(rows[2], up)) < .995) rows = this.upright(rows, up, this.walking ? 1 : .15);
      const p = this.here(); this.put({ at: p.offset as V3, rows });
      return;
    }
    this.yaw += dx * .0024; this.pitch += dy * .0024;
    this.session.markDirty();
  }
  private hand(r: Rows) { return dot(cross(r[0], r[1]), r[2]) > 0 ? 1 : -1; }
  private upright(r: Rows, up: V3, share: number): Rows {
    const level = facing([-r[2][0], -r[2][1], -r[2][2]], up), right = unit(add(r[0], add(level[0], r[0], -1), share));
    return facing([-r[2][0], -r[2][1], -r[2][2]], unit(cross(right, r[2])));
  }
  private yaw = 0;
  private pitch = 0;
  private turnAbout(yaw: number, pitch: number, zoom: number, right = 0, down = 0) {
    const t = this.smallHere(); if (t) { this.putSmall(moved(t, yaw, pitch, zoom, right, down), t); return; }
    if (this.mapped && this.system) return this.moveMap(yaw, pitch, zoom);
    const b = this.about && this.sphere(this.about.id);
    if (!b) return;
    this.put(round(this.pose(), b.position, yaw, pitch, zoom, b.radiusM * 1.001, b.radiusM * .002));
  }
  private glide = 0;
  private cursor: [number, number] = [0, 0];
  /** Nearer (above 0) or farther, in shares of the distance. */
  approach(by: number, at?: [number, number]) {
    if (this.trip) return;
    const c = this.session.camera;
    if (this.mode === 'orbit') { this.glide += by; this.cursor = at ?? [c.width / 2, c.height / 2]; this.session.markDirty(); }
    else { c.flySpeed = Number(Math.min(50, Math.max(.001, (c.flySpeed ?? 1.8) * Math.exp(by))).toPrecision(4)); this.onChange(); }
  }
  /** Lens: longer above 0. */
  zoom(by: number) { this.lens(by); this.changed(); }
  private lens(by: number) {
    const { camera, obs } = this.session, lens = optics(camera, obs);
    if (lens.adjustable) setFocalLength(camera, obs, lens.resolve(lens.focal * Math.exp(by)));
    else camera.digitalZoom = Math.min(4096, Math.max(1, (camera.digitalZoom ?? 1) * Math.exp(by)));
  }
  /** Flies to what is under a point of the picture. */
  goTo(px: number, py: number) {
    if (this.system) {
      const c = this.session.camera, hit = this.targets().find(t => t.at && Math.hypot(t.at[0] - px, t.at[1] - py) < Math.max(18, this.size(t.id) * c.height));
      if (hit) { this.go(hit.id); return; }
      // The ground a few steps off: down into its sand.
      const near = this.near(), at = near && near.height < REACH_M && !this.smallHere() ? this.pick(px, py) : null;
      if (at && len(add(at, this.here().offset as V3, -1)) < REACH_M) this.goSand(at);
      return;
    }
    const star = this.session.camera.mode === 'fly' ? this.starAt(px, py) : null;
    if (star) return this.goStar(star);
    // A galaxy of the sky, when the sky is the catalogue: the flight is the universe's own (session/universe.ts).
    const far = this.session.universe?.pick(px, py);
    if (far) { this.sail(far.where.galaxy); return; }
    startGoToPoint3D(this.session.camera, screenPointToGalaxyTarget3D(this.view(), px, py, this.session.renderer.getStructureAnchors()));
    this.changed();
  }
  /** A double click: turn about what is there and come nearer, or fly to it. */
  centre(px: number, py: number) {
    const c = this.session.camera;
    if (this.system || c.mode === 'fly' || this.session.universe?.pick(px, py)) return this.goTo(px, py);
    c.panGal = screenPointToGalaxyTarget3D(this.view(), px, py, this.session.renderer.getStructureAnchors());
    this.approach(.5);
    this.changed();
  }
  /** What stands in the sky under a point, in words; null without the catalogue or where nothing is. */
  skyAt(px: number, py: number): string | null {
    const f = this.system ? null : this.session.universe?.pick(px, py);
    return f ? `${f.kind[0]!.toUpperCase()}${f.kind.slice(1)}, ${say.length(f.distance * 1e6 * M_PER_PC)}` : null;
  }
  goPoint(at: V3) { this.home = null; if (!this.system) { startGoToPoint3D(this.session.camera, at); this.changed(); } }
  /** Radius of a ball in the picture, over its height. */
  size(id: string) { const b = this.sphere(id)!, p = this.project(b.position); return p ? b.radiusM / p[2] * cameraFocalPx(this.view()) / this.view().height : 0; }
  level() {
    const c = this.session.camera, near = this.system && this.near();
    if (near) this.put({ ...this.pose(), rows: this.upright(this.rows(), near.up, 1) });
    else if (c.mode === 'fly') { const r = this.rows(); c.flyQuat = mat3ToQuat(facing([-r[2][0], -r[2][1], -r[2][2]], [0, 0, 1]).flat()); c.flyBankRad = 0; }
    else c.paDeg = 0;
    this.changed();
  }
  /** Whoever is on foot (engine/solid): the ground as it is drawn, the sea, and what stands about stop and bear them. */
  private feet: Feet | null = null;
  private feetOn(s: Sphere, ground: Frame): Feet {
    if (this.feet?.name === ground.id) return this.feet;
    const height = (d: V3) => { const x = this.sphere(s.id), p = x?.land ? drawnOf(x.land, s.radiusM, d) : null; return p ? p.high : this.solid(s.id)?.height?.(d) ?? 0; };
    // Without a weight of its own: a ball of rock, 3300 kg/m3.
    return this.feet = new Feet(ground.id, { radiusM: s.radiusM, gravity: s.gravity ?? 9.2e-7 * s.radiusM, height, ...s.planet && wet(s.planet) && { sea: true, waves: () => this.session.renderer.waveM }, version: () => heldCount }, EYES);
  }
  /** One step on foot, or a part of one that is only looked at. */
  private walkOn(dt: number, v: Move) {
    const n = this.near();
    if (!n) { this.walking = false; return; }
    const { ground, waits } = this.solid(n.s.id)!; if (waits) return;
    const r = this.rows(), on = (a: V3) => convertVector(a, this.stage, ground) as V3, eye = this.here(ground).offset as V3, feet = this.feetOn(n.s, ground);
    const to = feet.go(eye, on([-r[2][0], -r[2][1], -r[2][2]]), on(r[0]), v, this.session.renderer.solids?.about(ground.id, eye, this.metres(ground), this.session.clock.now) ?? BARE, dt * STEPS);
    this.stride = feet.speed > .05 ? feet.speed : 0;
    if (!to) return;
    // On the ground's own axes: a world of a far companion is so far from the middle of its system that a step there is less than the last digit.
    this.put({ at: to, rows: this.upright(r, unit(convertVector(to, ground, this.stage) as V3), 1) }, ground);
  }
  // ---------------------------------------------------------------- moving

  /** Since when a shader of this system is being compiled, ms; 0: none is. */
  private compiles = 0; private saidSo = false;
  /** It takes long enough to be said. */
  get preparing(): boolean { return this.compiles > 0 && performance.now() - this.compiles > 600; }
  /** Somebody goes to a place from outside, by whatever way: the menu ends. */ entering?: () => void;
  /** Behind the menu the view turns slowly by itself, and nobody's hand is on it. */
  private left: { camera: RendererSession['camera']; walking: boolean; about: Engine['about'] } | null = null;
  /** For who wants no motion: the view stands. */ still = false;
  get adrift() { return !!this.left; }
  /** The camera one comes back to; for tests. */ left_() { return this.left?.camera; }
  drift(on: boolean) { if (on === this.adrift) return; this.left = on ? { camera: structuredClone(this.session.camera), walking: this.walking, about: this.about } : null; if (on) { this.halt(); this.session.markDirty(); } }
  /** From where the view has drifted to where one left it, to the last digit. */
  comeBack() {
    const l = this.left; if (!l) return; this.left = null; const c = this.session.camera, here = this.pose(), { width, height } = c;
    for (const k of Object.keys(c)) Reflect.deleteProperty(c, k); Object.assign(c, l.camera, { width, height }); this.walking = l.walking; this.about = l.about; this.glide = 0;
    this.flyBack(here, this.name()); this.session.markDirty(); this.changed();
  }
  /** One frame of what goes by itself: a trip, the clock, what is still being made. */
  pass(dt: number): void {
    this.bench(); this.track(); this.keepMap();
    this.session.keepLight = this.mapped && this.mapStep === 3 && !this.trip;
    this.session.renderer.glareMost = this.mapped ? MAP_GLARE : 0;
    const making = !!this.session.lastTelemetry?.preparing;
    this.compiles = making ? this.compiles || performance.now() : 0; if (this.saidSo !== this.preparing) { this.saidSo = this.preparing; this.onChange(); }
    if (this.arriving) this.arrive();
    if (this.toJet) this.besideJet();
    if (this.toRegion) this.besideRegion(this.toRegion);
    if (this.landing && !this.trip && !this.solid(this.groundOf?.id ?? '')?.waits) { const at = this.landing, well = this.well; this.landing = null; this.well = 0; if (well) void this.landWell(at[0], at[1], well); else this.land(...at); }
    const t = this.trip;
    if (t) {
      if (t.ride) { this.riding(t, t.ride, dt); return; }
      // The map opens within that time by the clock on the wall, however long a picture takes.
      if (t.seen !== undefined) { const now = performance.now(); dt = Math.max(dt, (now - t.seen) / 1000); t.seen = now; t.pace = 1; }
      const was = t.way.at(t.u);
      // It slows down towards the height at which it waits for the chooser, and picks up again.
      const asks = t.asks; if (asks && (asks.left -= dt) <= 0) t.asks = undefined; const pace = t.asks ? Math.min(1, Math.max(0, (t.asks.u - t.u) / .1)) : 1; t.pace = Math.min(pace, 1 - (1 - (t.pace ?? 1)) * Math.exp(-dt / .3));
      t.u = Math.min(1, t.u + t.pace * dt / t.way.seconds);
      // A landing alone may still have to wait at its end for the ground; other flights go where they were sent.
      const p = t.u < 1 || t.stands !== undefined ? this.clear(t.way.at(t.u), t, dt) : t.way.at(1);
      t.speed = len(add(p.at, was.at, -1)) * this.metres(t.frame) / dt;
      this.put(p, t.frame);
      // Not there before the ground it stands on is.
      if (t.u >= 1 && (t.stands === undefined || (t.raised ?? 0) < 1 || t.fine && t.raised! < 3)) { this.trip = null; t.end?.(); this.changed(); }
      return;
    }
    if (this.playing && this.system) this.setMoment(this.session.clock.now + steps(dt * RATES[this.rate]!));
    // One degree a second about a thing, and no more than that looking round.
    if (this.left && !this.still) this.step({ ...STILL, ...(this.mode === 'orbit' ? { right: .018 } : { turn: [4 * dt, 0] }) }, dt);
  }
  /** What the hands gave the flight in this frame. */ given: FlyInputState = NO_FLY_INPUT;
  /** One step of the hands (controls/pilot.ts). `trial`: a part of one, which is only drawn and then taken back. */
  step(v: Move, dt: number, trial = false): void {
    const held = Math.abs(v.forward) + Math.abs(v.right) + Math.abs(v.up) + Math.abs(v.roll) > 1e-4, s = this.session;
    if (!trial) this.goOn(dt);
    if (this.trip) { if (!held || this.mapped || trial) return; this.halt(); }
    this.eyes(v, dt, trial);
    if (v.turn[0] || v.turn[1]) this.look(v.turn[0], v.turn[1]);
    if (v.pan[0] || v.pan[1]) this.look(v.pan[0], v.pan[1], true);
    if (v.near && (!trial || this.mode === 'orbit')) this.approach(v.near, v.at && [v.at[0], v.at[1]]);
    if (v.zoom) { this.lens(v.zoom); if (trial) s.markDirty(); else this.changed(); }
    if (this.walking) return this.walkOn(dt, v);
    if (this.mode === 'orbit') return this.turnRound(dt, v, held);
    this.glide = 0;
    if (this.system && v.roll) { const r = this.rows(), a = v.roll * 1.2 * dt * this.hand(r); this.put({ ...this.pose(), rows: r.map(x => turned(x, r[2], -a)) as Rows }); }
    const pace = v.fast ? 4 : 1; let out = { forward: v.forward * pace, right: v.right * pace, up: v.up * pace, roll: this.system ? 0 : v.roll, yawDeltaRad: this.yaw, pitchDeltaRad: this.pitch };
    this.yaw = this.pitch = 0;
    if (this.glance && (out.forward || out.right || out.up)) out = this.aside(out);
    if (held && !trial) this.given = out;
    s.fly(dt, out, held ? pace : 1);
  }
  private turnRound(dt: number, v: Move, held: boolean) {
    const c = this.session.camera, pace = v.fast ? 4 : 1;
    if (this.system) { if (held) this.turnAbout(-v.right * dt * pace, v.up * dt * pace, Math.exp(-v.forward * dt * 1.4 * pace)); }
    else if (held) { orbitDragScreenDelta(c, -v.right * 260 * dt * pace, v.up * 260 * dt * pace); c.paDeg += v.roll * 60 * dt; this.glide += v.forward * dt * 1.4 * pace; this.session.markDirty(); }
    if (!this.glide) return;
    const rest = Math.abs(this.glide) < 5e-4 ? 0 : this.glide * Math.exp(-dt / .085), now = this.glide - rest;
    this.glide = rest;
    if (this.system) this.turnAbout(0, 0, Math.exp(-now));
    else {
      const w = this.view(), before = c.orbitDistance;
      zoomOrbitAtScreenPoint(w, Math.exp(now), ...this.cursor, this.session.renderer.getStructureAnchors());
      if (w !== c) { c.panGal = w.panGal; if (before && w.orbitDistance) c.zoom *= before / w.orbitDistance; c.orbitDistance = w.orbitDistance; }
    }
    this.session.markDirty();
  }
  /** While the eyes look about, the way stays the one from before: `quat`, in the axes of `frame`. `back`: steps since they were let go. */
  private glance: { quat: Quat; frame: string; back?: number; from?: Quat } | null = null;
  private eyes(v: Move, dt: number, trial: boolean) {
    const c = this.session.camera;
    if (this.mode !== 'fly' || !c.flyQuat || c.goToFlight) { this.glance = null; return; }
    const frame = c.place?.at.frame.id ?? '';
    if (this.glance && this.glance.frame !== frame) this.glance = null;
    if (v.glance) { if (this.glance) { delete this.glance.back; delete this.glance.from; } else this.glance = { quat: [...c.flyQuat], frame }; return; }
    const g = this.glance; if (!g) return;
    if (g.back === undefined) { if (trial) return; g.back = 0; g.from = [...c.flyQuat]; }
    // They go back to the way by themselves, unless a hand turns them.
    if (v.turn[0] || v.turn[1]) { this.glance = null; return; }
    const k = Math.min(1, (g.back += dt * STEPS) / HOME);
    c.flyQuat = k === 1 ? [...g.quat] : mixed(g.from!, g.quat, k * k * (3 - 2 * k)); if (k === 1) this.glance = null;
    this.session.markDirty();
  }
  /** The push along the old way, told in the axes of the eyes, which turn first. */
  private aside(i: FlyInputState): FlyInputState {
    const c = this.session.camera;
    if (i.yawDeltaRad || i.pitchDeltaRad) { const speed = c.flyVel; c.flyVel = [0, 0, 0]; stepFlyCamera(c, { ...NO_FLY_INPUT, yawDeltaRad: i.yawDeltaRad, pitchDeltaRad: i.pitchDeltaRad }, 0); c.flyVel = speed; this.session.markDirty(); }
    const o = cameraRotationMatrix({ ...c, flyQuat: this.glance!.quat }), n = cameraRotationMatrix(c), w = [0, 1, 2].map(k => i.right * o[k]! - i.up * o[3 + k]! - i.forward * o[6 + k]!), on = (r: number) => w[0]! * n[r]! + w[1]! * n[r + 1]! + w[2]! * n[r + 2]!;
    return { forward: -on(6), right: on(0), up: -on(3), roll: i.roll, yawDeltaRad: 0, pitchDeltaRad: 0 };
  }
  /** What a step changes beside the camera; called, it puts that back. */
  beside(): () => void {
    const { glide, yaw, pitch, stride, walking, about, cursor } = this, g = this.glance && { ...this.glance }, o = this.session.obs, lens = o.focalLengthM, foot = this.feet?.noted();
    return () => { foot?.(); Object.assign(this, { glide, yaw, pitch, stride, walking, about, cursor }); this.glance = g; if (o.focalLengthM !== lens) { if (lens === undefined) delete o.focalLengthM; else o.focalLengthM = lens; } };
  }

  // ---------------------------------------------------------------- flights flown again

  /** The flight one is on, and one that is flown again (controls/track.ts). */
  private flight: { key: string; of: Recorder; idle: number } | null = null; again: Replay | null = null;
  private noted(): Noted {
    const s = this.session, c = s.camera as unknown as Record<string, unknown>, p = s.camera.mode === 'fly' ? s.camera.place?.at : undefined, view: Record<string, unknown> = {};
    for (const k of cameraFields) { const v = c[k]; if (v !== undefined && k !== 'width' && k !== 'height') view[k] = v && typeof v === 'object' ? structuredClone(v) : v; }
    return { view, own: { walking: this.walking, about: this.about?.id ?? null, glide: this.glide, glance: this.glance && { ...this.glance }, ...p ? { place: { frame: p.frame.id, cell: [...p.cell], offset: [...p.offset] } } : {} }, moment: this.system ? String(s.clock.now) : '0', rate: this.playing && this.system && !this.trip ? RATES[this.rate]! : 0 };
  }
  private get standing() { return [this.session.paramsEpoch, this.session.activeScenario.id, this.universe, this.system?.frame.id ?? ''].join('/'); }
  /** A step of the hands, kept: what stands still for a second is left out. */
  flown(v: Move, dt: number): void {
    const key = this.standing, still = !moves(v) && !this.moving; let f = this.flight;
    if (this.mapped) { this.step(v, dt); return; }
    if (f && f.key !== key) f = this.flight = null;
    if (still && (!f || f.idle >= STEPS)) { this.step(v, dt); return; }
    const now = this.noted(); f ??= this.flight = { key, of: new Recorder(this.saved() as unknown as Record<string, unknown>, now, (a, b) => seconds(moment(BigInt(b) - BigInt(a)))), idle: 0 };
    f.idle = still ? f.idle + 1 : 0; f.of.before(now); this.step(v, dt); f.of.after(v, this.noted());
  }
  /** The last flight, if there is one to fly again. */
  get lastFlight(): Track | null { const t = this.flight?.of.track; return t && !quiet(t) ? t : null; }
  /** Flies it again from its beginning. False: its scene cannot be opened. */
  flyAgain(t: Track): boolean {
    if (this.mapped) this.closeMap(); this.halt();
    if (this.flight?.of.track !== t || this.flight.key !== this.standing) { if (!this.restore(t.scene as unknown as SavedView)) return false; }
    this.playing = false; this.flight = null; this.again = new Replay(t, m => this.toMark(m)); this.changed(); return true;
  }
  private toMark(m: Mark) {
    const s = this.session, c = s.camera as unknown as Record<string, unknown>, o = m.own, from = m.view, p = o.place as { frame: string; cell: V3; offset: V3 } | undefined;
    if (this.system && m.moment !== '0') this.setMoment(BigInt(m.moment));
    for (const k of cameraFields) if (k !== 'width' && k !== 'height') { if (from[k] === undefined) Reflect.deleteProperty(c, k); else c[k] = structuredClone(from[k]); }
    const frame = p && this.frames.known.find(f => f.id === p.frame); if (frame) s.camera.place = { at: { frame, cell: [...p.cell], offset: [...p.offset] }, flyPos: [...s.camera.flyPos!] }; else delete s.camera.place;
    this.walking = o.walking === true; this.about = typeof o.about === 'string' && this.sphere(o.about) ? { id: o.about } : null; this.glide = Number(o.glide) || 0; this.glance = o.glance ? { ...o.glance as NonNullable<Engine['glance']> } : null;
    const r = RATES.indexOf(m.rate as 1); this.playing = r >= 0; if (r >= 0) this.rate = r; s.markDirty();
  }
  /** Something moves by itself and the interface must follow it. */
  get moving() { return !!this.trip || !!this.again || !!this.glance || this.playing || this.session.timelinePlaying || !!this.session.camera.goToFlight || len((this.session.camera.flyVel ?? [0, 0, 0]) as V3) > 0 || this.glide !== 0; }

  // ---------------------------------------------------------------- the map

  /** The steps the arrows go by. */
  mapSteps(): Step[] { return this.system ? this.stops().map(s => s.step) : [3]; }
  mapStep: Step = 0;
  /** The step after this one, out or in. */
  nextStep(d: 1 | -1): Step | undefined { const all = this.mapSteps(); return all[all.indexOf(this.mapStep) + d]; }
  /** How far the eye is from what the map is of, m. */
  private mapFar = 0; /** A hand has turned it: it keeps that stand. */ private mapTurned = false;
  /** What the map is of: the world, or the galaxy. The star system has its names in it. */
  mapName(): string { if (!this.system) return this.name(); return this.mapStep === 3 ? this.made ?? sceneName(this.session.activeScenario) : this.mapStep >= 1 ? STEP_NAMES[this.mapStep] : this.called(this.standsBy().id); }
  /** The steps with their middles and how far off each fills the picture. */
  private stops(): Stop[] {
    const w = this.standsBy(), own = this.record && this.host.around(w.id), mid = this.mapMiddle(), moons = (this.systemMap()?.orbits ?? []).filter(o => o.kind === 'moon' && o.about === w.id), reach = Math.max(0, ...moons.map(o => Math.max(...o.points.map(p => len(add(p, w.position, -1))))));
    const scene = this.frames.scene, whole = convert({ frame: scene, cell: [0, 0, 0], offset: [0, 0, 0] }, this.stage).offset as V3;
    // Over a world from above where one is, north up; its moons go round over the equator, so they are seen from above that; then from above the plane that the planets keep to, or over the built-in suns as before.
    const solid = this.solid(w.id), up = solid ? unit(convertVector([0, 0, 1], solid.ground, this.stage) as V3) : [0, 0, 1] as V3, over = unit(add(this.home ? this.homeAt() : this.here().offset as V3, w.position, -1)), pole: V3 = own ? this.host.pole : [0, 0, 1], stand = (dir: V3, up: V3) => facing([-dir[0], -dir[1], -dir[2]], up).map(r => [...r]) as Rows;
    const side = add(over, up, -dot(over, up)), high = unit(add(len(side) > 1e-6 ? unit(side) : this.flatOfSystem()[0], up, 1.1)), above = own ? unit(add(pole, unit(cross(pole, Math.abs(pole[0]) < .8 ? [1, 0, 0] : [0, 1, 0])), .7)) : unit([.25, -.55, .8] as V3), system = stand(above, pole);
    const all: Stop[] = [{ step: 0, centre: w.position, far: this.fit(this.wide(w)), rows: stand(over, up) }, ...reach > this.wide(w) ? [{ step: .5 as const, centre: w.position, far: this.fit(reach, .9), rows: stand(high, up) }] : [], { step: 1, centre: mid, far: this.fit(own ? own.reach : 1.1 * len(w.position), .9), rows: system }, { step: 2, centre: mid, far: this.fit(NEAR_LY * LY, .9), rows: system }, { step: 3, centre: whole, far: this.fit(3 * this.metres(scene)), rows: stand(unit([0, -.48, .88]), [0, 0, 1]) }];
    // Each lies farther out than the one before.
    return all.filter((s, i) => all.slice(0, i).every(b => b.far < s.far));
  }
  /** The wheel, a pinch and a drag on the map: nearer and farther without a stop, and about what is in the middle. */
  private moveMap(yaw: number, pitch: number, zoom: number) {
    const stops = this.stops(), far = heldFar(stops, (this.mapFar || len(add(this.here().offset as V3, middleAt(stops, stops[0]!.far), -1))) * zoom), own = this.mapTurned ||= !!(yaw || pitch), rows = own ? round({ at: [0, 0, 0], rows: this.rows() }, [0, 0, 1], yaw, pitch).rows : standAt(stops, far);
    this.mapFar = far; this.mapStep = stepAt(stops, far); this.put({ at: add(middleAt(stops, far), rows[2], far), rows });
  }
  openMap() {
    if (this.mapped) return;
    this.heldRide = this.trip?.ride ? this.trip : null;
    this.home = { camera: structuredClone(this.session.camera), walking: this.walking, about: this.about, playing: this.playing };
    this.mapped = true;
    const n = this.nearest();
    this.toStep(n && this.over(n).height < 3 * n.radiusM && n.albedo !== undefined ? 0 : 1);
  }
  /** The window has another shape: the map is fitted to it again. */
  fitMap() { if (this.mapped && this.trip?.name !== 'Back') this.toStep(this.mapStep); }
  /** Shuts the map where the eye is, for who goes somewhere from it. */
  leaveMap() { this.mapped = false; this.home = null; this.heldRide = null; }
  /** Behind the world that the map is of. */
  hides(q: V3): boolean { if (!this.system || this.mapStep >= 1) return false; const b = this.standsBy(); return len(add(q, b.position, -1)) > .5 * b.radiusM && this.behind(b.id, q); }
  toStep(i: Step) {
    const s = this.system;
    if (!s) {
      this.mapStep = 3; const at = add([0, 0, 0], unit([0, -.48, .88]), this.fit(3));
      this.fly({ at, rows: facing([-at[0], -at[1], -at[2]], [0, 0, 1]) }, { centre: [0, 0, 0], radius: 0 }, 'Map', () => this.session.setCameraMode('orbit'), .01);
      return;
    }
    const stops = this.stops(), stop = stops.reduce((a, b) => Math.abs(b.step - i) < Math.abs(a.step - i) ? b : a), w = this.standsBy(); this.mapStep = stop.step; this.mapFar = stop.far;
    this.mapTurned = false; this.fly({ at: add(stop.centre, stop.rows[2], stop.far), rows: stop.rows }, { centre: w.position, radius: w.radiusM }, 'Map');
  }
  /** The world the map is of. */
  get mapWorld(): string { return this.system ? this.standsBy().id : ''; }
  /** The middle of the galaxy, in the stage's own axes. */
  get heart(): V3 { return convert({ frame: this.frames.scene, cell: [0, 0, 0], offset: [0, 0, 0] }, this.stage).offset as V3; }
  private homeAt(): V3 { return convert(cameraPlace(this.home!.camera, this.frames), this.stage).offset as V3; }
  /** What the map of a star system is centred on: the star of the world stood by, or halfway to it in the built-in system. */
  private mapMiddle(): V3 { const w = this.standsBy(); return (this.record && this.host.around(w.id)?.at) || add([0, 0, 0], w.position, .5); }
  private standsBy(): Sphere {
    const p = this.home ? this.homeAt() : this.here().offset as V3, worlds = this.system!.spheres.filter(s => s.albedo !== undefined);
    return (worlds.length ? worlds : this.system!.spheres).reduce((a, b) => len(add(p, a.position, -1)) < len(add(p, b.position, -1)) ? a : b);
  }
  /** Circles of equal distance: round the galaxy's middle, or round the suns. */
  rings(): [string, (a: number) => V3][] {
    const out: [string, (a: number) => V3][] = [], scene = this.frames.scene, m = this.metres(scene);
    if (!this.system || this.mapStep === 3) {
      const at = (p: V3) => this.system ? convert({ frame: scene, cell: [0, 0, 0], offset: p }, this.stage).offset as V3 : p, step = 10000 * LY / m;
      for (let i = 1; i <= 5; i++) out.push([say.length(i * step * m), a => at([i * step * Math.cos(a), i * step * Math.sin(a), 0])]); return out;
    }
    if (this.mapStep === 2) {
      const mid = this.mapMiddle(), step = round125(this.mapFar * .16 / LY) * LY, [x, y] = this.flatOfSystem();
      for (let i = 1; i <= 3; i++) out.push([say.length(i * step), a => add(add(mid, x, i * step * Math.cos(a)), y, i * step * Math.sin(a))]); return out;
    }
    if (this.mapStep < 1) return out;
    if (this.record) return this.host.map()!.orbits.filter(o => o.kind === 'planet' || o.kind === 'star').map(o => [o.name, along(o.points)]);
    const step = .5 * 149597870700; for (let i = 1; i <= 4; i++) out.push([say.length(i * step), a => [i * step * Math.cos(a), i * step * Math.sin(a), 0]]);
    return out;
  }
  /** Two axes of the plane that the planets keep to. */
  private flatOfSystem(): [V3, V3] { const up: V3 = this.record ? this.host.pole : [0, 0, 1], x = unit(cross(up, Math.abs(up[0]) < .8 ? [1, 0, 0] : [0, 1, 0])); return [x, unit(cross(up, x))]; }
  private starsOfMap: { key: string; list: MapStar[] } = { key: '', list: [] };
  /** The stars of the galaxy nearest to the system the map is of, nearest first: place in the stage, foot on the plane of the planets, light and name. */
  starsAround(most = 400): MapStar[] {
    if (!this.system || this.mapStep !== 2) return [];
    const mid = this.mapMiddle(), scene = this.frames.scene, at = convert({ frame: this.stage, cell: [0, 0, 0], offset: mid }, scene).offset as V3, key = [this.universe, this.session.paramsEpoch, ...at.map(x => x.toPrecision(6))].join(); if (this.starsOfMap.key === key && this.starsOfMap.list.length) return this.starsOfMap.list;
    const [x, y] = this.flatOfSystem(), up = unit(cross(x, y)), g = this.galaxy(), namer = new Namer(null, this.universe), own = this.host?.star?.seed;
    const list = (this.host?.stars(at, most) ?? []).filter(s => s.seed !== own).map(s => { const p = convert({ frame: scene, cell: [0, 0, 0], offset: [...s.at] }, this.stage).offset as V3, d = add(p, mid, -1), high = dot(d, up); return { star: s, at: p, foot: add(p, up, -high), far: len(d) }; }).sort((a, b) => a.far - b.far);
    // Names by weight: the twelve nearest, and the brightest of the rest.
    const bright = new Set([...list].sort((a, b) => b.star.light - a.star.light).slice(0, 12)); this.starsOfMap = { key, list: list.map((s, i) => ({ ...s, name: i < 12 || bright.has(s) ? namer.starWord(g, s.star) : '' })) }; return this.starsOfMap.list;
  }
  nameOfStar(s: MapStar) { return s.name || new Namer(null, this.universe).starWord(this.galaxy(), s.star); }
  /** Goes to a star of the map. */
  goMapStar(s: MapStar) { this.leaveMap(); this.goWhere({ galaxy: this.galaxy(), star: s.star }); }
  /** Latitude and longitude lines of the world stood by. */
  globe() {
    const b = this.standsBy(), solid = this.solid(b.id), eye = this.here().offset as V3, p = (lat: number, lon: number): V3 => { const a = lat * Math.PI / 180, o = lon * Math.PI / 180; return add(b.position, convertVector([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)], solid!.ground, this.stage) as V3, b.radiusM); };
    // A star or a hole has no ground to draw them on.
    if (!solid) return { lines: [], sees: () => false };
    const lines: { points: V3[]; main: boolean; name?: string }[] = [], steps = [...Array(73).keys()].map(i => i * 5 - 180);
    for (const lat of [-60, -30, 0, 30, 60]) lines.push({ points: steps.map(l => p(lat, l)), main: !lat, name: lat ? Math.abs(lat) + '° ' + (lat < 0 ? 'S' : 'N') : 'Equator' });
    for (let lon = -180; lon < 180; lon += 30) lines.push({ points: [...Array(33).keys()].map(i => p(i * 5 - 80, lon)), main: !lon });
    return { lines, sees: (q: V3) => dot(add(q, b.position, -1), add(eye, q, -1)) > 0 };
  }
  get sun(): V3 | null { return !this.system && this.session.activeScenario.id === MILKY_WAY_SCENARIO_ID ? SUN_POSITION : null; }
  /** Where a kept picture was taken, if it was in this scene. */
  whereWas(p: { system?: unknown; place?: SavedView['place']; at?: V3; scene?: string }): V3 | null {
    if (this.system) { const f = p.system ? this.frames.known.find(k => k.id === p.place?.frame) : undefined; return f ? convert({ frame: f, cell: [0, 0, 0], offset: [...p.place!.offset] }, this.stage).offset as V3 : null; }
    return !p.system && p.at && p.scene === this.session.activeScenario.id + '/' + this.session.params.seed ? p.at : null;
  }
  /** Where the visitor stands while the eye is out: m of the system, or units of the scene. */
  you(): V3 | null { return this.home ? this.homeAt() : null; }
  /** Where the eye is, for the overlay and reports, from the middle of the galaxy or of the frame in a star system: the frame, the place in it, and the clock in seconds. */
  whereabouts(): { frame: string; place: string; seconds: number } {
    const p = cameraPlace(this.session.camera, this.frames), cell = p.cell.some(Boolean) ? `, cell ${p.cell.join(' ')}` : '', from = this.system ? p : convert(p, this.frames.scene), m = this.metres(from.frame), at = from.offset.map(x => x * m), far = Math.max(...at.map(Math.abs)) > 1e15, k = far ? 1e3 * M_PER_PC : 1e3;
    return { frame: p.frame.id + cell, place: 'At ' + at.map(x => far ? (x / k).toFixed(4) : say.grouped(x / k, 1)).join(', ') + (far ? ' kpc' : ' km'), seconds: seconds(this.session.clock.now) };
  }
  /** m from where the visitor stands to the edge of a ball. */
  fromYou(id: string) { const b = this.sphere(id)!, y = this.you() ?? this.here().offset as V3; return Math.max(0, len(add(y, b.position, -1)) - b.radiusM); }
  closeMap() {
    const h = this.home;
    if (!h) { this.mapped = false; return; }
    const to = structuredClone(h.camera), frames = this.frames, r = cameraRotationMatrix(to), at = convert(cameraPlace(to, frames), this.stage).offset as V3;
    const b = this.system ? this.standsBy() : null, ball = b ? { centre: b.position, radius: b.radiusM } : { centre: [0, 0, 0] as V3, radius: 0 };
    this.fly({ at, rows: [0, 3, 6].map(k => [r[k]!, r[k + 1]!, r[k + 2]!]) as Rows }, ball, 'Back', () => {
      const { width, height } = this.session.camera;
      Object.assign(this.session.camera, to, { width, height });
      this.walking = h.walking; this.about = h.about; this.playing = h.playing; this.mapped = false; this.home = null;
      if (this.heldRide) { this.trip = this.heldRide; this.heldRide = null; }
    }, b ? .01 : .01);
  }

  // ---------------------------------------------------------------- time

  time(): Time {
    const s = this.session;
    if (this.system) return { kind: 'system', text: say.date(ZERO_UNIX_MS + seconds(s.clock.now) * 1000), playing: this.playing, rate: PACES[this.rate]! };
    if (s.hasTimeline() && (s.params.mergerActive || s.obs.enableLensedSource)) return { kind: 'merger', text: 'Step ' + say.value(s.params.mTime ?? 0), playing: s.timelinePlaying, rate: '' };
    return { kind: 'none', text: '', playing: false, rate: '' };
  }
  setMoment(t: bigint) {
    const s = this.system;
    this.session.clock.now = moment(t);
    if (this.record) return this.follow(() => this.host.update());
    // The camera rides along with the ground it is on (docs/clock.md).
    if (s) this.session.setBodies({ ...s, time: this.session.clock.now });
  }
  /** What one turns about keeps its place before the eye while it goes along its orbit; near a ball its own frame does that. */
  private follow(move: () => void) {
    const id = this.about?.id, was = id && this.sphere(id)?.position, at = cameraPlace(this.session.camera, this.frames);
    move();
    const now = id && this.sphere(id)?.position;
    if (was && now && at.frame.id === this.stage.id) this.put({ at: add(at.offset as V3, add(now, was, -1)), rows: this.rows() });
  }
  play() {
    const t = this.time();
    if (t.kind === 'system') this.playing = !this.playing;
    else if (t.kind === 'merger') this.session.timelinePlaying = !this.session.timelinePlaying;
    this.changed();
  }
  faster(d: number) { this.rate = Math.min(RATES.length - 1, Math.max(0, this.rate + d)); this.onChange(); }
  /** One step on or back: a tick of the present pace, or of the encounter. */
  stepTime(d: number) {
    if (this.system) this.setMoment(this.session.clock.now + steps(d * RATES[this.rate]!));
    else { const c = this.control('mTime'); if (c?.range) c.write!(Math.min(c.range[1], Math.max(c.range[0], Number(c.read!()) + d * .1))); }
    this.changed();
  }
  /** The clock of the scene, and that of a kept view, as milliseconds since 1970. */
  unix() { return toUnixMs(this.session.clock.now); }
  unixOf(moment: string) { return toUnixMs(BigInt(moment)); }
  toDate(ms: number) { this.setMoment(fromUnixMs(ms)); this.changed(); }

  // ---------------------------------------------------------------- colours and exposure

  /** The three channels as they are: wavelength (um), width in ln(wavelength), name, and the colour each is shown in. */
  channels() { const o = this.session.obs; return [0, 1, 2].map(i => ({ um: o.bandWavelengthsUm[i]!, width: o.bandWidths?.[i] ?? .3, label: o.bandLabels[i]! })); }
  sweep(by: number) { this.session.applyContinuousWavelength(this.session.obs.bandWavelengthsUm[1] * Math.exp(by)); this.changed(); }

  // ---------------------------------------------------------------- pictures

  private savedSystem(): string | SavedSystem { return this.host?.saved ?? this.system?.frame.id ?? 'two-suns'; }
  saved(name = this.name()): SavedView {
    const p = this.system ? cameraPlace(this.session.camera, this.frames) : null;
    const u = this.universe;
    return { hash: this.history.hash(), ...(u !== USUAL_UNIVERSE ? { universe: u } : {}), moment: String(this.session.clock.now), name, when: Date.now(), ...(this.system ? { system: this.savedSystem(), place: { frame: p!.frame.id, offset: [...p!.offset] as V3 }, walking: this.walking, ...(this.about ? { about: this.about.id } : {}) } : {}) };
  }
  /** The universes made on this device. They come with the engine, so that the first screen stays small. */
  shelf = new Universes();
  readonly universes = { first: FIRST, starting: STARTING, seedOf: universeOf, random: randomSeed, toFile, fromFile };
  picturesPage(m: Digicam) { return new PicturesPage(m); }
  searchPage(m: Digicam) { this.own = new OwnNames(m.out.store); return new SearchPage(m); }
  datePage(m: Digicam) { return new DatePage(m); }
  /** Draws the map (chart.ts). */ readonly chart = chart; /** And what lies over the scene (over.ts). */ readonly lays = lays;
  measurePage(m: Digicam) { return new MeasurePage(m); }
  lookPage(m: Digicam) { return new LookPage(m); }
  worldMapsPage(m: Digicam) { return new MapsPage(m); }
  journeyPage(m: Digicam) { return new JourneyPage(m); }
  observePage(m: Digicam) { return new ObservePage(m); }
  readonly settingRows = settingRows;
  dayPage(m: Digicam) { return new DayPage(m); }
  guidePage(m: Digicam) { return new GuidePage(m); }
  menuPage(m: Digicam) { const p = new MenuPage(m); this.entering = () => p.leave(); return p; }
  cameraPage(m: Digicam) { return new CameraPage(m); }
  drawingPage(m: Digicam) { return new DrawingPage(m); }
  flightLines(m: Digicam) { return new FlightLines(m); }
  changesPage(m: Digicam) { return new ChangesPage(m); }
  universePage(m: Digicam, store?: Pick<Storage, 'getItem' | 'setItem'>) { this.shelf = new Universes(store); return new UniversePage(m); }
  /** Seed of the universe one is in. */
  get universe(): number { return seedOf(this.session.obs); }
  /** Number of the saved universe that was opened last. */
  entered = 0;
  /** The saved universe one is in: of several with one seed the one that was opened. */
  madeHere(): Made | undefined { const l = this.shelf.list.filter(u => u.seed === this.universe); return l.find(u => u.id === this.entered) ?? l[0]; }
  /** What it has beside its seed (universe/common.ts). In a saved universe this is written into its record and is no step of undo; else it is one. The star system one is in follows with the next picture. */
  get common(): Common { return commonIn(this.session.obs); }
  setCommon(how: Partial<Common>) {
    const all = { ...this.common, ...how }, u = this.madeHere(), write = () => { setCommon(this.session.obs, all); this.session.markDirty(); };
    if (u) { setCommon(u, all); this.shelf.write(); write(); } else this.history.edit(write);
    this.changed();
  }
  /** What a universe is made from, laid down in place of the present one. */
  private lay(seed: number, how: Partial<Common>) {
    const { obs } = this.session; this.leaveAll(); this.noSystem(); this.made = null;
    obs.enableDeepField = obs.universeSky = true; delete obs.universeAt;
    if (seed === USUAL_UNIVERSE) delete obs.universeSeed; else obs.universeSeed = seed;
    setCommon(obs, how);
  }
  /** Shows where such a universe begins, for who is still choosing: no step of undo. The view then turns some way off; `comeBack` flies in. */
  preview(seed: number, start: Start, how: Partial<Common> = {}): Promise<void> {
    this.left = null; this.lay(seed, how); this.changed();
    return this.session.beginUniverse(start).then(() => {
      const c = this.session.camera, { inclDeg, azDeg, paDeg, zoom } = findScenario(INITIAL_SCENARIO).camera;
      Object.assign(c, { mode: 'orbit', inclDeg, azDeg, paDeg, zoom, orbitDistance: undefined, digitalZoom: 1, panGal: [0, 0, 0], place: undefined, aim: undefined, goToFlight: null, flyVel: [0, 0, 0] });
      bindCamera(c, this.session.params, this.session.obs); this.drift(true);
      zoomOrbitAtScreenPoint(c, 1 / 2.4, c.width / 2, c.height / 2); this.session.markDirty(); this.changed();
    });
  }
  /** Goes into a universe made from this seed, to a galaxy of that kind. One step of undo. */
  begin(seed: number, start: Start, how: Partial<Common> = {}): Promise<void> {
    this.history.edit(() => this.lay(seed, how));
    this.changed();
    return this.session.beginUniverse(start).then(() => { this.changed(); });
  }
  /** What must be the same for a flight from here to there: the scene, the system in it and the lens. A link brings the same values in another order. */
  private stand() { const s = this.session; return JSON.stringify([this.universe, s.obs.universeAt, s.activeScenario.id, Object.entries(s.params).filter(p => p[1] !== undefined).sort((a, b) => a[0] < b[0] ? -1 : 1), this.system ? this.savedSystem() : null, (this.focal() / s.camera.height).toPrecision(2)]); }
  /** Puts back all of a kept view, standing still. `fly`: from here through the scene, where that can be done. `how`: how common life is, where a universe's own record says it and not the view. */
  restore(v: SavedView, fly = false, how?: Common): boolean {
    if (typeof v?.hash !== 'string' || !/^-?\d{1,30}$/.test(String(v.moment ?? '0'))) return false;
    this.entering?.();
    if (this.home) { Object.assign(this.session.camera, structuredClone(this.home.camera)); fly = false; }
    const here = fly && !this.trip ? { stand: this.stand(), pose: this.pose() } : null;
    this.leaveAll(); this.wants();
    if (!this.history.open(v.hash)) return false;
    if (isUniverse(v.universe) && v.universe !== USUAL_UNIVERSE) this.session.obs.universeSeed = v.universe;
    if (how) setCommon(this.session.obs, how);
    this.session.clock.now = moment(BigInt(v.moment ?? '0'));
    this.openSystem(v.system);
    this.place(v);
    if (typeof v.about === 'string' && !this.walking && this.sphere(v.about)) this.about = { id: v.about };
    this.made = v.name === sceneName(this.session.activeScenario) || v.name && !/^Galaxy \d+$/.test(v.name) ? null : v.name || (this.session.params.seed === this.session.activeScenario.params.seed ? null : 'Galaxy ' + this.session.params.seed);
    const c = this.session.camera;
    c.flyVel = [0, 0, 0]; c.goToFlight = null;
    if (here && here.stand === this.stand()) this.flyBack(here.pose, v.name);
    this.changed();
    return true;
  }
  /** From an earlier pose to the camera as it is now, which is put back to the last digit at the end. */
  private flyBack(from: Pose, name: string) {
    const c = this.session.camera, to = this.pose(), last = structuredClone(c), { walking, about } = this, b = this.system ? this.standsBy() : null;
    if (len(add(to.at, from.at, -1)) < 1e-6 * len(to.at) && to.rows.every((r, i) => dot(r, from.rows[i]!) > .999999)) return;
    if (this.system) this.put(from); else { if (c.mode !== 'fly') this.session.setCameraMode('fly'); this.put(from, this.frames.scene); }
    this.fly(to, b ? { centre: b.position, radius: b.radiusM } : { centre: [0, 0, 0], radius: 0 }, name, () => {
      const { width, height } = c;
      for (const k of Object.keys(c)) Reflect.deleteProperty(c, k);
      Object.assign(c, last, { width, height });
      this.walking = walking; this.about = about;
    }, .01);
  }
  /** A kept view out of the record that a link or a picture carries; what the record does not bring stays as it is here. */
  fromPlace(r: PlaceRecord): SavedView {
    const s = 'id' in r.scene ? r.scene : null, scene = s && ALL_SCENARIOS.find(x => x.id === s.id);
    return { ...toSaved(r, readLink(this.history.hash())!), name: r.system ? '' : scene && s.seed === scene.params.seed ? sceneName(scene) : s ? 'Galaxy ' + s.seed : 'Galaxy', when: 0 };
  }
  /** Where a kept view is, in a word or two. */
  whereOf(v: SavedView): string { return v.system === 'two-suns' ? 'Two suns' : v.system ? 'Star system' : v.name || 'Galaxy ' + (readLink(v.hash)?.params.seed ?? ''); }
  /** What a kept view says of itself, read from it and not from the scene that is open: lens, camera and seed. */
  told(v: SavedView): [string, string][] {
    const s = readLink(v.hash); if (!s) return [];
    const out: [string, string][] = [], c = s.camera, film = s.obs.filmDevice && s.obs.filmDevice !== 'telescope', bands = [...new Set(s.obs.bandLabels ?? [])];
    const seconds = film ? s.obs.filmSeconds : s.obs.exposureTimeSec, f = film ? s.obs.filmAperture : undefined;
    if (seconds) out.push(['Shutter', say.duration(seconds)]); if (f) out.push(['Aperture', 'F' + say.value(f)]);
    if (c.focalLength_mm) out.push(['Lens', say.grouped(Math.round(c.focalLength_mm)) + ' mm']);
    if ((c.digitalZoom ?? 1) > 1.005) out.push(['Crop', say.value(c.digitalZoom!) + '×']);
    if (film) out.push(['Film', this.film.stockName(s.obs.filmDevice as FilmId)]); else out.push(['Light', bands.length && !bands.every(b => / cones$/.test(b)) ? bands.slice(0, 3).join(', ') : 'Visible']);
    const of = v.system && typeof v.system === 'object' ? v.system : null, n = of ? Object.keys(of.edits ?? {}).length : 0;
    if (!v.system) out.push(['Seed', String(s.params.seed)]); else if (of) out.push(['Seed', String(of.seed)]); if (n) out.push(['Edits', String(n)]);
    return out;
  }
  private place(v: Pick<SavedView, 'place' | 'walking'>) {
    if (this.record && typeof v.place?.frame === 'string') this.host.keep(v.place.frame.split('/')[1]);
    // A view of some ground's sand has all of that sand in its frame's name.
    const [, ball, sand] = /\/([^/]+)\/ground\/(sand@[\d.]+)$/.exec(String(v.place?.frame)) ?? [], on = ball && this.sphere(ball); if (on && on.land) { const t = sandNamed(ball, on.land, on.radiusM, sand!); if (t) this.laySand(t); }
    const frame = this.frames.known.find(f => f.id === v.place?.frame);
    if (!frame || !Array.isArray(v.place?.offset) || v.place.offset.length !== 3 || !v.place.offset.every(Number.isFinite)) return;
    this.put({ at: v.place.offset, rows: this.rows() }, frame);
    this.walking = !!v.walking;
  }
  /** What a step of undo must also bring back. */
  extra() { return this.system ? { system: this.savedSystem(), moment: String(this.session.clock.now), place: { frame: cameraPlace(this.session.camera, this.frames).frame.id, offset: [...cameraPlace(this.session.camera, this.frames).offset] as V3 }, about: this.about, made: this.made } : { made: this.made }; }
  putExtra(x: ReturnType<Engine['extra']> | undefined) {
    this.trip = null; this.walking = false; this.about = null; this.mapped = false; this.home = null;
    this.made = x?.made ?? null;
    if (!x || !('system' in x)) { this.noSystem(); return; }
    this.session.clock.now = moment(BigInt(x.moment!));
    this.openSystem(x.system);
    this.place(x);
    this.about = x.about ?? null;
  }
  /** The settled picture as a PNG with its place inside; of a view that moves, a finished frame. The frame loop calls `captured`. */
  take(): Promise<Taken> {
    if (this.wanted) return Promise.reject(new Error('Busy'));
    return new Promise((done, fail) => {
      const { renderer, obs } = this.session;
      void Promise.all([renderer.complete(), renderer.filmFetched(obs)]).then(() => { this.wanted = { done, fail }; this.session.showAgain(); }, fail);
    });
  }
  get wantsPicture() { return !!this.wanted; }
  /** When the frame loop first saw the wish, on its own clock. */
  askedAt(now: number) { return this.wanted ? this.wanted.since ??= now : now; }
  /** `view`: the place this very frame was drawn from, not where the button was pressed. */
  captured(png: () => Promise<Blob>, view: SavedView) { const w = this.wanted, eye = [...cameraEye(this.session.camera)] as V3; this.wanted = null; if (w) void png().then(file => w.done({ file, view, eye }), w.fail); }
  /** Distance between two points of the picture, m; null when one meets nothing. */
  span(a: V3, b: V3) { return len(add(b, a, -1)) * (this.system ? 1 : this.metres(this.frames.scene)); }
  /** Is the ground below one with heights? */
  get hasHeights() { const n = this.near(); return !!n && !!this.solid(n.s.id)?.height; }
  /** Heights of the ground between two places, m over its ball, evenly along the way. */
  heights(a: V3, b: V3, n: number): number[] {
    const s = this.near()?.s, solid = s && this.solid(s.id); if (!s || !solid?.height) return [];
    const u = unit(add(a, s.position, -1)), v = unit(add(b, s.position, -1)); return Array.from({ length: n }, (_, i) => solid.height!(unit(convertVector(add(add([0, 0, 0], u, 1 - i / (n - 1)), v, i / (n - 1)), this.stage, solid.ground) as V3)));
  }
  /** Small balls that a measured place lies on, by name. */
  ballAt(p: V3) { const t = this.system?.spheres.find(s => len(add(p, s.position, -1)) < 1.05 * s.radiusM); return t ? { id: t.id, name: this.called(t.id), at: t.position } : null; }
  farFrom(p: V3) { return len(add(p, this.here().offset as V3, -1)); }
  private wheel: { key: string; kms: number } = { key: '', kms: 0 };
  /** Lengths of what is before the eye, each as a line in space: the galaxy's light and bar, or a ball's width; and how fast a galaxy turns. */
  extents(): { name: string; ends: [V3, V3]; metres: number }[] {
    const n = this.nearest(), r = this.rows();
    if (this.system) { if (!n || this.kind() === 'Star system') return []; const up = add([0, 0, 0], r[1], n.radiusM); return [{ name: '', ends: [add(n.position, up, -1), add(n.position, up)], metres: 2 * n.radiusM }]; }
    const p = this.session.params; if (p.mergerActive || p.subjectMode !== undefined || !(p.intrinsicLum1e6LsunR > 0)) return [];
    // Across the disc where it is not foreshortened. Its light ends where a disc of usual brightness reaches 25 magnitudes a square arcsecond, 3.2 scale lengths.
    const m = this.metres(this.frames.scene), flat = cross(r[2], [0, 0, 1]), across = len(flat) > .02 ? unit(flat) : r[0], line = (name: string, dir: V3, half: number) => ({ name, ends: [add([0, 0, 0], dir, -half), add([0, 0, 0], dir, half)] as [V3, V3], metres: 2 * half * m }), a = p.barAngleDeg * Math.PI / 180;
    return [line('', across, 3.2 * SCENE_RD), ...(p.bar > .35 && p.bulge < .8 ? [line('Bar', [Math.cos(a), Math.sin(a), 0], p.barLen)] : [])];
  }
  /** Speed of the disc at 2.2 scale lengths, km/s, and a piece of the way it goes there. */
  turning(): { kms: number; way: V3[] } | null {
    const p = this.session.params; if (this.system || p.mergerActive || p.subjectMode !== undefined || p.bulge > .8 || !(p.intrinsicLum1e6LsunR > 0)) return null;
    const key = [this.session.paramsEpoch, p.intrinsicLum1e6LsunR, p.bulge, p.gasFraction, p.seed].join(); if (this.wheel.key !== key) { const g = new GalaxyPotential(galaxyInput(p)); this.wheel = { key, kms: g.circularSpeed(2.2 * g.rd) }; }
    // Its arms trail, so it turns against the way they open.
    const r = this.rows(), x = Math.atan2(r[0][1], r[0][0]), s = (p.winding ?? 1) < 0 ? 1 : -1; return { kms: this.wheel.kms, way: Array.from({ length: 13 }, (_, i) => { const a = x + s * (i - 6) * .06; return [2.2 * SCENE_RD * Math.cos(a), 2.2 * SCENE_RD * Math.sin(a), 0] as V3; }) };
  }
  pick(px: number, py: number): V3 | null {
    if (!this.system) return screenPointToGalaxyTarget3D(this.view(), px, py, this.session.renderer.getStructureAnchors()) as V3;
    const c = this.view(), f = cameraFocalPx(c) * (c.digitalZoom ?? 1), r = this.rows(), d = unit(add(add(add([0, 0, 0], r[2], -1), r[0], (px - c.width / 2) / f), r[1], (py - c.height / 2) / f)), eye = this.here().offset as V3;
    let best = Infinity;
    for (const s of this.system.spheres) { const o = add(eye, s.position, -1), b = dot(o, d), q = b * b - dot(o, o) + s.radiusM ** 2; if (q >= 0) { const t = -b - Math.sqrt(q); if (t > 0 && t < best) best = t; } }
    // Near the ground: the ground itself, or the sea over it, not the smooth ball beneath.
    const near = this.near(), solid = near && this.solid(near.s.id);
    if (near && solid?.height) for (let i = 0, t = 0; i < 240 && t < Math.min(best, .2 * near.s.radiusM); i++) {
      const o = add(add(eye, d, t), near.s.position, -1), gap = len(o) - near.s.radiusM - Math.max(0, solid.height(unit(convertVector(o, this.stage, solid.ground) as V3)));
      if (gap < Math.max(.02, 1e-4 * t)) return add(eye, d, t);
      t += Math.max(.02, .5 * gap);
    }
    return Number.isFinite(best) ? add(eye, d, best) : null;
  }
}
