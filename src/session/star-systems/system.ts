import { elements, totalMass } from '../../universe/elements';
import { starElements } from './elements';
/**
 * The star system a session is at: made from its record, placed anew for every moment and eye, and handed to the renderer. A star of the galaxy has a system only from
 * the time one sets out for it. On the way the star is one of the star field's points; where the field ends in front of the eye, the system's own suns take over.
 */
import { DISCS } from '../../universe/systems/stars/hole';
import { cameraEye, cameraPlace, cameraRotationMatrix, computeAdaptiveNearClipHr, cameraFocalPx } from '../../core/camera/state';
import { convert, type Frame } from '../../core/camera/frames';
import { commonIn, KINDS, NONE, oldestStar, sameLaws, share, specIn, withLife, type Common } from '../../universe/common';
import { origins, type Law, type Origin } from '../../universe/web/origins';
import { lawsAt, nowIn } from '../../universe/time/now';
import { galaxySeed, isPlace, placeOf, type StarPlace } from '../../universe/address/index';
import { seedOf as universeSeed } from '../../names/universe';
import { compareStars, isCrowd } from '../../names/place/where';
import { BORN } from '../../universe/systems/stars/remnant';
import { galaxyOf } from '../galaxy/scene';
import { MOST, MOST_EVER, outward, placed, systemFrame } from '../../engine/worlds/system/index';
import type { BodyScene, Sphere } from '../../engine/worlds/scene';
import { galaxyScale } from '../../makers/galaxy/scene/units';
import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../../makers/galaxy/types';
import type { Edits } from '../../universe/systems/edit';
import { applySystem, editSystem } from '../../names/change/system';
import type { UniverseChanges } from '../../names/change/updates';
import { systemOf } from '../../engine/worlds/system/work';
import type { Moment } from '../../universe/time/clock';
import { places } from '../../universe/systems/orbits/orbit';
import { YOUNG_DISCS } from '../../universe/systems/stars/young';
import { isSun } from '../../universe/systems/stars/suns';
import { isCompact } from '../../universe/systems/stars/compact';
import { isPair } from '../../universe/systems/stars/feeding';
import { isGassy } from '../../universe/systems/air/gassy';
import { systemMap, type SystemMap } from '../map/system';
import { bodyOf, gravity, type Spec, type StarSystem, type V3 } from '../../universe/systems/record';
import type { StarAt } from '../../names/place/where';
import type { CameraState, FlightFrames } from '../../core/camera/state';
import type { UniverseClock } from '../../universe/time/clock';
import type { ClusterNebulaAnchor, GalaxyStructureContext } from '../../makers/galaxy/subsystems/disc-pattern';
import type { ObsState, ProceduralGalaxyParams } from '../../makers/galaxy/types';
import { deadBeside, held, lightOf, starOf, type HeldStar } from '../star';
export { type HeldStar } from '../star';
import { bentScene, readBent } from '../../engine/light/lens/view/places';
import type { Bent } from '../../engine/light/lens/view/scene';

/** What a link keeps of a system: the seed's numbers, where it stands (scene units), and what was changed. */
export interface SavedSystem extends Spec { at: V3; in?: StarPlace; /** Most bodies in a picture of it, where a person chose. */ most?: number; /** Its star is one of the galaxy's own points, seen until one is near. */ star?: boolean; /** What bends its light or how one flies through it (engine/light/lens/view/scene.ts). */ bent?: Bent; /** A bookmark of a world with imagined life has it, 0 to 1, whatever the universe's own setting is; that stays as it was. */ imagined?: number }

const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** A link's words about a system, or null when they are not sound. */
export function readSystem(x: unknown): SavedSystem | null {
  const s = x as SavedSystem | null;
  if (!s || typeof s !== 'object' || !finite(s.seed) || s.seed < 0 || s.seed > Number.MAX_SAFE_INTEGER || !finite(s.mass) || s.mass < .05 || s.mass > (s.fed ? 1e11 : 150) || s.fed !== undefined && !(finite(s.fed) && s.fed >= 1e-6 && s.fed <= 1 && s.mass >= 3) || s.disc !== undefined && !(s.fed !== undefined && Object.hasOwn(DISCS, s.disc)) || s.birth !== undefined && !(typeof s.birth === 'string' && Object.hasOwn(YOUNG_DISCS, s.birth) && (s.since === undefined || typeof s.since === 'string' && /^-?\d{1,40}$/.test(s.since))) || s.compact !== undefined && !((isCompact(s.compact) || isPair(s.compact) || isGassy(s.compact) || isSun(s.compact)) && (s.since === undefined || typeof s.since === 'string' && /^-?\d{1,40}$/.test(s.since))) || !finite(s.age) || s.age <= 0 || s.age > 14 || !finite(s.metals) || Math.abs(s.metals) > 4) return null;
  if (!Array.isArray(s.at) || s.at.length !== 3 || !s.at.every(v => finite(v) && Math.abs(v) < 1e3)) return null;
  if (s.elements !== undefined && (!s.elements || !elements.every(e => finite(s.elements![e]) && s.elements![e] >= 0)
    || !s.elements.H || !s.elements.Fe || Math.abs(totalMass(s.elements) - 1) > 1e-12)) return null;
  const bent = s.bent === undefined ? undefined : readBent(s.bent);
  if (bent === null) return null;
  if (s.in !== undefined && !isPlace(s.in)) return null;
  return { ...s.in && { in: s.in }, ...(bent ? { bent } : {}), seed: Math.floor(s.seed), mass: s.mass, age: s.age, metals: s.metals, ...s.elements && { elements: s.elements }, at: [s.at[0], s.at[1], s.at[2]], ...(finite(s.stars) ? { stars: s.stars } : {}), ...(isCrowd(s.crowd) ? { crowd: s.crowd } : {}), ...(finite(s.dead) && BORN.includes(s.dead) ? { dead: s.dead } : {}), ...(finite(s.light) && s.light > 0 ? { light: s.light } : {}), ...(s.star ? { star: true } : {}), ...(share(s.imagined) ? { imagined: share(s.imagined) } : {}), ...(s.fed ? { fed: s.fed } : {}), ...(s.disc !== undefined ? { disc: s.disc } : {}), ...(s.birth ? { birth: s.birth, ...(s.since ? { since: s.since } : {}) } : {}), ...(s.compact ? { compact: s.compact, ...(s.since ? { since: s.since } : {}) } : {}), ...(finite(s.most) ? { most: Math.min(MOST_EVER, Math.max(2, Math.round(s.most))) } : {}) };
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
  /** The record with its changes, its frame, and what is in the picture of it. */
  system: StarSystem | null = null; frame: Frame | null = null; scene: BodyScene | null = null;
  /** Most bodies in a picture, suns included: what a system may cost. */
  most = MOST;
  private made: StarSystem | null = null;
  private shown = false; private key = '';
  private openAddress: { galaxy: ReturnType<typeof galaxyOf>; star: StarAt } | null = null;
  constructor(private readonly session: Visit) {}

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
  open(saved: SavedSystem): void {
    saved = this.withElements(saved);
    this.make(saved); this.most = saved.most ?? MOST;
    this.openAddress = this.addressOf(saved);
    this.saved = saved; this.key = ''; this.all.balls = [];
    this.build();
  }
  get edits(): Edits { return !this.plain && this.openAddress && this.session.changes.systemEdits(this.openAddress.galaxy, this.openAddress.star) || {}; }
  get address() { return this.openAddress; }
  private plain = false;
  asSeeded(on: boolean): void { if (this.plain !== on) { this.plain = on; if (this.saved) this.build(); } }
  close(): void {
    if (!this.saved) return;
    this.saved = this.system = this.made = this.frame = this.scene = this.openAddress = null; this.shown = false; this.plain = false; this.key = '';
    this.session.setBodies(null);
  }
  private how: Common = NONE;
  /** A star of the galaxy goes by the causes of its universe; a system somebody set up is as it was set up. */
  private make(saved: SavedSystem): void { this.how = this.common; this.made = seedSystem(saved, this.how); }
  private get common(): Common { const base = commonIn(this.session.obs), how = lawsAt(base, nowIn(base, this.session.clock.now)), own = share(this.saved?.imagined); return own > how.imagined ? { ...how, imagined: own } : how; }
  private build(): void {
    this.all.balls = []; this.how = this.common;
    const at = this.openAddress!, next = this.plain ? this.made! : applySystem(this.session.changes, at.galaxy, at.star, this.made!).system;
    this.system = withLife(next, this.how);
    this.frame = systemFrame(this.system, this.session.flightFrames().scene, this.saved!.at);
    this.built = this.session.changes.key + this.session.changes.version;
    this.key = ''; this.update();
  }
  private built = '';
  refresh(): void { if (this.saved) this.build(); }
  edit(changes: Record<string, number | string | undefined>, drag = false): void {
    if (!this.openAddress) return;
    this.plain = false;
    editSystem(this.session.changes, this.openAddress.galaxy, this.openAddress.star, changes, this.made!, drag);
    this.build();
  }
  /** A body the next pictures must hold, faint or not: the camera is about to be put beside it. */
  keep(id: string | undefined): void { this.kept = id; this.key = ''; this.update(); this.kept = undefined; }
  private kept?: string;
  setMost(n: number): void { this.most = Math.min(MOST_EVER, Math.max(2, Math.round(n))); if (this.saved) this.saved.most = this.most; this.key = ''; this.update(); }

  /** Before each picture: the system as this moment and this eye have it. Costs a comparison while nothing moves. */
  update(): void {
    if (!this.system || !this.frame) return;
    const how = this.common, other = !sameLaws(how, this.how); if (other || KINDS.some(k => how[k] !== this.how[k])) { if (other) this.make(this.saved!); this.build(); return; }
    if (this.built !== this.session.changes.key + this.session.changes.version) { this.build(); return; }
    const { camera, clock } = this.session, eye = this.eye(), key = JSON.stringify([String(clock.now), eye, this.most, cameraFocalPx(camera), camera.flyQuat, camera.mode]);
    if (key === this.key) return;
    this.key = key;
    const scene = this.sceneAt(clock.now, eye), near = this.near(eye);
    this.scene = scene; this.shown = near;
    this.session.showSystem(scene, near);
    // The camera rode along with the ball it is at: that is no change to answer.
    this.key = JSON.stringify([String(clock.now), this.eye(), this.most, cameraFocalPx(camera), camera.flyQuat, camera.mode]);
  }
  sceneAt(time: Moment, eye = this.eye()) {
    const plain = placed(this.system!, this.frame!, time, eye, this.most, this.kept, {
      focalPx: cameraFocalPx(this.session.camera), before: this.scene?.frame === this.frame ? this.scene.spheres : [],
    });
    const scene = this.saved?.bent ? bentScene(plain, this.saved.bent, time) : plain;
    if (this.saved?.star) scene.of = this.saved.in;
    const lies = this.scene?.small?.filter(t => t.name && scene.spheres.some(b => b.id === t.on)); if (lies?.length) scene.small = [...(scene.small ?? []).filter(t => !t.name), ...lies];
    return scene;
  }
  get inPicture() { return this.shown; }
  private eye(): V3 {
    const c = this.session.camera, frames = this.session.flightFrames(), at = c.mode === 'fly' && c.place ? cameraPlace(c, frames) : { frame: frames.scene, cell: [0, 0, 0] as V3, offset: [...cameraEye(c)] as V3 };
    return convert(at, this.frame!).offset;
  }
  /** Has the star field's own point of this star gone from before the eye? It is drawn from the near limit on. */
  private near(eye: V3): boolean {
    if (!this.saved!.star || this.saved!.dead) return true;
    const c = this.session.camera, r = cameraRotationMatrix(c), e = cameraEye(c), d = this.saved!.at.map((x, i) => x - e[i]!), depth = -(r[6]! * d[0]! + r[7]! * d[1]! + r[8]! * d[2]!), limit = Math.max(computeAdaptiveNearClipHr(c, this.session.renderer.getStructureAnchors()), 1.5e-4);
    return Math.hypot(...eye) < this.frame!.radius || depth <= limit;
  }

  private all: { key: string; balls: Sphere[] } = { key: '', balls: [] };
  /** Every body of the record as a plain ball at this moment, also those too faint for the picture. */
  balls(now = this.session.clock.now): Sphere[] | undefined {
    if (!this.system) return undefined;
    const key = `${now}/${this.built}`;
    if (this.all.key !== key || !this.all.balls.length) { const where = places(this.system, now), flip = outward(this.system); this.all = { key, balls: this.system.bodies.map(b => ({ id: b.id, position: flip(where.get(b.id)!), radiusM: b.radius, temperatureK: b.temperature, ...(b.kind === 'star' ? {} : { albedo: .2 }), spin: { pole: [0, 0, 1], periodS: Math.abs(b.day) }, gravity: gravity(b) })) }; }
    return this.all.balls;
  }
  ball(id: string): Sphere | undefined { return this.balls()?.find(b => b.id === id); }

  /** The star of the galaxy under a point of the picture: of those within `reach` pixels the brightest to the eye. `crowd`: null where more than so many are about as bright. */
  starAt(px: number, py: number, reach = 12, crowd = Infinity): HeldStar | null {
    const c = this.session.camera, e = cameraEye(c), r = cameraRotationMatrix(c), f = cameraFocalPx(c) * (c.digitalZoom ?? 1); let best: HeldStar | null = null, most = 0; const rivals: number[] = [];
    for (const block of this.session.renderer.heldStars()) for (let o = 0; o + RADIATIVE_SPLAT_3D_FLOATS <= block.length; o += RADIATIVE_SPLAT_3D_FLOATS) {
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
  /** The stars of the galaxy nearest to a place of the scene, any order, each with the seed its system is made from. */
  stars(near: readonly number[], most = 4000): StarAt[] {
    const blocks = [...this.session.renderer.heldStars()], n = blocks.reduce((s, b) => s + Math.floor(b.length / RADIATIVE_SPLAT_3D_FLOATS), 0), far = new Float32Array(n); let k = 0;
    for (const b of blocks) for (let o = 0; o + RADIATIVE_SPLAT_3D_FLOATS <= b.length; o += RADIATIVE_SPLAT_3D_FLOATS) far[k++] = Math.hypot(b[o]! - near[0]!, b[o + 1]! - near[1]!, b[o + 2]! - near[2]!);
    const limit = n > most ? far.slice().sort()[most - 1]! : Infinity, out: StarAt[] = [], galaxy = this.galaxy, oldest = oldestStar(this.common); k = 0;
    for (const b of blocks) {
      const words = new Uint32Array(b.buffer, b.byteOffset, b.length);
      for (let o = 0; o + RADIATIVE_SPLAT_3D_FLOATS <= b.length; o += RADIATIVE_SPLAT_3D_FLOATS) {
        if (far[k++]! > limit) continue;
        const s = starOf(galaxy, this.ctx, held(b, words, o)); if (s.light > 0) out.push(s);
        // A hole alone gives no light to find it by.
        const d = deadBeside(galaxy, s, oldest, this.ctx); if (d?.light) out.push(d);
      }
    }
    const distance = (s: StarAt) => Math.hypot(...s.at.map((v, i) => v - near[i]!));
    return out.map(s => ({ s, distance: distance(s) })).sort((a, b) => a.distance - b.distance || compareStars(a.s, b.s))
      .slice(0, most).map(x => x.s);
  }
  /** What a system of a star seen in the galaxy is made from. */
  ofStar(s: HeldStar): SavedSystem { return { ...starOf(this.galaxy, this.ctx, s), mass: 1, star: true }; }
  /** Seed of the galaxy one is in. */
  private get galaxy() { return galaxySeed(universeSeed(this.session.obs), galaxyOf(this.session)); }
  private get ctx() { return this.session.renderer.structure ?? null; }
  /** Where life that spreads began near a star of this galaxy, `at` in scene units (universe/web/origins.ts): in the last `agoS` seconds of the clock. */
  origins(law: Law, at: readonly number[], reachPc: number, agoS: number): Origin[] { const pc = 1000 * galaxyScale(this.session.params); return origins(this.galaxy, law, [at[0]! * pc, at[1]! * pc, at[2]! * pc], reachPc, this.session.clock.now, agoS, commonIn(this.session.obs)); }
  private found: { saved: SavedSystem; place: StarPlace | null } | null = null;
  /** The star one is at as an address of its galaxy, also where a link led there. */
  get star(): StarAt | undefined {
    const s = this.saved; if (!s?.star || !s.light) return undefined;
    if (this.found?.saved !== s) this.found = { saved: s, place: s.in ?? placeOf(this.galaxy, s.seed, s.at) };
    const { place } = this.found; return { seed: s.seed, at: s.at, light: s.light, age: s.age, metals: s.metals, ...s.elements && { elements: s.elements }, ...(s.crowd !== undefined ? { crowd: s.crowd } : {}), ...(s.dead ? { dead: s.dead } : {}), ...(place ? { in: place } : {}) };
  }

  /** The way square to the system's plane, on its frame's axes. */
  get pole(): V3 { return this.system ? outward(this.system)([0, 0, 1]) : [0, 0, 1]; }
  /** What a body's planets circle, a star or a close pair: its place, and how far the planets go. */
  around(id: string): { at: V3; reach: number } | null {
    const s = this.system;
    if (!s) return null;
    let up = id;
    for (let k = 0; k < 8 && bodyOf(s, up)?.about; k++) up = bodyOf(s, up)!.about!;
    const reach = Math.max(...s.bodies.filter(b => b.about === up && b.orbit && b.kind === 'planet').map(b => b.orbit!.a * (1 + b.orbit!.e)), 0) || Math.max(...s.bodies.map(b => b.orbit?.a ?? (b.fed ? 10 * b.radius : b.birth ? 1.5e13 : b.compact || b.gas ? 10 * b.radius : 0)), 1e11);
    return { at: outward(s)(places(s, this.session.clock.now).get(up)!), reach };
  }
  /** For the map: orbits as places in m on the system's axes, with names, and the belts as pairs of circles. Data only; the interface draws. */
  private chart?: { system: StarSystem; now: bigint; data: SystemMap };
  /** `now`: the moment drawn, which may be behind the clock while a picture is made. */
  map(s = this.system, now = this.session.clock.now): SystemMap | null {
    if (!s) return null;
    if (s !== this.chart?.system || now !== this.chart.now) this.chart = { system: s, now, data: systemMap(s, now) };
    return this.chart.data;
  }
}
