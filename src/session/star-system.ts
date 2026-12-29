/**
 * The star system a session is at: made from its record, placed anew for every moment and eye, and handed to the renderer. A star of the galaxy has a system only from
 * the time one sets out for it. On the way the star is one of the star field's points; where the field ends in front of the eye, the system's own suns take over.
 */
import { DISCS } from '../universe/systems/hole';
import { cameraEye, cameraPlace, cameraRotationMatrix, computeAdaptiveNearClipHr, cameraFocalPx } from '../core/camera';
import { convert, type Frame } from '../core/frames';
import { draw } from '../core/chain';
import { redLight } from '../universe/systems/bodies';
import { BORN, lone, remnant } from '../universe/systems/remnant';
import { vtCellSize } from '../photometric/volume/lattice';
import { commonIn, KINDS, NONE, share, withLife, type Common } from '../universe/common';
import { DEAD, galaxySeed, placeOf, starPlace, starSeed, type StarPlace } from '../universe/address';
import { seedOf as universeSeed } from '../names/universe';
import { isCrowd } from '../names/where';
import { crowdAt } from '../photometric/scene/crowd';
import { galaxyOf } from './galaxy-scene';
import { MOST, MOST_EVER, outward, placed, systemFrame } from '../photometric/body/system';
import type { BodyScene, Sphere } from '../photometric/body/scene';
import { sceneFrame } from '../photometric/scene/frames';
import { galaxyScale } from '../photometric/scene/units';
import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../photometric/types';
import { edited, readEdits, type Edits } from '../universe/systems/edit';
import { makeSystem } from '../universe/systems/make';
import { path, places } from '../universe/systems/orbit';
import { YOUNG_DISCS } from '../universe/systems/young';
import { bodyOf, gravity, massOf, periodOf, SUN_M, type Spec, type StarSystem, type V3 } from '../universe/systems/record';
import type { StarAt } from '../names/where';
import type { GalaxyStructureContext } from '../photometric/subsystems/galaxy-field';
import type { RendererSession } from './renderer-session';
import { bentScene, readBent } from '../photometric/lens/places';
import type { Bent } from '../photometric/lens/scene';

/** What a link keeps of a system: the seed's numbers, where it stands (scene units), and what was changed. */
export interface SavedSystem extends Spec { at: V3; edits?: Edits; /** Most bodies in a picture of it, where a person chose. */ most?: number; /** Its star is one of the galaxy's own points, seen until one is near. */ star?: boolean; /** What bends its light or how one flies through it (photometric/lens/scene.ts). */ bent?: Bent; /** A bookmark of a world with imagined life has it, 0 to 1, whatever the universe's own setting is; that stays as it was. */ imagined?: number }
export interface HeldStar { at: V3; /** of the Sun's red light */ light: number; /** Gyr */ age: number; metals: number; word: number; pixels: number; distance: number }

const half = (h: number) => { const e = h >> 10 & 31, m = h & 1023, s = h & 32768 ? -1 : 1; return s * (e === 0 ? m * 2 ** -24 : (1 + m / 1024) * 2 ** (e - 15)); };
const lightOf = (a: number) => a <= -22 ? 0 : a > 20 ? a : Math.log1p(Math.exp(a));
/** One star of a block of the star field. */
export function held(b: Float32Array, words: Uint32Array, o: number): HeldStar {
  const spec = words[o + Word.spec01]!;
  return { at: [b[o]!, b[o + 1]!, b[o + 2]!], light: lightOf(b[o + Word.log_amp]!) * 1e6, age: Math.min(13.5, Math.max(1e-3, 10 ** (half(spec & 65535) - 9))), metals: Math.min(.5, Math.max(-3, half(spec >>> 16))), word: words[o + Word.seed_id]!, pixels: 0, distance: 0 };
}
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** A link's words about a system, or null when they are not sound. */
export function readSystem(x: unknown): SavedSystem | null {
  const s = x as SavedSystem | null;
  if (!s || typeof s !== 'object' || !finite(s.seed) || s.seed < 0 || s.seed > Number.MAX_SAFE_INTEGER || !finite(s.mass) || s.mass < .05 || s.mass > (s.fed ? 1e11 : 150) || s.fed !== undefined && !(finite(s.fed) && s.fed >= 1e-6 && s.fed <= 1 && s.mass >= 3) || s.disc !== undefined && !(s.fed !== undefined && Object.hasOwn(DISCS, s.disc)) || s.birth !== undefined && !(typeof s.birth === 'string' && Object.hasOwn(YOUNG_DISCS, s.birth) && (s.since === undefined || typeof s.since === 'string' && /^-?\d{1,40}$/.test(s.since))) || !finite(s.age) || s.age <= 0 || s.age > 14 || !finite(s.metals) || Math.abs(s.metals) > 4) return null;
  if (!Array.isArray(s.at) || s.at.length !== 3 || !s.at.every(v => finite(v) && Math.abs(v) < 1e3)) return null;
  const bent = s.bent === undefined ? undefined : readBent(s.bent);
  if (bent === null) return null;
  return { ...(bent ? { bent } : {}), seed: Math.floor(s.seed), mass: s.mass, age: s.age, metals: s.metals, at: [s.at[0], s.at[1], s.at[2]], ...(finite(s.stars) ? { stars: s.stars } : {}), ...(isCrowd(s.crowd) ? { crowd: s.crowd } : {}), ...(finite(s.dead) && BORN.includes(s.dead) ? { dead: s.dead } : {}), ...(finite(s.light) && s.light > 0 ? { light: s.light } : {}), ...(s.star ? { star: true } : {}), ...(share(s.imagined) ? { imagined: share(s.imagined) } : {}), ...(s.fed ? { fed: s.fed } : {}), ...(s.disc !== undefined ? { disc: s.disc } : {}), ...(s.birth ? { birth: s.birth, ...(s.since ? { since: s.since } : {}) } : {}), ...(finite(s.most) ? { most: Math.min(MOST_EVER, Math.max(2, Math.round(s.most))) } : {}), edits: readEdits(s.edits) };
}
/** What a star of a galaxy is, as the star field hands it over: its address and seed, and what its place gives it. The page and the search both ask here. */
export function starOf(galaxy: number, ctx: GalaxyStructureContext | null, s: Omit<HeldStar, 'pixels' | 'distance'>): StarAt & { in: StarPlace } {
  const place = starPlace(s.word, s.at), crowd = ctx ? { crowd: crowdAt(ctx, s.at) } : {};
  return { seed: starSeed(galaxy, place), at: s.at, light: s.light, age: Number(s.age.toPrecision(6)), metals: Number(s.metals.toPrecision(4)), ...crowd, in: place };
}

/** From this level on a star of the field stands for itself, not for many. */
const SINGLE = 6;
/**
 * The lone dead star that goes with a star of a cell, if there is one: somewhere in the same cell, as rich in metals. Its time is its own: that a disc bore stars evenly over ten billion years is OUR assumption, not a measurement; the star
 * field draws mostly young ones. Beside an old star all are old. How many there are follows from that age (systems/remnant.ts).
 */
export function deadBeside(galaxy: number, s: StarAt & { in: StarPlace }): StarAt & { in: StarPlace } | null {
  const [level, x, y, z, n] = s.in; if (level < SINGLE || n >= DEAD) return null;
  const place: StarPlace = [level, x, y, z, n + DEAD], seed = starSeed(galaxy, place), age = s.age > 5 ? s.age : Number(Math.max(.05, 10 * draw(seed, 'star.time')).toPrecision(4)), { each, birth } = lone(age);
  if (draw(seed, 'star.gone') >= each) return null;
  const mass = birth(draw(seed, 'star.born')), born = BORN.find(m => m >= mass) ?? 150, b = remnant(born, age, s.metals, draw(seed, 'star.left')), wide = vtCellSize(level), crowd = s.crowd ?? 8;
  return { age, metals: s.metals, crowd, seed, in: place, at: [x, y, z].map((c, i) => Math.fround((c + draw(seed, 'star.at', i)) * wide)) as V3, dead: born, light: b.temperature ? redLight(b.radius / SUN_M, b.temperature) : 0 };
}

export class StarSystemHost {
  saved: SavedSystem | null = null;
  /** The record with its changes, its frame, and what is in the picture of it. */
  system: StarSystem | null = null; frame: Frame | null = null; scene: BodyScene | null = null;
  /** Most bodies in a picture, suns included: what a system may cost. */
  most = MOST;
  private made: StarSystem | null = null;
  private shown = false; private key = '';
  constructor(private readonly session: RendererSession) {}

  open(saved: SavedSystem): void {
    this.made = makeSystem(saved); this.most = saved.most ?? MOST; this.saved = { ...saved, edits: { ...saved.edits } }; this.key = ''; this.all.balls = [];
    this.build();
    this.session.renderer.prepareBodies?.();
  }
  close(): void {
    if (!this.saved) return;
    this.saved = this.system = this.made = this.frame = this.scene = null; this.shown = false; this.key = '';
    this.session.setBodies(null);
  }
  private how: Common = NONE;
  private get common(): Common { const how = commonIn(this.session.obs), own = share(this.saved?.imagined); return own > how.imagined ? { ...how, imagined: own } : how; }
  private build(): void {
    this.how = this.common; this.system = withLife(edited(this.made!, this.saved!.edits ?? {}), this.how);
    this.frame = systemFrame(this.system, sceneFrame(galaxyScale(this.session.params)), this.saved!.at);
    this.key = ''; this.update();
  }
  /** Changes values of the record, or puts them back as the seed has them (undefined). The system is made again from the seed and all changes. */
  edit(changes: Record<string, number | string | undefined>): void {
    if (!this.saved) return;
    const edits: Edits = { ...this.saved.edits };
    for (const [k, v] of Object.entries(changes)) if (v === undefined) delete edits[k]; else edits[k] = v;
    this.saved = { ...this.saved, edits };
    this.build();
  }
  /** A body the next pictures must hold, faint or not: the camera is about to be put beside it. */
  keep(id: string | undefined): void { this.kept = id; this.key = ''; this.update(); this.kept = undefined; }
  private kept?: string;
  setMost(n: number): void { this.most = Math.min(MOST_EVER, Math.max(2, Math.round(n))); if (this.saved) this.saved.most = this.most; this.key = ''; this.update(); }

  /** Before each picture: the system as this moment and this eye have it. Costs a comparison while nothing moves. */
  update(): void {
    if (!this.system || !this.frame) return;
    const how = this.common; if (KINDS.some(k => how[k] !== this.how[k])) { this.build(); return; }
    const { camera, clock } = this.session, eye = this.eye(), key = JSON.stringify([String(clock.now), eye, this.most, camera.flyQuat, camera.mode]);
    if (key === this.key) return;
    this.key = key;
    const plain = placed(this.system, this.frame, clock.now, eye, this.most, this.kept), scene = this.saved?.bent ? bentScene(plain, this.saved.bent, clock.now) : plain, near = this.near(eye);
    this.scene = scene; this.shown = near;
    this.session.showSystem(scene, near);
    // The camera rode along with the ball it is at: that is no change to answer.
    this.key = JSON.stringify([String(clock.now), this.eye(), this.most, camera.flyQuat, camera.mode]);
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
  balls(): Sphere[] | undefined {
    if (!this.system) return undefined;
    const key = `${this.session.clock.now}/${JSON.stringify(this.saved!.edits)}`;
    if (this.all.key !== key || !this.all.balls.length) { const where = places(this.system, this.session.clock.now), flip = outward(this.system); this.all = { key, balls: this.system.bodies.map(b => ({ id: b.id, position: flip(where.get(b.id)!), radiusM: b.radius, temperatureK: b.temperature, ...(b.kind === 'star' ? {} : { albedo: .2 }), spin: { pole: [0, 0, 1], periodS: Math.abs(b.day) }, gravity: gravity(b) })) }; }
    return this.all.balls;
  }
  ball(id: string): Sphere | undefined { return this.balls()?.find(b => b.id === id); }

  /** The star of the galaxy under a point of the picture: of those within `reach` pixels the brightest to the eye. `crowd`: null where more than so many are about as bright. */
  starAt(px: number, py: number, reach = 12, crowd = Infinity): HeldStar | null {
    const c = this.session.camera, e = cameraEye(c), r = cameraRotationMatrix(c), f = cameraFocalPx(c) * (c.digitalZoom ?? 1); let best: HeldStar | null = null, most = 0; const rivals: number[] = [];
    for (const block of this.session.renderer.heldStars?.() ?? []) for (let o = 0; o + RADIATIVE_SPLAT_3D_FLOATS <= block.length; o += RADIATIVE_SPLAT_3D_FLOATS) {
      const x = block[o]! - e[0]!, y = block[o + 1]! - e[1]!, z = block[o + 2]! - e[2]!, w = -(r[6]! * x + r[7]! * y + r[8]! * z);
      if (!(w > 0)) continue;
      const u = c.width / 2 + (r[0]! * x + r[1]! * y + r[2]! * z) / w * f - px, v = c.height / 2 + (r[3]! * x + r[4]! * y + r[5]! * z) / w * f - py, off = Math.hypot(u, v), d = Math.hypot(x, y, z);
      if (off > reach) continue;
      const lum = lightOf(block[o + Word.log_amp]!), seen = lum / (d * d) / (1 + (off / 4) ** 2);
      rivals.push(seen);
      if (!(seen > most)) continue;
      most = seen;
      best = { ...held(block, new Uint32Array(block.buffer, block.byteOffset, block.length), o), pixels: off, distance: d };
    }
    return best && rivals.filter(x => x > .25 * most).length <= crowd ? best : null;
  }
  /** The stars of the galaxy nearest to a place of the scene, any order, each with the seed its system is made from. */
  stars(near: readonly number[], most = 4000): StarAt[] {
    const blocks = [...this.session.renderer.heldStars?.() ?? []], n = blocks.reduce((s, b) => s + Math.floor(b.length / RADIATIVE_SPLAT_3D_FLOATS), 0), far = new Float32Array(n); let k = 0;
    for (const b of blocks) for (let o = 0; o + RADIATIVE_SPLAT_3D_FLOATS <= b.length; o += RADIATIVE_SPLAT_3D_FLOATS) far[k++] = Math.hypot(b[o]! - near[0]!, b[o + 1]! - near[1]!, b[o + 2]! - near[2]!);
    const limit = n > most ? far.slice().sort()[most - 1]! : Infinity, out: StarAt[] = [], galaxy = this.galaxy; k = 0;
    for (const b of blocks) {
      const words = new Uint32Array(b.buffer, b.byteOffset, b.length);
      for (let o = 0; o + RADIATIVE_SPLAT_3D_FLOATS <= b.length; o += RADIATIVE_SPLAT_3D_FLOATS) {
        if (far[k++]! > limit || out.length >= most) continue;
        const s = starOf(galaxy, this.ctx, held(b, words, o)); if (s.light > 0) out.push(s);
        // A hole alone gives no light to find it by.
        const d = deadBeside(galaxy, s); if (d?.light) out.push(d);
      }
    }
    return out;
  }
  /** What a system of a star seen in the galaxy is made from. */
  ofStar(s: HeldStar): SavedSystem { const { in: _in, ...star } = starOf(this.galaxy, this.ctx, s); void _in; return { ...star, mass: 1, star: true }; }
  /** Seed of the galaxy one is in. */
  private get galaxy() { return galaxySeed(universeSeed(this.session.obs), galaxyOf(this.session)); }
  private get ctx() { return this.session.renderer.structure ?? null; }
  private found: { seed: number; place: StarPlace | null } | null = null;
  /** The star one is at as an address of its galaxy, also where a link led there. */
  get star(): StarAt | undefined {
    const s = this.saved; if (!s?.star || !s.light) return undefined;
    if (this.found?.seed !== s.seed) this.found = { seed: s.seed, place: placeOf(this.galaxy, s.seed, s.at) };
    const { place } = this.found; return { seed: s.seed, at: s.at, light: s.light, age: s.age, metals: s.metals, ...(s.crowd !== undefined ? { crowd: s.crowd } : {}), ...(s.dead ? { dead: s.dead } : {}), ...(place ? { in: place } : {}) };
  }

  /** The way square to the system's plane, on its frame's axes. */
  get pole(): V3 { return this.system ? outward(this.system)([0, 0, 1]) : [0, 0, 1]; }
  /** What a body's planets circle, a star or a close pair: its place, and how far the planets go. */
  around(id: string): { at: V3; reach: number } | null {
    const s = this.system;
    if (!s) return null;
    let up = id;
    for (let k = 0; k < 8 && bodyOf(s, up)?.about; k++) up = bodyOf(s, up)!.about!;
    const reach = Math.max(...s.bodies.filter(b => b.about === up && b.orbit && b.kind === 'planet').map(b => b.orbit!.a * (1 + b.orbit!.e)), 0) || Math.max(...s.bodies.map(b => b.orbit?.a ?? (b.fed ? 10 * b.radius : b.birth ? 1.5e13 : 0)), 1e11);
    return { at: outward(s)(places(s, this.session.clock.now).get(up)!), reach };
  }
  /** For the map: orbits as places in m on the system's axes, with names, and the belts as pairs of circles. Data only; the interface draws. */
  map(s = this.system): SystemMap | null {
    if (!s) return null;
    const flip = outward(s), where = places(s, this.session.clock.now), at = (id: string) => flip(where.get(id)!), from = (id: string | null, p: V3[]) => { const c = id ? at(id) : [0, 0, 0]; return p.map(q => { const v = flip(q); return [v[0] + c[0]!, v[1] + c[1]!, v[2] + c[2]!] as V3; }); };
    const orbits: OrbitLine[] = s.bodies.filter(b => b.orbit).map(b => ({ id: b.id, name: b.name, kind: b.kind, about: b.about!, points: from(b.about, path(s, b.about, b.orbit!, b.orbit!.e > .7 ? 192 : 96)), days: periodOf(s, b.id) / 86400 }));
    for (const p of s.pairs) for (const [k, m] of p.members.entries()) {
      const whole = p.members.map(x => massOf(s, x)), part = (k ? whole[0]! : -whole[1]!) / (whole[0]! + whole[1]!);
      orbits.push({ id: m, name: bodyOf(s, m)?.name ?? `Stars ${[...m].join(' and ')}`, kind: 'star', about: p.id, points: from(p.id, path(s, null, p.orbit).map(v => [v[0] * part, v[1] * part, v[2] * part])), days: periodOf(s, p.id) / 86400 });
    }
    const belts = s.belts.map(b => ({ id: b.id, name: b.name, edges: [b.inner, b.outer].map(a => from(b.about, path(s, b.about, { a, e: 0, inc: b.inc, node: b.node, peri: 0, phase: 0 }))) as [V3[], V3[]] }));
    return { orbits, belts, bodies: s.bodies.map(b => ({ id: b.id, name: b.name, kind: b.kind, make: b.make, at: at(b.id), radius: b.radius, about: b.about })) };
  }
}
export interface OrbitLine { id: string; name: string; kind: string; about: string; points: V3[]; days: number }
export interface SystemMap { orbits: OrbitLine[]; belts: { id: string; name: string; edges: [V3[], V3[]] }[]; bodies: { id: string; name: string; kind: string; make: string; at: V3; radius: number; about: string | null }[] }
