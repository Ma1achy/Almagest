import { RowRoom, type FreePlaces } from '../engine/render/debug-picture/rows/places';
import { siteGridOnly } from '../makers/land/planet-sites/site-place';
import type { LandingWish } from './things/landing';
import { WorldChains } from './things/chains';
import { heard } from '../core/workers/spawn';
import { atPlace } from '../engine/run/fields/addressed';
import { sayFault, type Take, type UniverseAsked } from '../universe/address/faces';
import type { Moment } from '../universe/time/clock';
import type { BareRequest } from '../engine/render/frame/choice';
import { designPlace } from '../engine/render/level/system';
import { attemptAsync, broken } from '../core/result';
import type { UnitInterval } from '../core/units';
import { Arrival } from '../engine/run/level/gives-way';
import { PicturesStood, type Passing } from '../engine/run/level/passing';
import { groundPart, holds, placeKey, placeParts, type PlaceKey, WITHIN } from '../universe/address/place-key';
import { globeOf, held, heldGlobes, mapNote, type MapNote } from '../makers/land/planet-sites/living/ground/relief';
import { keyOf } from '../makers/land/planet-sites/living/globe';
import type { Planet } from '../makers/land/planet-sites/living/record';
import type { Page } from '../makers/land/planet-sites/land/pack';
import type { PageMaker } from '../kinds/land/planet/land/page/maker';
import type { Patch } from '../kinds/land/planet/land/ground/patch';
import type { Land } from '../makers/land/planet-sites/land/ground/relief';
import { READY_VIEW } from './worlds/readiness';
import { chances } from '../engine/run/jobs/priority';
import { groundOf } from '../engine/simulate/surface/frame';
import type { GroundBody, SystemView } from '../engine/render/level/system';
import type { Cell, FrameReading, WorldLevel } from '../engine/render/level/world';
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

// source: OURS, worlds asked for ahead of the eye at once; the steps of one follow on one another, so each takes one hand and leaves the others to what is in view
const WORLDS_AHEAD = 2;
interface NearWorld { key: string; land: Land; radiusM: number; near: boolean; goal: boolean; visible: boolean; radiusPx: number; inS: number }

const groundKey = (id: string, radiusM: number, land: Land, depth?: number) => JSON.stringify([id, radiusM, land, depth]);

export class FlatBodies {
  private nowS = 0;
  private passes?: Passing;
  // source: OURS, by the body's own address; one that left the view is new again when it comes back
  private comes = new Map<string, { arrival: Arrival; picture: number }>();
  private picture = 0;
  arriving = 0;
  private room = new RowRoom();
  private readonly pictures = new PicturesStood();
  private mostPages = pagesIn();
  private searchFault?: string;
  private readonly nearby = new Map<string, PageMaker<Page | Patch>>();
  readonly ledger;
  private readonly active = new Set<string>();
  private readonly left = new Map<string, number>();
  private readonly keep = new Map<string, Frame>();
  private readonly loadingGlobes = new Map<string, number>();
  private readonly globesAhead = new Map<string, number>();
  private readonly globesSoon = new Set<string>();
  private readonly madeAhead = new Set<string>();
  private readonly charters = new Map<string, AbortController>();
  private readonly chains = new WorldChains();
  private readonly away = new Map<string, { awayM: number; nowS: number }>();
  readonly balls: string[] = [];
  readonly lacking: string[] = [];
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
  get passing() { return [...this.active].some(key => this.ground(key).passing); }
  get refining() { return [...this.active].some(key => this.ground(key).passing || this.ground(key).late > 0); }
  get roomWaits() {
    const all = [...this.active].map(key => this.ground(key).waitsForRoom(this.nowS));
    const sum = <K extends string>(rows: readonly Readonly<Record<K, number>>[]) => rows.reduce<Partial<Record<K, number>>>((out, row) => { for (const key in row) out[key] = (out[key] ?? 0) + row[key]; return out; }, {});
    return { pages: all.reduce((sum, { pages }) => sum + pages, 0), longestS: Math.max(0, ...all.map(({ longestS }) => longestS)), why: sum(all.map(({ why }) => why)), rows: sum(all.map(({ rows }) => rows)) };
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
  get feet() {
    return [...this.active].flatMap(key => {
      const feet = this.ground(key).feet, frame = this.keep.get(key)?.id;
      return feet && frame ? [{ frame, ...feet }] : [];
    });
  }
  get swapped() { return [...this.active].reduce((sum, key) => { const ground = this.ground(key); return { patches: sum.patches + ground.swaps, share: sum.share + ground.swapShare }; }, { patches: 0, share: 0 }); }
  get loading() { return this.loadingGlobes.size; }
  get waiting() { return this.loadingGlobes.size + this.balls.length; }

  private ensureGlobe(planet: Planet, radiusM: number, reason: Reason, radiusPx: number, signal?: AbortSignal): boolean {
    if (planet.giant || held(planet, radiusM)) return true;
    if (typeof Worker === 'undefined' && !this.jobs()) {
      globeOf(planet, radiusM);
      const map = mapNote({ planet }, radiusM);
      if (map) this.wake(undefined, map);
      return true;
    }
    const k = keyOf(planet, radiusM);
    const visible = reason === 'screen', loading = visible ? this.loadingGlobes : this.globesAhead, sooner = reason === 'going' && !this.globesSoon.has(k);
    if (loading.has(k) && !sooner) loading.set(k, Math.max(loading.get(k)!, radiusPx));
    else if (!this.setbacks.waits(k)) {
      loading.set(k, radiusPx);
      if (visible || sooner) this.chains.began(k, planet, this.nowS);
      if (sooner) this.globesSoon.add(k);
      heard(attemptAsync(async () => {
        const { terrainOf } = await import('../kinds/land/planet/requests');
        return terrainOf(this.jobs() ?? work(), planet, radiusM, reason, signal, () => loading.get(k) ?? 0, map => this.wake(undefined, map));
      }, why => ({ kind: 'not-loaded', face: 'ground', why: String(why) } as const)).then(answer => {
        if (!answer.ok) {
          loading.delete(k);
          this.globesSoon.delete(k);
          if (signal?.aborted) return;
          this.setbacks.add(k, sayFault(answer.error), () => this.wake());
          this.wake();
          return;
        }
        this.setbacks.over(k);
        this.madeAhead.add(k);
        if (!visible) return;
        loading.delete(k);
        this.globesAhead.delete(k);
        this.wake();
      }), 'The land of a globe could not be taken');
    }
    return false;
  }

  preload(wish: LandingWish, take?: Take, universe?: UniverseAsked) {
    const { frame, land, radiusM, asked, view } = wish;
    const telling = universe && this.jobs()?.tellWorld?.({ universe, address: asked.address, ticks: String(asked.moment) });
    if (telling) heard(telling, 'Opening the ground of ' + asked.address);
    if (!land) {
      // source: OURS, the land goes from its hand straight to the ground that is made of it, and not by way of the page
      if (take) heard(atPlace(take, 'world-land', asked).then(found => { const land = found.ok && found.value.recipe?.land; if (land) this.preload({ ...wish, land }, take, universe); }), 'The land of ' + asked.address);
      return;
    }
    const key = groundKey(frame, radiusM, land);
    if (view) { this.goal = { key, view }; this.opened = undefined; this.wake(); }
    const saved = this.ledger.get(key, false);
    if (saved instanceof FlatGround) saved.landing.restart();
    else this.newGround(key, { ...wish, land }, take, universe);
    // source: a low jump to the Moon on the chip (2 January 2027), its first pages were asked for .2 s after its land had come, with the next picture
    if (view) queueMicrotask(() => { this.openGoal(); });
  }

  private newGround(key: string, { land, radiusM, asked }: LandingWish & { land: Land }, take?: Take, universe?: UniverseAsked) {
    const source = take && { universe, take, asked, roofReady: () => false };
    // source: OURS, the ground of a goal takes its next step as soon as the last one is made, and not with the next picture
    const ground = new FlatGround(land, radiusM, pages => { if (this.goal || this.expected.length) queueMicrotask(() => { this.openGoal(); this.makeAhead(); }); this.wake(pages); }, this.maker(), undefined, source);
    this.ledger.put(key, ground, { pinned: false, ms: ground.costMs, bytes: ground.bytes });
    ground.prepare(0, undefined, this.nowS);
    if (land.planet) this.ensureGlobe(land.planet, radiusM, 'chosen', 0);
  }

  private expected: { readonly key: string; readonly wish: LandingWish; begun?: true; done?: true }[] = [];
  private expectedFrom?: readonly [take?: Take, universe?: UniverseAsked];
  // source: OURS, the nearest in time first, each whole before the next; they stand in the ledger as guesses, which have a quarter of its bytes, and what it lets go of is not made again
  expect(wishes: readonly LandingWish[], take?: Take, universe?: UniverseAsked) {
    const had = new Map(this.expected.map(row => [row.key + JSON.stringify(row.wish.view), row]));
    const next = wishes.flatMap(wish => {
      if (!wish.land) return [];
      const key = groundKey(wish.frame, wish.radiusM, wish.land);
      return [had.get(key + JSON.stringify(wish.view)) ?? { key, wish }];
    });
    const stays = new Set(next.map(({ key }) => key));
    for (const { key, done } of this.expected) if (!done && !stays.has(key) && !this.keep.has(key) && this.goal?.key !== key) {
      const ground = this.ledger.get(key, false);
      if (ground instanceof FlatGround) ground.close();
    }
    this.expected = next;
    this.expectedFrom = [take, universe];
    this.makeAhead();
  }
  private makeAhead() {
    if (this.goal || this.jobs()?.hands === 1) return;
    for (const row of this.expected) {
      const { key, wish } = row, { land } = wish;
      if (!land || this.keep.has(key)) continue;
      if (!this.ledger.has(key)) {
        if (row.done) continue;
        if (row.begun) return;
        this.newGround(key, { ...wish, land }, ...this.expectedFrom!);
      }
      row.begun = true;
      const ground = this.ledger.get(key, false);
      if (!(ground instanceof FlatGround)) return;
      if (row.done && !ground.hasNews) continue;
      const whole = ground.makeAhead(this.nowS, wish.view);
      this.ledger.put(key, ground, { pinned: false, ms: ground.costMs, bytes: ground.bytes, chance: chances.chosen });
      if (!whole && !row.done) return;
      row.done = true;
    }
  }

  private goal?: { readonly key: string; readonly view: GroundView };
  opened?: FrameReading['opened'];
  private openGoal() {
    const { goal, nowS } = this, ground = goal && this.ledger.get(goal.key);
    if (!goal || !(ground instanceof FlatGround)) return;
    const { view } = goal;
    this.opened = { eyeKm: view.eye, ...ground.open(view, nowS, !this.keep.has(goal.key)) };
    if (ground.land.planet) this.ensureGlobe(ground.land.planet, ground.radiusM, 'screen', view.focalPx);
    if (this.opened.heightM !== undefined) this.goal = undefined;
    if (!this.keep.has(goal.key)) this.ledger.put(goal.key, ground, { pinned: this.opened.heightM === undefined, ms: ground.costMs, bytes: ground.bytes });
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
        const pages = prepared ? ground.selectWithin(view, this.nowS, this.room, this.mostPages) : [];
        this.active.add(key);
        this.left.delete(key);
        this.ledger.put(key, ground, { pinned: true, ms: ground.costMs, bytes: ground.bytes });
        if (!ground.drawable(view, radiusPx)) {
          this.balls.push(address);
          this.come(address, false);
          this.late += prepared ? ground.askRoots(radiusPx, view) : 6;
          return [];
        }
        if (this.come(address, true) < 1) this.arriving++;
        const body = place && placeKey(place);
        // source: OURS, a page that is not there yet is shown by the one above it and draws nothing itself, and a near ground lacks some 1,700 of them at first; only the six widest, and the sea over ground too deep to be seen, need a cell of their own
        const standing = debug?.system === READY_VIEW ? pages : pages.filter(({ slot, name, drowned }) => slot >= 0 || !name.level || drowned), lacks = pages.length - standing.length;
        if (lacks) { this.late += lacks; this.lacking.push(address); }
        return standing.map(patch => {
          const { face, level, i, j } = patch.name;
          const key = body && body + WITHIN + groundPart(patch.name);
          return { standing: () => ({ is: patch.slot >= 0 ? 'ready' : level ? 'coarse' : 'missing', frame: own, position: ground.middle(patch) }),
            patch, tile: patch.name, radiusM, ground, frame: own, view, address: [address, face, level, i, j].join('/'), pictureKey: key,
            ...key && { picturePage: () => !planet?.giant && !patches ? ground.page(patch) : undefined, bare: ground.bareShare }, overHorizon: () => ground.overHorizon(patch, view) };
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
  get rowsHeld() {
    let count = 0, needBytes = Infinity;
    for (const key of this.active) {
      const held = this.ground(key).rowsHeld;
      if (!held) continue;
      count += held.count;
      needBytes = Math.min(needBytes, held.needBytes);
    }
    return this.room.waiting({ count, needBytes }, this.nowS);
  }

  private come(address: string, isReady: boolean): UnitInterval {
    let one = this.comes.get(address);
    if (!one) this.comes.set(address, one = { arrival: new Arrival(), picture: 0 });
    one.picture = this.picture;
    return one.arrival.step(isReady, this.passes);
  }
  shownOf(address: string): UnitInterval { return this.comes.get(address)?.arrival.shown ?? 1; }

  begin(ahead: readonly (EyeThen & { chosen?: boolean })[] = [], passing?: Passing, frameMs?: number, bufferBytes?: number, rows?: FreePlaces<Float32Array>, othersBytes?: number, freeRowsBytes?: number, takesBytes?: number) {
    if (rows) { rows.most = rowsIn(bufferBytes); rows.mostResting = RESTING_ROWS; }
    this.mostPages = pagesIn(bufferBytes);
    this.passes = passing;
    this.nowS = passing?.nowS ?? 0;
    const stoodS = Math.max(0, this.pictures.next(this.nowS));
    if (Math.min(...this.left.values()) < this.nowS - STAYS_S) {
      this.letGo();
      rows?.release(new Set(), 0);
    }
    for (const [address, { picture }] of this.comes) if (picture < this.picture) this.comes.delete(address);
    this.picture++;
    this.room = this.room.next(frameMs, othersBytes, freeRowsBytes, frameMs === undefined ? undefined : 1000 * stoodS, takesBytes);
    this.keep.clear();
    for (const key of this.loadingGlobes.keys()) this.loadingGlobes.set(key, 0);
    this.patches = this.late = this.unmade = this.arriving = this.balls.length = this.lacking.length = 0;
    this.levels = {};
    if (this.jobs()?.hands === 1) ahead = [];
    if (ahead !== this.ahead) { this.ahead = ahead; this.views.clear(); }
  }

  private foreseen(key: string, frame: Frame) {
    let views = this.views.get(key);
    if (!views) this.views.set(key, views = this.ahead.flatMap(({ inS, camera, frames, bodies, chosen, coarse }) => {
      const seen = inS <= GROUND_S && new FramesNow(camera, { ...frames, known: [...frames.known, frame] }, bodies?.time).in(frame.id);
      return seen ? [{ chosen, inS, coarse, eye: seen.eye.map(x => x / 1000) as Vec3, axes: seen.axes as [Vec3, Vec3, Vec3], widthPx: camera.width, heightPx: camera.height, focalPx: cameraFocalPx(camera) }] : [];
    }));
    return views;
  }

  private comesInS(key: string, awayM: number, seenM: number): number {
    const before = this.away.get(key), { nowS } = this;
    if (!before || nowS !== before.nowS) this.away.set(key, { awayM, nowS });
    const speedMS = before && nowS > before.nowS ? (before.awayM - awayM) / (nowS - before.nowS) : 0;
    return speedMS > 0 ? Math.max(0, awayM - seenM) / speedMS : Infinity;
  }

  private nearWorlds(systems: Iterable<SystemView>, at: FramePosition, depthBar?: number, search?: PlaceKey, focalPx = 0): NearWorld[] {
    const target = search === undefined ? undefined : placeParts(search), all: NearWorld[] = [];
    this.searchFault = target && !target.ok ? 'Unknown search address ' + target.error.key : undefined;
    for (const { scene } of systems) {
      const near = scene.frame.radius > 0 && Math.hypot(...convert(at, scene.frame).offset) <= scene.frame.radius;
      const address = scene.of && scene.frame.parent ? placeKey({ galaxy: scene.frame.parent.id, star: scene.of }) : scene.frame.id;
      const sought = target?.ok && !!search && holds(address, search) ? target.value : undefined;
      if (!near && !sought) continue;
      for (const sphere of scene.spheres) {
        const goal = sought?.body === sphere.id;
        if (!near && sought?.body && !goal) continue;
        const land = surface(sphere), { radiusM } = sphere;
        if (!land) continue;
        const key = groundKey(groundOf(scene, sphere.id), radiusM, land, land.planet?.giant ? depthBar : undefined);
        const awayM = near && focalPx ? Math.hypot(...convert(at, scene.frame).offset.map((x, i) => x - sphere.position[i]!)) : Infinity;
        const radiusPx = radiusM * focalPx / Math.max(awayM, radiusM), visible = radiusPx >= WORLD_GLOBE_START_PX;
        const inS = visible ? 0 : awayM < Infinity ? this.comesInS(key, awayM, radiusM * focalPx / WORLD_GLOBE_START_PX) : Infinity;
        all.push({ key, land, radiusM, near, goal, visible, radiusPx, inS });
      }
    }
    return all;
  }

  private comeUp(worlds: readonly NearWorld[], focalPx = 0): ReadonlySet<string> {
    const coming = worlds.flatMap(world => {
      const { planet } = world.land, { key, radiusM, goal, inS } = world;
      if (!planet || planet.giant || held(planet, radiusM) || this.keep.has(key) || this.madeAhead.has(keyOf(planet, radiusM)) || this.setbacks.waits(keyOf(planet, radiusM))) return [];
      return goal || inS < this.chains.waitS(planet) ? [{ ...world, planet }] : [];
    }).sort((a, b) => Number(b.goal) - Number(a.goal) || a.inS - b.inS || b.radiusPx - a.radiusPx).slice(0, WORLDS_AHEAD);
    const wanted = new Set(coming.map(({ planet, radiusM }) => keyOf(planet, radiusM)));
    for (const [k, stop] of this.charters) if (!wanted.has(k)) { this.charters.delete(k); stop.abort(); }
    for (const { planet, radiusM, radiusPx, goal } of coming) {
      const k = keyOf(planet, radiusM), stop = this.charters.get(k) ?? new AbortController();
      this.charters.set(k, stop);
      // source: OURS, the goal of a flight will fill the picture, so without its ground that is wrong by the picture's own size
      this.ensureGlobe(planet, radiusM, 'going', goal ? focalPx : radiusPx, stop.signal);
    }
    return new Set(coming.map(({ key }) => key));
  }

  private roots(systems: Iterable<SystemView>, at?: FramePosition, depthBar?: number, search?: PlaceKey, focalPx?: number) {
    const worlds = at && this.jobs()?.hands !== 1 ? this.nearWorlds(systems, at, depthBar, search, focalPx) : [];
    const coming = this.comeUp(worlds, focalPx), wanted = new Set<string>();
    for (const { key, land, radiusM, near, goal, visible, radiusPx } of worlds) {
      if (this.keep.has(key) || this.ledger.get(key, false) || this.setbacks.waits(key)) continue;
      wanted.add(key);
      if (this.nearby.has(key)) continue;
      const maker = this.maker(), reason = coming.has(key) ? 'going' : !near ? 'search' : goal ? 'chosen' : 'nearby';
      this.nearby.set(key, maker);
      if (maker.first && (siteGridOnly(land) || land.planet && !land.planet.giant && !held(land.planet, radiusM))) {
        heard(maker.first({ land, radiusM }, reason, () => radiusPx).catch(why => {
          this.nearby.delete(key);
          this.setbacks.add(key, String(why), () => this.wake());
        }), 'Preparing the ground ahead');
        continue;
      }
      if (land.planet && !this.ensureGlobe(land.planet, radiusM, reason, radiusPx)) {
        this.nearby.delete(key);
        continue;
      }
      let left = 6;
      for (let face = 0; face < 6 && this.nearby.has(key); face++) {
        maker.ask(pageRequest(land, radiusM, root(face), land.planet?.giant ? depthBar : undefined),
          () => { if (!--left) this.setbacks.over(key); }, why => {
            this.nearby.delete(key);
            maker.stop();
            this.setbacks.add(key, why, () => this.wake());
          }, visible ? 'going' : reason, () => radiusPx);
      }
    }
    for (const [key, maker] of this.nearby) if (!wanted.has(key)) {
      maker.stop();
      this.nearby.delete(key);
      this.setbacks.over(key);
    }
    const near = new Set(worlds.map(({ key }) => key));
    for (const key of this.away.keys()) if (!near.has(key)) this.away.delete(key);
  }

  end(systems: Iterable<SystemView> = [], at?: FramePosition, depthBar?: number, search?: PlaceKey, focalPx?: number) {
    this.roots(systems, at, depthBar, search, focalPx);
    this.openGoal();
    this.makeAhead();
    const alone = !this.keep.size;
    if (!alone) this.letGo();
    for (const key of this.active) {
      const ground = this.ground(key);
      const frame = this.keep.get(key);
      if (frame) {
        ground.end(this.foreseen(key, frame), true);
        if (ground.land.planet && ground.count && !ground.late) this.chains.stood(keyOf(ground.land.planet, ground.radiusM), this.nowS);
        continue;
      }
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
