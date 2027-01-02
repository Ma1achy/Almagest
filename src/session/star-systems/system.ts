import { elements, totalMass } from '../../universe/elements';
import { starElements } from './elements';
import { DISCS } from '../../universe/systems/stars/hole';
import { cameraEye, cameraPlace, cameraRotationMatrix, computeAdaptiveNearClipHr, cameraFocalPx } from '../../engine/render/camera/flight/state';
import { convert, type Frame } from '../../core/physics/frames/coordinates';
import { commonIn, KINDS, NONE, oldestStar, sameLaws, share, specIn, withLife, type Common } from '../../universe/common';
import { origins, type Law, type Origin } from '../../universe/web/origins';
import { elapsedGyr, lawsAt, litNowAt } from '../../universe/time/now';
import type { DarkTime } from '../../universe/time/limit-words';
import { succeeded, type Result } from '../../core/result';
import { galaxySeed, isPlace, placeOf, type StarPlace } from '../../universe/address/index';
import { seedOf as universeSeed } from '../../core/random/universe';
import { compareStars, galaxyKey, isCrowd } from '../../names/place/where';
import { galaxyOf } from '../galaxy/address';
import { MOST, MOST_EVER, placed } from './scene';
import { outward } from '../../universe/systems/orbits/outward';
import { datedReachM, datedScene, SystemScenes, type SystemDate } from './births/dated';
import { systemAddress } from './births/address';
import { systemAnchor } from './placement';
import { DatedReading } from '../../universe/address/readings';
import type { WorldLand } from '../../makers/land/planet-sites/living/gives';
import { DatedLands } from './lands';
import { DatedOvals, type magnetismAt } from './ovals';
import type { Answer, AnswerFault, PlaceAsked } from '../../universe/address/faces';
import type { BodyScene, Sphere } from '../../engine/simulate/worlds/scene';
import { galaxyScale } from '../../makers/cosmos/galaxy/scene/units';
import { STELLAR_POINT_FLOATS, Word } from '../../makers/cosmos/galaxy/types';
import type { Edits } from '../../universe/systems/edit';
import { applySystem, editSystem } from '../../names/change/system';
import type { UniverseChanges } from '../../names/change/updates';
import { systemOf } from '../../engine/run/worlds/work';
import { validMoment, type Moment } from '../../universe/time/clock';
import { places } from '../../universe/systems/orbits/orbit';
import { laidName } from '../../universe/systems/laid';
import { YOUNG_DISCS } from '../../universe/systems/stars/young';
import { isSun } from '../../universe/systems/stars/suns';
import { isCompact } from '../../universe/systems/stars/compact';
import { isPair } from '../../universe/systems/stars/feeding/record';
import { isGassy } from '../../universe/systems/air/gassy';
import { systemMap, type SystemMap } from '../map/system';
import { bodyOf, gravity, type Spec, type StarSystem, type Vector3 } from '../../universe/systems/record';
import type { StarAt } from '../../names/place/where';
import type { CameraState } from '../../engine/render/camera/flight/state';
import type { FlightFrames } from '../../core/physics/frames/flight';
import type { UniverseClock } from '../../universe/time/clock';
import type { ClusterNebulaAnchor, GalaxyStructureContext } from '../../makers/cosmos/galaxy/subsystems/disc-pattern';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import type { ObsState } from '../../makers/cosmos/galaxy/obs';
import { deadBeside, held, lightOf, starOf, type HeldStar } from '../galaxy/star';
import { sceneOfDesign, type Design } from '../worlds/design/scene';
import { bentScene, readBent } from '../../engine/render/light/lens/view/places';
import type { Bent } from '../../engine/simulate/light/lens/scene';

type Share = number;
export interface SavedSystem extends Spec {
  at: Vector3;
  in?: StarPlace;
  most?: number;
  star?: boolean;
  bent?: Bent;
  imagined?: Share;
  observedAt?: string;
}

const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

export function readSystem(x: unknown): SavedSystem | null {
  const s = x as SavedSystem | null;
  if (!s || typeof s !== 'object' || !finite(s.seed) || s.seed < 0 || s.seed > Number.MAX_SAFE_INTEGER || !finite(s.mass) || s.mass < .05 || s.mass > (s.fed ? 1e11 : 150) || s.fed !== undefined && !(finite(s.fed) && s.fed >= 1e-6 && s.fed <= 1 && s.mass >= 3) || s.disc !== undefined && !(s.fed !== undefined && Object.hasOwn(DISCS, s.disc)) || s.birth !== undefined && !(typeof s.birth === 'string' && Object.hasOwn(YOUNG_DISCS, s.birth) && (s.since === undefined || typeof s.since === 'string' && /^-?\d{1,40}$/.test(s.since))) || s.compact !== undefined && !((isCompact(s.compact) || isPair(s.compact) || isGassy(s.compact) || isSun(s.compact)) && (s.since === undefined || typeof s.since === 'string' && /^-?\d{1,40}$/.test(s.since))) || !finite(s.age) || s.age <= 0 || s.age > 14 || !finite(s.metals) || Math.abs(s.metals) > 4) return null;
  if (!Array.isArray(s.at) || s.at.length !== 3 || !s.at.every(v => finite(v) && Math.abs(v) < 1e3)) return null;
  if (s.elements !== undefined && (!s.elements || !elements.every(e => finite(s.elements![e]) && s.elements![e] >= 0)
    || !s.elements.H || !s.elements.Fe || Math.abs(totalMass(s.elements) - 1) > 1e-12)) return null;
  const bent = s.bent === undefined ? undefined : readBent(s.bent);
  if (bent === null) return null;
  if (s.in !== undefined && !isPlace(s.in)) return null;
  return { ...validMoment(s.observedAt) && { observedAt: s.observedAt }, ...s.in && { in: s.in }, ...laidName(s.in) && { laid: laidName(s.in) }, ...(bent ? { bent } : {}), seed: Math.floor(s.seed), mass: s.mass, age: s.age, metals: s.metals, ...s.elements && { elements: s.elements }, at: [s.at[0], s.at[1], s.at[2]], ...(finite(s.stars) ? { stars: s.stars } : {}), ...(isCrowd(s.crowd) ? { crowd: s.crowd } : {}), ...(finite(s.dead) && s.dead > 0 && s.dead <= 150 ? { dead: s.dead } : {}), ...(finite(s.light) && s.light > 0 ? { light: s.light } : {}), ...(s.star ? { star: true } : {}), ...(share(s.imagined) ? { imagined: share(s.imagined) } : {}), ...(s.fed ? { fed: s.fed } : {}), ...(s.disc !== undefined ? { disc: s.disc } : {}), ...(s.birth ? { birth: s.birth, ...(s.since ? { since: s.since } : {}) } : {}), ...(s.compact ? { compact: s.compact, ...(s.since ? { since: s.since } : {}) } : {}), ...(finite(s.most) ? { most: Math.min(MOST_EVER, Math.max(2, Math.round(s.most))) } : {}) };
}
export const seedSystem = (saved: SavedSystem, how: Common) => systemOf(saved.star ? specIn(saved, how) : saved);
export interface Visit {
  readonly camera: CameraState;
  readonly clock: UniverseClock;
  readonly obs: ObsState;
  readonly params: ProceduralGalaxyParams;
  flightFrames(): FlightFrames;
  setBodies(scene: BodyScene | null): void;
  showSystem(scene: BodyScene, shown: boolean): void;
  readDate(asked: PlaceAsked): Promise<Answer<SystemDate>>;
  readMagnetism(asked: PlaceAsked): ReturnType<typeof magnetismAt>;
  readLand(asked: PlaceAsked): Promise<Answer<WorldLand>>;
  dateFault(fault: AnswerFault): void;
  activeScenario: { id: string };
  changes: UniverseChanges;
  readonly renderer: {
    readonly structure: GalaxyStructureContext | null;
    getStructureAnchors(): readonly ClusterNebulaAnchor[];
    heldStars(): Iterable<Float32Array>;
  };
}

export const starAtOf = (s: SavedSystem): StarAt => ({
  seed: s.seed, at: [s.at[0], s.at[1], s.at[2]], light: s.light ?? 1, age: s.age, metals: s.metals,
  ...(s.crowd !== undefined ? { crowd: s.crowd } : {}), ...(s.dead ? { dead: s.dead } : {}), ...(s.in ? { in: s.in } : {}),
});

export class StarSystemHost {
  saved: SavedSystem | null = null;
  system: StarSystem | null = null; frame: Frame | null = null; scene: BodyScene | null = null;
  most = MOST;
  private parent?: Frame;
  private made: StarSystem | null = null;
  private readonly readings = new DatedReading<SystemDate>();
  private readonly ovals = new DatedOvals(asked => this.session.readMagnetism(asked), answer => {
    if (!answer.ok && answer.error.kind !== 'nothing-there') this.session.dateFault(answer.error);
    this.key = '';
    this.update();
  });
  private readonly lands = new DatedLands(asked => this.session.readLand(asked), answer => {
    if (!answer.ok && answer.error.kind !== 'nothing-there') this.session.dateFault(answer.error);
    this.key = '';
    this.update();
  });
  private date?: SystemDate;
  private shown = false; private key = '';
  private openAddress: { galaxy: ReturnType<typeof galaxyOf>; star: StarAt } | null = null;
  constructor(private readonly session: Visit, readonly scenes = new SystemScenes()) {}

  addressOf(saved: SavedSystem): { galaxy: ReturnType<typeof galaxyOf>; star: StarAt } {
    const place = saved.in ?? (saved.star ? placeOf(this.galaxy, saved.seed, saved.at) : null);
    return { galaxy: galaxyOf(this.session), star: starAtOf(place ? { ...saved, in: place } : saved) };
  }

  withElements(saved: SavedSystem): SavedSystem {
    if (!saved.star || saved.elements) return saved;
    const place = saved.in ?? placeOf(this.galaxy, saved.seed, saved.at);
    const elements = place && starElements(this.galaxy, this.ctx, place, saved.at, saved.age);
    return elements ? { ...saved, elements } : saved;
  }
  design?: Design;
  openDesign(design: Design): void {
    this.design = design;
    this.frame = design.scene.frame;
    this.update();
    if (this.scene) this.session.showSystem(this.scene, true);
  }
  open(saved: SavedSystem): void {
    this.openAddress = this.addressOf(saved);
    this.parent = this.session.flightFrames().scene;
    this.readings.clear();
    this.ovals.clear();
    this.lands.clear();
    this.date = undefined;
    const now = this.session.clock.now;
    this.saved = saved.observedAt !== undefined || now === 0n ? saved : { ...saved, observedAt: String(now) };
    this.most = saved.most ?? MOST;
    this.made = this.frame = this.system = this.scene = null; this.shown = false; this.key = ''; this.all.balls = [];
    this.update();
  }
  get edits(): Edits { return !this.plain && this.openAddress && this.session.changes.systemEdits(this.openAddress.galaxy, this.openAddress.star) || {}; }
  get address() { return this.openAddress; }
  get ready() { return this.readings.ready; }
  get late(): readonly string[] { return [...this.readings.late ? ['star system'] : [], ...this.lands.late]; }
  private plain = false;
  asSeeded(on: boolean): void { if (this.plain !== on) { this.plain = on; if (this.system) this.build(); } }
  close(): void {
    if (!this.saved && !this.design) return;
    this.design = undefined;
    this.readings.clear();
    this.ovals.clear();
    this.lands.clear();
    this.date = undefined;
    this.saved = this.system = this.made = this.frame = this.scene = this.openAddress = null; this.shown = false; this.plain = false; this.key = '';
    this.session.setBodies(null);
  }
  private how: Common = NONE;
  private common(): Result<Common, DarkTime> {
    const base = commonIn(this.session.obs), epoch = litNowAt(base, this.session.clock.now);
    if (!epoch.ok) return epoch;
    const how = lawsAt(base, epoch.value), own = share(this.saved?.imagined);
    return succeeded(own > how.imagined ? { ...how, imagined: own } : how);
  }
  private build(): void {
    this.all.balls = [];
    const at = this.openAddress!, next = this.plain ? this.made! : applySystem(this.session.changes, at.galaxy, at.star, this.made!).system;
    this.system = withLife(next, this.how);
    const address = systemAddress(galaxyKey(at.galaxy), this.saved!.star ? at.star.in : undefined);
    this.frame = this.scenes.frame(this.system, this.frame?.parent ?? this.parent!, this.saved!.at, address, this.date && datedReachM(this.date, this.system));
    this.built = this.session.changes.key + this.session.changes.version;
    this.key = ''; this.update();
  }
  private built = '';
  refresh(): void { if (this.system) this.build(); }
  edit(changes: Record<string, number | string | undefined>, drag = false): void {
    if (!this.openAddress || !this.made) return;
    this.plain = false;
    editSystem(this.session.changes, this.openAddress.galaxy, this.openAddress.star, changes, this.made!, drag);
    this.build();
  }
  keep(id: string | undefined): void { this.kept = id; if (id) this.wanted = id; this.key = ''; this.update(); this.kept = undefined; }
  private kept?: string;
  private wanted?: string;
  setMost(n: number): void { this.most = Math.min(MOST_EVER, Math.max(2, Math.round(n))); if (this.saved) this.saved.most = this.most; this.key = ''; this.update(); }

  update(): void {
    if (this.design) {
      const time = this.session.clock.now;
      if (this.scene?.time !== time) {
        this.scene = sceneOfDesign(this.design, time, this.frame!);
        this.shown = true;
        this.session.showSystem(this.scene, true);
      }
      return;
    }
    if (!this.saved) return;
    this.openAddress ??= this.addressOf(this.saved);
    const address = systemAddress(galaxyKey(this.openAddress.galaxy), this.saved.star ? this.openAddress.star.in : undefined);
    const common = this.common();
    const time = this.session.clock.now, observed = BigInt(this.saved.observedAt ?? '0');
    if (!common.ok || !address && this.saved.age + elapsedGyr(time - observed) <= 0) {
      const shown = !!this.frame;
      this.readings.clear();
      this.ovals.clear();
    this.lands.clear();
      this.date = undefined;
      this.system = this.made = this.frame = this.scene = this.openAddress = null;
      this.shown = false;
      if (shown) this.session.setBodies(null);
      return;
    }
    const how = common.value, other = !sameLaws(how, this.how);
    if (address) {
      if (!this.frame) {
        this.frame = systemAnchor(this.session.flightFrames().known.find(frame => frame.id === this.parent?.id) ?? this.parent!, this.saved.at, address);
        this.session.setBodies(null);
      }
      const answer = this.readings.at(time, () => this.session.readDate({ address, moment: time }), answer => {
        if (!answer.ok) this.session.dateFault(answer.error);
        else for (const part of [answer.value.rings, answer.value.debris]) if (part && !part.ok) this.session.dateFault(part.error);
        this.update();
      });
      if (!answer) return;
      if (!answer.ok) {
        this.date = undefined;
        this.made = this.system = this.scene = null;
        this.shown = false;
        this.session.setBodies(null);
        return;
      }
      if (this.date !== answer.value || !this.made || other || KINDS.some(k => how[k] !== this.how[k])) {
        this.date = answer.value;
        this.made = this.date.system;
        this.how = how;
        this.build();
        return;
      }
    } else if (!this.made || other || KINDS.some(k => how[k] !== this.how[k])) {
      if (!this.made) {
        this.saved = this.withElements(this.saved);
        this.openAddress = this.addressOf(this.saved);
      }
      if (!this.made || other) this.made = seedSystem(this.saved, how);
      this.how = how;
      this.build();
      return;
    }
    if (this.built !== this.session.changes.key + this.session.changes.version) { this.build(); return; }
    const { camera, clock } = this.session, eye = this.eye(), key = JSON.stringify([String(clock.now), eye, this.most, cameraFocalPx(camera), camera.flyQuat, camera.mode]);
    if (key === this.key) return;
    this.key = key;
    const scene = this.sceneAt(clock.now, eye), near = this.near(eye);
    this.scene = scene; this.shown = near;
    this.session.showSystem(scene, near);
    this.key = scene.piecesOwed ? '' : JSON.stringify([String(clock.now), this.eye(), this.most, cameraFocalPx(camera), camera.flyQuat, camera.mode]);
  }
  sceneAt(time: Moment, eye = this.eye()) {
    const plain = this.date ? datedScene(this.date, this.frame!, eye, cameraFocalPx(this.session.camera), this.system!,
      this.ovals.in(this.frame!.id, this.date.moment), this.lands.in(this.frame!.id, this.date.moment), this.wanted) : placed(this.system!, this.frame!, time, eye, this.most, this.kept, {
      focalPx: cameraFocalPx(this.session.camera), before: this.scene?.frame === this.frame ? this.scene.spheres : [],
    });
    const scene = this.saved?.bent ? bentScene(plain, this.saved.bent, time) : plain;
    if (plain.piecesOwed) scene.piecesOwed = true;
    if (this.saved?.star) scene.of = this.saved.in;
    const lies = this.scene?.small?.filter(t => t.name && scene.spheres.some(b => b.id === t.on)); if (lies?.length) scene.small = [...(scene.small ?? []).filter(t => !t.name), ...lies];
    return scene;
  }
  get inPicture() { return this.shown; }
  private eye(): Vector3 {
    const c = this.session.camera, frames = this.session.flightFrames(), at = c.mode === 'fly' && c.place ? cameraPlace(c, frames) : { frame: frames.scene, cell: [0, 0, 0] as Vector3, offset: [...cameraEye(c)] as Vector3 };
    return convert(at, this.frame!).offset;
  }
  private near(eye: Vector3): boolean {
    if (!this.saved!.star || this.saved!.dead) return true;
    const c = this.session.camera, r = cameraRotationMatrix(c), e = cameraEye(c), d = this.saved!.at.map((x, i) => x - e[i]!), depth = -(r[6]! * d[0]! + r[7]! * d[1]! + r[8]! * d[2]!), limit = Math.max(computeAdaptiveNearClipHr(c, this.session.renderer.getStructureAnchors()), 1.5e-4);
    return Math.hypot(...eye) < this.frame!.radius || depth <= limit;
  }

  private all: { key: string; balls: Sphere[] } = { key: '', balls: [] };
  balls(now = this.session.clock.now): Sphere[] | undefined {
    if (this.design) return this.scene?.spheres;
    if (!this.system) return undefined;
    const key = `${now}/${this.built}`;
    if (this.all.key !== key || !this.all.balls.length) { const where = places(this.system, now), flip = outward(this.system); this.all = { key, balls: this.system.bodies.map(b => ({ id: b.id, position: flip(where.get(b.id)!), radiusM: b.radius, temperatureK: b.temperature, ...(b.kind === 'star' ? {} : { albedo: b.bondAlbedo ?? .2 }), spin: { pole: [0, 0, 1], periodS: Math.abs(b.day) }, gravity: gravity(b) })) }; }
    return this.all.balls;
  }
  ball(id: string): Sphere | undefined { return this.balls()?.find(b => b.id === id); }

  starAt(px: number, py: number, reach = 12, crowd = Infinity): HeldStar | null {
    if (!this.common().ok) return null;
    const c = this.session.camera, e = cameraEye(c), r = cameraRotationMatrix(c), f = cameraFocalPx(c) * (c.digitalZoom ?? 1); let best: HeldStar | null = null, most = 0; const rivals: number[] = [];
    for (const block of this.session.renderer.heldStars()) for (let o = 0; o + STELLAR_POINT_FLOATS <= block.length; o += STELLAR_POINT_FLOATS) {
      const x = block[o]! - e[0]!, y = block[o + 1]! - e[1]!, z = block[o + 2]! - e[2]!, w = -(r[6]! * x + r[7]! * y + r[8]! * z);
      if (!(w > 0)) continue;
      const u = c.width / 2 + (r[0]! * x + r[1]! * y + r[2]! * z) / w * f - px, v = c.height / 2 + (r[3]! * x + r[4]! * y + r[5]! * z) / w * f - py, off = Math.hypot(u, v), d = Math.hypot(x, y, z);
      if (off > reach) continue;
      const lum = lightOf(block[o + Word.log_amp]!), seen = lum / (d * d) / (1 + (off / 4) ** 2);
      rivals.push(seen);
      if (!(seen > 0 && seen >= most)) continue;
      const star = held(block, new Uint32Array(block.buffer, block.byteOffset, block.length), o);
      if (seen === most && best && compareStars(this.ofStar(star), this.ofStar(best)) >= 0) continue;
      most = seen;
      best = { ...star, pixels: off, distance: d };
    }
    return best && rivals.filter(x => x > .25 * most).length <= crowd ? best : null;
  }
  private heldNear(near: readonly number[], most: number) {
    const blocks = [...this.session.renderer.heldStars()], n = blocks.reduce((s, b) => s + Math.floor(b.length / STELLAR_POINT_FLOATS), 0), far = new Float32Array(n); let k = 0;
    for (const b of blocks) for (let o = 0; o + STELLAR_POINT_FLOATS <= b.length; o += STELLAR_POINT_FLOATS) far[k++] = Math.hypot(b[o]! - near[0]!, b[o + 1]! - near[1]!, b[o + 2]! - near[2]!);
    const limit = n > most ? far.slice().sort()[most - 1]! : Infinity, out: { star: HeldStar; far: number }[] = []; k = 0;
    for (const b of blocks) {
      const words = new Uint32Array(b.buffer, b.byteOffset, b.length);
      for (let o = 0; o + STELLAR_POINT_FLOATS <= b.length; o += STELLAR_POINT_FLOATS, k++) if (far[k]! <= limit) out.push({ star: held(b, words, o), far: far[k]! });
    }
    return out;
  }
  private *shiningAt(stars: Iterable<{ star: HeldStar }>): Generator<StarAt> {
    const how = this.common();
    if (!how.ok) return;
    const galaxy = this.galaxy, oldest = oldestStar(how.value);
    for (const { star } of stars) {
      const s = starOf(galaxy, this.ctx, star); if (s.light > 0) yield s;
      const d = deadBeside(galaxy, s, oldest, this.ctx); if (d?.light) yield d;
    }
  }
  nearestFirst(near: readonly number[], most: number): Iterable<StarAt> {
    return this.shiningAt(this.heldNear(near, most).sort((a, b) => a.far - b.far));
  }
  stars(near: readonly number[], most = 4000): StarAt[] {
    const out = [...this.shiningAt(this.heldNear(near, most))];
    const distance = (s: StarAt) => Math.hypot(...s.at.map((v, i) => v - near[i]!));
    return out.map(s => ({ s, distance: distance(s) })).sort((a, b) => a.distance - b.distance || compareStars(a.s, b.s))
      .slice(0, most).map(x => x.s);
  }
  ofStar(s: HeldStar): SavedSystem { return { ...starOf(this.galaxy, this.ctx, s), mass: 1, star: true }; }
  private get galaxy() { return galaxySeed(universeSeed(this.session.obs), galaxyOf(this.session)); }
  private get ctx() { return this.session.renderer.structure ?? null; }
  origins(law: Law, at: readonly number[], reachPc: number, agoS: number): Origin[] { const pc = 1000 * galaxyScale(this.session.params); return origins(this.galaxy, law, [at[0]! * pc, at[1]! * pc, at[2]! * pc], reachPc, this.session.clock.now, agoS, commonIn(this.session.obs)); }
  private found: { saved: SavedSystem; place: StarPlace | null } | null = null;
  get star(): StarAt | undefined {
    const s = this.saved; if (!this.system || !s?.star || !s.light) return undefined;
    if (this.found?.saved !== s) this.found = { saved: s, place: s.in ?? placeOf(this.galaxy, s.seed, s.at) };
    const { place } = this.found; return { seed: s.seed, at: s.at, light: s.light, age: s.age, metals: s.metals, ...s.elements && { elements: s.elements }, ...(s.crowd !== undefined ? { crowd: s.crowd } : {}), ...(s.dead ? { dead: s.dead } : {}), ...(place ? { in: place } : {}) };
  }

  get pole(): Vector3 { return this.system ? outward(this.system)([0, 0, 1]) : [0, 0, 1]; }
  around(id: string): { at: Vector3; reach: number } | null {
    const s = this.system;
    if (!s) return null;
    let up = id;
    for (let k = 0; k < 8 && bodyOf(s, up)?.about; k++) up = bodyOf(s, up)!.about!;
    const reach = Math.max(...s.bodies.filter(b => b.about === up && b.orbit && b.kind === 'planet').map(b => b.orbit!.a * (1 + b.orbit!.e)), 0) || Math.max(...s.bodies.map(b => b.orbit?.a ?? (b.fed ? 10 * b.radius : b.birth ? 1.5e13 : b.compact || b.gas ? 10 * b.radius : 0)), 1e11);
    return { at: outward(s)(places(s, this.session.clock.now).get(up)!), reach };
  }
  private chart?: { system: StarSystem; now: bigint; data: SystemMap };
  map(s = this.system, now = this.session.clock.now): SystemMap | null {
    if (!s) return null;
    if (s !== this.chart?.system || now !== this.chart.now) this.chart = { system: s, now, data: systemMap(s, now) };
    return this.chart.data;
  }
}
