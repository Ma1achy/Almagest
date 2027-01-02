import { RowRoom, type FreePlaces } from '../engine/render/debug-picture/rows/places';
import { siteGridOnly } from '../makers/land/planet-sites/site-place';
import type { LandingWish } from './things/landing';
import { heard } from '../core/workers/spawn';
import type { Take, UniverseAsked } from '../universe/address/faces';
import type { Moment } from '../universe/time/clock';
import type { BareRequest } from '../engine/render/frame/choice';
import { designPlace } from '../engine/render/level/system';
import { broken } from '../core/result';
import type { UnitInterval } from '../core/units';
import { Arrival } from '../engine/run/level/gives-way';
import type { Passing } from '../engine/run/level/passing';
import { holds, placeKey, placeParts, type PlaceKey } from '../universe/address/place-key';
import { globeOf, held, heldGlobes, keyOf, mapNote, type MapNote } from '../makers/land/planet-sites/living/ground/relief';
import type { Planet } from '../makers/land/planet-sites/living/record';
import type { Page } from '../makers/land/planet-sites/land/pack';
import type { PageMaker } from '../kinds/land/planet/land/page/maker';
import type { Patch } from '../kinds/land/planet/land/ground/patch';
import type { Land } from '../makers/land/planet-sites/land/ground/relief';
import { groundOf } from '../engine/simulate/surface/frame';
import type { GroundBody, SystemView } from '../engine/render/level/system';
import type { Cell, WorldLevel } from '../engine/render/level/world';
import { convert, type FramePosition, type Frame, type Vec3 } from '../core/physics/frames/coordinates';
import { cameraFocalPx } from '../engine/render/camera/flight/state';
import type { EyeThen } from '../engine/render/frame/choice';
import { FramesNow } from '../engine/render/camera/flight/frames-now';
import { existingWork, makeWorkMemory, work } from '../engine/run/jobs/index';
import type { Jobs, Reason } from '../engine/run/jobs/queue';
import { WORLD_GLOBE_START_PX } from '../engine/run/level/field-levels';
import { Setbacks } from '../engine/run/jobs/setbacks';
import type { GroundView } from '../kinds/land/planet/land/ground/ask';
import { FlatGround, pagesIn, rowsIn, RESTING_ROWS, pageRequest, root, type GroundDelivery, type GroundPatch, type PatchView } from './things/ground';

interface PatchCell extends Cell { patch: GroundPatch; readonly tile: GroundPatch['name']; readonly radiusM: number; frame: Frame; ground: FlatGround; view: GroundView }

// source: tools/perf/filling.test.ts: a horizon of 2,000 patches takes six makers a second; what is made for later has left the table again
const GROUND_S = 5;
// source: ESTIMATE, a short look away from every ground; what lay on the chip lies there still while no other ground asks for the room
const STAYS_S = 2;

const gasLand = (planet: Planet): Land => ({ seed: planet.seed, gravity: planet.gravity, oldestGyr: Math.min(3.9, planet.age), planet });

function surface({ land, planet }: GroundBody['sphere']) {
  return land ?? (planet?.giant ? gasLand(planet) : undefined);
}

const groundKey = (id: string, radiusM: number, land: Land, depth?: number) => JSON.stringify([id, radiusM, land, depth]);

export class FlatBodies {
  private nowS = 0;
  private passes?: Passing;
  // source: OURS, by the body's own address; one that left the view is new again when it comes back
  private comes = new Map<string, { arrival: Arrival; picture: number }>();
  private picture = 0;
  arriving = 0;
  private room = new RowRoom();
  private mostPages = pagesIn();
  private searchFault?: string;
  private readonly nearby = new Map<string, PageMaker<Page | Patch>>();
  readonly ledger;
  private readonly active = new Set<string>();
  private readonly left = new Map<string, number>();
  private readonly keep = new Map<string, Frame>();
  private readonly loadingGlobes = new Map<string, number>();
  private readonly globesAhead = new Map<string, number>();
  readonly balls: string[] = [];
  private readonly setbacks = new Setbacks();
  private ahead: readonly (EyeThen & { chosen?: boolean })[] = [];
  private readonly views = new Map<string, (GroundView & { chosen?: boolean })[]>();
  patches = 0; late = 0; unmade = 0;
    levels: Record<number, number> = {};
  constructor(private readonly wake: (pages?: GroundDelivery[], map?: MapNote) => void,
    private readonly maker: () => PageMaker<Page | Patch>,
    private readonly jobs: () => Jobs | undefined = existingWork) {
    this.ledger = jobs()?.memory ?? makeWorkMemory();
  }

  get landings() {
    return [...this.active].map(key => {
      const ground = this.ground(key);
      return { frame: this.keep.get(key)?.id, ...ground.landing.report(), heightMoves: ground.terms.moves, largestPx: ground.terms.largestPx };
    }).filter(row => row.needed);
  }
  get standingFrom() { return Object.fromEntries([...this.active].map(key => [this.keep.get(key)?.id ?? key, this.ground(key).standingFrom()])); }
  get refining() { return [...this.active].some(key => this.ground(key).late > 0); }
  get passing() { return [...this.active].some(key => this.ground(key).passing); }
  get roomWaits() {
    const all = [...this.active].map(key => this.ground(key).waitsForRoom(this.nowS));
    return { pages: all.reduce((sum, { pages }) => sum + pages, 0), longestS: Math.max(0, ...all.map(({ longestS }) => longestS)) };
  }
  get sheets() { return [...this.active].reduce((sum, key) => sum + this.ground(key).sheets, 0); }
  get opening() { return [...this.active].flatMap(key => this.ground(key).opening); }
  get grounds() { return [...this.active].map(key => { const ground = this.ground(key), { radiusM, land: { planet } } = ground; return { frame: this.keep.get(key)?.id ?? key, planet, radiusM, globe: planet && held(planet, radiusM), eyeOverM: ground.eyeOverM, stages: ground.stages.rows, fields: ground.shownFields }; }); }
  get raised() { return [...this.active].flatMap(key => { const raised = this.ground(key).raised, frame = this.keep.get(key)?.id; return raised && frame ? [{ frame, ...raised }] : []; }); }
  get retries() { return [...this.setbacks.retries, ...[...this.active].flatMap(key => this.ground(key).retries.map(row => ({ ...row, frame: this.keep.get(key)?.id })))]; }
  get faults() { return [...this.searchFault ? [this.searchFault] : [], ...[...this.active].flatMap(key => this.ground(key).faults), ...this.setbacks.told.map(text => 'world ' + text)]; }

  private ground(key: string) {
    const value = this.ledger.get(key);
    return value instanceof FlatGround ? value : broken('Keep visible ground pinned until it leaves the picture');
  }

  get maps() { return heldGlobes(); }
  get swapped() { return [...this.active].reduce((sum, key) => { const ground = this.ground(key); return { patches: sum.patches + ground.swaps, share: sum.share + ground.swapShare }; }, { patches: 0, share: 0 }); }
  get loading() { return this.loadingGlobes.size; }
  get waiting() { return this.loadingGlobes.size + this.balls.length; }

  private ensureGlobe(planet: Planet, radiusM: number, reason: Reason, radiusPx: number): boolean {
    if (planet.giant || held(planet, radiusM)) return true;
    if (typeof Worker === 'undefined' && !this.jobs()) {
      globeOf(planet, radiusM);
      const map = mapNote({ planet }, radiusM);
      if (map) this.wake(undefined, map);
      return true;
    }
    const k = keyOf(planet, radiusM);
    const visible = reason === 'screen', loading = visible ? this.loadingGlobes : this.globesAhead;
    if (loading.has(k)) loading.set(k, Math.max(loading.get(k)!, radiusPx));
    else if (!this.setbacks.waits(k)) {
      loading.set(k, radiusPx);
      void import('../kinds/land/planet/requests').then(({ climateOf }) => climateOf(this.jobs() ?? work(), planet, radiusM, reason, undefined, () => loading.get(k)!)).then(() => {
        this.setbacks.over(k);
        if (!visible) return;
        loading.delete(k);
        this.globesAhead.delete(k);
        this.wake(undefined, mapNote({ planet }, radiusM) ?? undefined);
      }, (why: unknown) => {
        loading.delete(k);
        this.setbacks.add(k, String(why), () => this.wake());
      });
    }
    return false;
  }

  preload({ frame, land, radiusM, asked }: LandingWish, take?: Take, universe?: UniverseAsked) {
    const key = groundKey(frame, radiusM, land);
    const saved = this.ledger.get(key, false);
    if (saved instanceof FlatGround) {
      saved.landing.restart();
      return;
    }
    const source = take && { universe, take, asked, roofReady: () => false };
    const ground = new FlatGround(land, radiusM, this.wake, this.maker(), undefined, source);
    this.ledger.put(key, ground, { pinned: false, ms: ground.costMs, bytes: ground.bytes });
    ground.prepare(0, undefined, this.nowS);
    if (land.planet) this.ensureGlobe(land.planet, radiusM, 'chosen', 0);
  }

  level(patches?: PatchView, depthBar?: number, dated?: { universe?: UniverseAsked; take: Take; moment: Moment }, debug?: BareRequest['debug']): WorldLevel<PatchCell, GroundBody> {
    return {
      steady: true,
      here: ({ sphere, own, view, address, place, distanceM, system }) => {
        const { radiusM, planet } = sphere, land = surface(sphere);
        if (!land || !own || !view) return [];
        const depth = land.planet?.giant ? depthBar : undefined;
        const radiusPx = radiusM * view.focalPx / Math.max(distanceM, 1);
        const key = groundKey(own.id, radiusM, land, depth);
        this.keep.set(key, own);
        const saved = this.ledger.get(key);
        let ground = saved instanceof FlatGround ? saved : undefined;
        if (!ground) {
          const maker = this.maker();
          if (land.planet && !maker.first && !this.ensureGlobe(land.planet, radiusM, 'screen', radiusPx)) {
            // source: OURS, a globe whose maker stopped waits for its next try and is not being loaded, and its ground is late all the same
            this.balls.push(address);
            this.come(address, false);
            return [];
          }
          const source = dated && place?.body && !land.small && !planet?.giant && !designPlace(system, sphere)
            ? { universe: dated.universe, take: dated.take, asked: { address: placeKey(place), moment: dated.moment }, roofReady: () => false }
            : undefined;
          ground = new FlatGround(land, radiusM, this.wake, maker, depth, source);
        }
        ground.seen(!!debug?.without?.includes('waters'));
        const prepared = ground.prepare(radiusPx, view, this.nowS);
        if (land.planet) this.ensureGlobe(land.planet, radiusM, 'screen', radiusPx);
        const pages = prepared ? ground.select(view, true, this.nowS, this.room, this.mostPages) : [];
        this.active.add(key);
        this.left.delete(key);
        this.ledger.put(key, ground, { pinned: true, ms: ground.costMs, bytes: ground.bytes });
        if (!ground.whole) {
          this.balls.push(address);
          this.come(address, false);
          this.late += prepared ? ground.askRoots(radiusPx) : 6;
          return [];
        }
        if (this.come(address, true) < 1) this.arriving++;
        return pages.map(patch => {
          const { face, level, i, j } = patch.name;
          const key = place && placeKey({ ...place, ground: patch.name });
          return { standing: () => ({ is: patch.slot >= 0 ? 'ready' : level ? 'coarse' : 'missing', frame: own, position: ground.middle(patch) }),
            patch, tile: patch.name, radiusM, ground, frame: own, view, address: [address, face, level, i, j].join('/'), pictureKey: key,
            ...key && { picturePage: () => !planet?.giant && !patches ? ground.page(patch) : undefined } };
        });
      },
      size: ({ patch }) => patch,
      children: () => [],
      flat: ({ ground, patch, frame, view, address }, _, out) => {
        ground.flat(out, out.space(frame), patch, view, patches);
        if (patch.slot >= 0) {
          this.patches++;
          this.levels[patch.name.level] = (this.levels[patch.name.level] ?? 0) + 1;
          return;
        }
        if (patch.drowned) return;
        this.late++;
        if (!patch.name.level) this.unmade++;
        return [address];
      },
    };
  }

  get rowsBytes() { return this.room.wholeBytes; }

  private come(address: string, isReady: boolean): UnitInterval {
    let one = this.comes.get(address);
    if (!one) this.comes.set(address, one = { arrival: new Arrival(), picture: 0 });
    one.picture = this.picture;
    return one.arrival.step(isReady, this.passes);
  }
  shownOf(address: string): UnitInterval { return this.comes.get(address)?.arrival.shown ?? 1; }

  begin(ahead: readonly (EyeThen & { chosen?: boolean })[] = [], passing?: Passing, frameMs?: number, bufferBytes?: number, rows?: FreePlaces<Float32Array>, othersBytes?: number) {
    if (rows) { rows.most = rowsIn(bufferBytes); rows.mostResting = RESTING_ROWS; }
    this.mostPages = pagesIn(bufferBytes);
    this.passes = passing;
    this.nowS = passing?.nowS ?? 0;
    if (Math.min(...this.left.values()) < this.nowS - STAYS_S) {
      this.letGo();
      rows?.release(new Set(), 0);
    }
    for (const [address, { picture }] of this.comes) if (picture < this.picture) this.comes.delete(address);
    this.picture++;
    this.room = this.room.next(frameMs, othersBytes);
    this.keep.clear();
    for (const key of this.loadingGlobes.keys()) this.loadingGlobes.set(key, 0);
    this.patches = this.late = this.unmade = this.arriving = this.balls.length = 0;
    this.levels = {};
    if (this.jobs()?.hands === 1) ahead = [];
    if (ahead !== this.ahead) { this.ahead = ahead; this.views.clear(); }
  }

  private foreseen(key: string, frame: Frame) {
    let views = this.views.get(key);
    if (!views) this.views.set(key, views = this.ahead.flatMap(({ inS, camera, frames, bodies, chosen }) => {
      const seen = inS <= GROUND_S && new FramesNow(camera, { ...frames, known: [...frames.known, frame] }, bodies?.time).in(frame.id);
      return seen ? [{ chosen, eye: seen.eye.map(x => x / 1000) as Vec3, axes: seen.axes as [Vec3, Vec3, Vec3], widthPx: camera.width, heightPx: camera.height, focalPx: cameraFocalPx(camera) }] : [];
    }));
    return views;
  }

  private roots(systems: Iterable<SystemView>, at?: FramePosition, depthBar?: number, search?: PlaceKey, focalPx?: number) {
    const wanted = new Set<string>();
    const target = search === undefined ? undefined : placeParts(search);
    this.searchFault = target && !target.ok ? 'Unknown search address ' + target.error.key : undefined;
    if (at && this.jobs()?.hands !== 1) for (const { scene } of systems) {
      const near = scene.frame.radius > 0 && Math.hypot(...convert(at, scene.frame).offset) <= scene.frame.radius;
      const address = scene.of && scene.frame.parent ? placeKey({ galaxy: scene.frame.parent.id, star: scene.of }) : scene.frame.id;
      const sought = target?.ok && !!search && holds(address, search) ? target.value : undefined;
      if (!near && !sought) continue;
      for (const sphere of scene.spheres) {
        if (!near && sought?.body && sought.body !== sphere.id) continue;
        const land = surface(sphere), { radiusM } = sphere;
        if (!land) continue;
        const awayM = near && focalPx ? Math.hypot(...convert(at, scene.frame).offset.map((x, i) => x - sphere.position[i]!)) : Infinity;
        const chosen = near && sought?.body === sphere.id;
        const radiusPx = radiusM * (focalPx ?? 0) / Math.max(awayM, radiusM), visible = radiusPx >= WORLD_GLOBE_START_PX;

        const depth = land.planet?.giant ? depthBar : undefined;
        const key = groundKey(groundOf(scene, sphere.id), radiusM, land, depth);
        if (this.keep.has(key) || this.ledger.get(key, false) || this.setbacks.waits(key)) continue;
        wanted.add(key);
        if (this.nearby.has(key)) continue;
        const maker = this.maker();
        this.nearby.set(key, maker);
        if (maker.first && (siteGridOnly(land) || land.planet && !land.planet.giant && !held(land.planet, radiusM))) {
          const reason = visible ? 'going' : chosen ? 'chosen' : near ? 'nearby' : 'search';
          heard(maker.first({ land, radiusM }, reason, () => radiusPx).catch(why => {
            this.nearby.delete(key);
            this.setbacks.add(key, String(why), () => this.wake());
          }), 'Preparing the ground ahead');
          if (land.planet && (visible || chosen)) this.ensureGlobe(land.planet, radiusM, reason, radiusPx);
          continue;
        }
        if (land.planet && !this.ensureGlobe(land.planet, radiusM, visible ? 'screen' : chosen ? 'chosen' : near ? 'nearby' : 'search', radiusPx)) {
          this.nearby.delete(key);
          continue;
        }
        let left = 6;
        for (let face = 0; face < 6 && this.nearby.has(key); face++) {
          maker.ask(pageRequest(land, radiusM, root(face), depth),
            () => { if (!--left) this.setbacks.over(key); }, why => {
              this.nearby.delete(key);
              maker.stop();
              this.setbacks.add(key, why, () => this.wake());
            }, visible ? 'going' : chosen ? 'chosen' : near ? 'nearby' : 'search', () => radiusPx);
        }
      }
    }
    for (const [key, maker] of this.nearby) if (!wanted.has(key)) {
      maker.stop();
      this.nearby.delete(key);
      this.setbacks.over(key);
    }
  }

  end(systems: Iterable<SystemView> = [], at?: FramePosition, depthBar?: number, search?: PlaceKey, focalPx?: number) {
    this.roots(systems, at, depthBar, search, focalPx);
    const alone = !this.keep.size;
    if (!alone) this.letGo();
    for (const key of this.active) {
      const ground = this.ground(key);
      const frame = this.keep.get(key);
      if (frame) { ground.end(this.foreseen(key, frame)); continue; }
      ground.rest(alone);
      if (alone) this.left.set(key, this.nowS);
      this.ledger.put(key, ground, { pinned: false, ms: ground.costMs, bytes: ground.bytes });
      this.active.delete(key);
    }
  }

  private letGo() {
    for (const key of this.left.keys()) {
      const ground = this.ledger.get(key, false);
      if (ground instanceof FlatGround) ground.letGo();
    }
    this.left.clear();
  }
}
