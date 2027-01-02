import { BoundedMap } from '../../core/memory/cache';
import { broken } from '../../core/result';
import { noteFault } from '../../core/workers/spawn';
import { planetOf, surfaceOf } from '../../session/deep-field/dated-surface';
import { lapse } from '../../makers/land/planet-sites/living/globe';
import { wet, type Planet } from '../../makers/land/planet-sites/living/record';
import { groundRelief, type World } from '../../makers/land/planet-sites/land/ground/relief';
import { buildWorldClimate, climateRecordFromPlanet, type WorldClimate } from '../../makers/land/climate';
import { faceOf } from '../../core/math/geometry/cube';
import { fieldsWith, groundOfCell, worldFor } from '../../engine/run/fields/near';
import { lives } from '../../session/star-systems/scene';
import { causeLevel } from '../../makers/land/planet-sites/living/ground/slope-warmth';
import { growthOf } from '../../makers/life/flora/sites/grown';
import { recall } from '../../universe/census/formation';
import { openCatalogue } from '../../universe/catalogue/index';
import type { TileAt } from '../../universe/address/place-key';
import { read, type Moment } from '../../universe/time/clock';
import { cosmologyIn, NONE, sameCosmology, specIn, withLife, type Common, type Cosmology } from '../../universe/common';
import { galaxiesOf } from '../../universe/census/causes';
import { TIDE, type Packed } from '../../universe/address/field';
import type { StarPlace } from '../../universe/address/index';
import type { Address, Vec3 } from '../../universe/interface';
import { elapsedGyr, lawsAt, nowIn } from '../../universe/time/now';
import { formSystem } from '../../universe/systems/make';
import { SystemBirth } from '../../universe/systems/discs/ingredients';
import { bodyOf, stars } from '../../universe/systems/record';
import { places } from '../../universe/systems/orbits/orbit';
import { applySystem } from '../../names/change/system';
import type { UniverseChanges } from '../../names/change/updates';
import { FarStars } from '../distance/far';
import { isAddress } from '../../names/place/where';
import { inOwnCell } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/individuals';
import { isComposed } from '../../makers/cosmos/galaxy/scene/galaxy-spec';
import { specOf } from '../find/match';

export interface FieldAddress {
  seed: number;
  how?: Common;
  ticks: string;
  changes?: number;
  galaxy?: Address;
  star?: StarPlace;
  sun?: string;
  body?: string;
  ground?: TileAt;
  region?: string;
  belt?: string;
}
export interface FieldPoint {
  webMpc?: Vec3;
  discKpc?: Vec3;
  systemM?: Vec3;
  altitudeM?: number;
  depthBar?: number;
  depthM?: number;
  dir?: Vec3;
  groundLevel?: number;
}

const climates = new WeakMap<World, WorldClimate>();
export function climateOver(w: World, p: Planet): WorldClimate {
  const had = climates.get(w);
  if (had) return had;
  const high = groundRelief(w, 0), laws = { lapseKM: lapse(p), hasWater: wet(p) };
  const made = buildWorldClimate(climateRecordFromPlanet(p, w.radiusM, laws), d => high([...d]));
  climates.set(w, made);
  return made;
}

function once<T>(make: () => T) {
  let result: { value: T } | undefined;
  return () => (result ??= { value: make() }).value;
}

export class FieldSource {
  readonly sky;
  readonly far;
  // source: a slice near a corner can touch two cells along each of three axes
  private readonly tiles = new BoundedMap<string, Packed>(2 ** 3);
  readonly pullTile = (cell: Vec3) => this.tiles.getOrMake(cell.join('/'), () => this.sky.web.knot(TIDE, cell).total);
  readonly cosmos: Cosmology;
  readonly etaMpc: number;
  readonly growth: number;
  readonly how: Common;
  constructor(readonly seed: number, private readonly initial: Common = NONE, private readonly now = nowIn(initial), private readonly moment: Moment = 0n,
    private readonly changes?: UniverseChanges) {
    this.cosmos = cosmologyIn(initial);
    this.sky = openCatalogue({ seed, causes: galaxiesOf(initial) });
    this.how = lawsAt(initial, now);
    this.far = new FarStars(this.sky, seed, initial, now);
    if (sameCosmology(initial, NONE)) {
      this.etaMpc = now.eta;
      this.growth = this.cosmos.growth(this.cosmos.redshiftAtEtaMpc(this.etaMpc));
    } else {
      const ageGyr = Math.max(this.cosmos.ageGyr(40), (initial.began ?? this.cosmos.ageGyr(0)) + elapsedGyr(moment));
      const redshift = this.cosmos.redshiftAtAgeGyr(ageGyr);
      this.etaMpc = this.cosmos.etaMpc(redshift);
      this.growth = this.cosmos.growth(redshift);
    }
  }

  host(at: Omit<FieldAddress, 'seed' | 'how'>) {
    const checked = read(at.ticks);
    if (!checked.ok) broken('Field addresses have checked times');
    const time = checked.value, now = nowIn(this.initial, time);
    const sameEpoch = sameCosmology(this.initial, NONE) ? now === this.now : time === this.moment;
    const source = sameEpoch ? this : new FieldSource(this.seed, this.initial, now, time, this.changes);
    return source.atMoment(at, time);
  }

  private atMoment(at: Omit<FieldAddress, 'seed' | 'how'>, time: Moment) {
    const address = { ...at, seed: this.seed, how: this.initial };
    const record = once(() => {
      if (!at.galaxy) return;
      const result = this.sky.recordNow(at.galaxy, this.etaMpc);
      if (!result.ok) { noteFault(result.error.message, JSON.stringify(at.galaxy)); return; }
      return result.value;
    });
    const history = once(() => { const r = record(); return r && recall(r.galaxy); });
    const field = once(() => at.galaxy && this.far.field(at.galaxy));
    const disc = () => field()?.ctx;
    const regions = once(() => new Map(disc()?.hii?.clusters.map(c => [c.id, c])));
    // source: OURS, a star of the cells is told by its own cell and the plain shape of its galaxy, so that one world is opened without the whole catalogue of its galaxy
    const star = once(() => {
      const held = at.star && inOwnCell(at.star) && at.galaxy && isAddress(at.galaxy) ? record() : undefined;
      if (!held || isComposed(this.far.paramsOf(held))) return at.star && field()?.star(at.star);
      return this.far.ofCell(held, at.star!)?.star;
    });
    const birth = new SystemBirth();
    const made = once(() => {
      const entry = star();
      if (!entry) return;
      return formSystem(specIn(specOf(entry), this.how), birth);
    });
    const system = once(() => {
      const base = made(), entry = star();
      if (!base || !entry) return;
      const living = withLife(base, this.how);
      return this.changes && at.galaxy ? applySystem(this.changes, at.galaxy, entry, living).system : living;
    });
    const where = once(() => system() && places(system()!, time));
    const suns = once(() => system() && stars(system()!));
    const sun = once(() => at.sun ? suns()?.find(b => b.id === at.sun) : suns()?.[0]);
    const body = once(() => {
      const b = at.body && system() ? bodyOf(system()!, at.body) : undefined;
      return b && b.kind !== 'star' ? b : undefined;
    });
    const mix = () => body()?.mix;
    const orbitHost = () => body()?.about ?? sun()?.id;
    const planet = once(() => {
      const b = body();
      if (b && (b.mix || lives(system()!, b))) return planetOf(system()!, b, time);
    });
    const land = once(() => {
      const b = body();
      if (!b || planet()?.giant) return;
      return surfaceOf(system()!, b, time).land;
    });
    const world = once(() => land() && worldFor(land()!, body()!.radius));
    const living = () => world()?.living;
    const climate = once(() => {
      const b = body(), sys = system();
      if (!b || !sys || planet()?.giant || !(b.air > 0 || (planet()?.pressure ?? 0) > 0)) return;
      const l = living();
      if (l) return l.globe.seasonal;
      const w = world();
      const p = planetOf(sys, b, time);
      return w && p && climateOver(w, p);
    });
    const plants = once(() => living()?.grown ? growthOf(living()!) : undefined);
    const cells = new BoundedMap<string, ReturnType<typeof fieldsWith>>(8);
    function ground(dir: Vec3, level = causeLevel(body()!.radius)) {
      const { face, u, v } = faceOf(dir), side = 2 ** level;
      const cell = (x: number) => Math.min(side - 1, Math.floor((x + 1) * side / 2));
      const at = [face, cell(u), cell(v)] as const, frame = body()!.id, radiusM = body()!.radius;
      const key = [level, ...at].join('/');
      const fields = cells.getOrMake(key, () => fieldsWith([], groundOfCell(land(), radiusM, { frame, level, at })));
      return { fields, point: { body: frame, radiusM, dir } };
    }
    return { address, time, source: this, record, history, disc, regions, star, birth, system, where,
      sun, suns, body, orbitHost, mix, planet, land, world, living, climate, plants, ground };
  }
}

export type FieldHost = ReturnType<FieldSource['host']>;
export function fieldSite(host: FieldHost, point: FieldPoint) {
  const disc = host.disc;
  const radiusKpc = () => Math.hypot(point.discKpc![0], point.discKpc![1]);
  const scene = once(() => point.discKpc!.map(x => x / disc()!.units.kpcPerUnit) as Vec3);
  const forest = once(() => {
    const plants = host.plants();
    if (!plants || !point.dir) return;
    const { face, u, v } = faceOf(point.dir);
    const [x, y] = plants.causes.onFace(face, u, v);
    return { plants, face, x, y, here: plants.causes.at(face, x, y) };
  });
  const region = () => host.address.region ? host.regions().get(host.address.region) : undefined;
  return { ...host, host, point, radiusKpc, scene, forest, region };
}
export type FieldSite = ReturnType<typeof fieldSite>;
