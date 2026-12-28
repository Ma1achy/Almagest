import { broken } from '../../core/result';
import { noteFault } from '../../core/workers/spawn';
import { livingPlanet } from '../../makers/land/planet-sites/living/of-body';
import { lapse } from '../../makers/land/planet-sites/living/globe';
import { wet, type Planet } from '../../makers/land/planet-sites/living/record';
import { groundHeight, type World } from '../../makers/land/planet-sites/land/ground/relief';
import { buildWorldClimate, climateRecordFromPlanet, type WorldClimate } from '../../makers/land/terrain-processes/climate';
import { faceOf } from '../../core/math/cube';
import { fieldsWith, groundOfCell, worldFor } from '../../engine/run/fields/near';
import { landOf, lives } from '../../session/star-systems/scene';
import { causeLevel } from '../../makers/land/planet-sites/living/ground/causes';
import { growthOf } from '../../makers/life/flora/sites/grown';
import { recall } from '../../universe/census/formation';
import { openCatalogue } from '../../universe/catalogue/index';
import { read, type Moment } from '../../universe/time/clock';
import { NONE, specIn, withLife, type Common } from '../../universe/common';
import { defaultCosmology } from '../../core/physics/cosmology';
import { TIDE, type Packed } from '../../universe/address/field';
import type { StarPlace } from '../../universe/address/index';
import type { Address, Vec3 } from '../../universe/interface';
import { lawsAt, nowIn } from '../../universe/time/now';
import { formSystem } from '../../universe/systems/make';
import { SystemBirth } from '../../universe/systems/discs/ingredients';
import { bodyOf, stars } from '../../universe/systems/record';
import { places } from '../../universe/systems/orbits/orbit';
import { FarStars } from '../distance/far';
import { specOf } from '../find';

export interface FieldAddress {
  seed: number;
  how?: Common;
  ticks: string;
  galaxy?: Address;
  star?: StarPlace;
  sun?: string;
  body?: string;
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
  const high = groundHeight(w, 0), laws = { lapseKM: lapse(p), hasWater: wet(p) };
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
  private readonly tiles = new Map<string, Packed>();
  readonly pullTile = (cell: Vec3) => {
    const key = cell.join('/');
    const packed = this.tiles.get(key) ?? this.sky.web.knot(TIDE, cell).total;
    this.tiles.delete(key);
    this.tiles.set(key, packed);
    // source: a slice near a corner can touch two cells along each of three axes
    if (this.tiles.size > 2 ** 3) this.tiles.delete(this.tiles.keys().next().value!);
    return packed;
  };
  readonly etaMpc;
  readonly growth;
  readonly how: Common;
  constructor(readonly seed: number, private readonly initial: Common = NONE, private readonly now = nowIn(initial)) {
    this.sky = openCatalogue({ seed });
    this.how = lawsAt(initial, now);
    this.far = new FarStars(this.sky, seed, initial, now);
    this.etaMpc = now.eta;
    this.growth = defaultCosmology().growth(defaultCosmology().redshiftAtEtaMpc(this.etaMpc));
  }

  host(at: Omit<FieldAddress, 'seed' | 'how'>) {
    const checked = read(at.ticks);
    if (!checked.ok) broken('Field addresses have checked times');
    const time = checked.value, now = nowIn(this.initial, time);
    const source = now === this.now ? this : new FieldSource(this.seed, this.initial, now);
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
    const star = once(() => at.star && field()?.star(at.star));
    const birth = new SystemBirth();
    const made = once(() => {
      const entry = star();
      if (!entry) return;
      return formSystem(specIn(specOf(entry), this.how), birth);
    });
    const system = once(() => made() && withLife(made()!, this.how));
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
      if (b) return b.mix ? livingPlanet(system()!, b) : lives(system()!, b)?.planet;
    });
    const land = once(() => {
      const b = body();
      if (!b || planet()?.giant) return;
      return lives(system()!, b)?.land ?? landOf(system()!, b);
    });
    const world = once(() => land() && worldFor(land()!, body()!.radius));
    const living = () => world()?.living;
    const climate = once(() => {
      const b = body(), sys = system();
      if (!b || !sys || planet()?.giant || !(b.air > 0 || (planet()?.pressure ?? 0) > 0)) return;
      const l = living();
      if (l) return l.globe.seasonal;
      const w = world();
      return w && climateOver(w, livingPlanet(sys, b));
    });
    const plants = once(() => living()?.grown ? growthOf(living()!) : undefined);
    const cells = new Map<string, ReturnType<typeof fieldsWith>>();
    function ground(dir: Vec3, level = causeLevel(body()!.radius)) {
      const { face, u, v } = faceOf(dir), side = 2 ** level;
      const cell = (x: number) => Math.min(side - 1, Math.floor((x + 1) * side / 2));
      const at = [face, cell(u), cell(v)] as const, frame = body()!.id, radiusM = body()!.radius;
      const key = [level, ...at].join('/');
      if (!cells.has(key)) {
        const ground = groundOfCell(land(), radiusM, { frame, level, at });
        cells.set(key, fieldsWith([], ground));
        if (cells.size > 8) cells.delete(cells.keys().next().value!);
      }
      return { fields: cells.get(key)!, point: { body: frame, radiusM, dir } };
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
  return { ...host, point, radiusKpc, scene, forest, region };
}
export type FieldSite = ReturnType<typeof fieldSite>;
