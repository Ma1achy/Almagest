import type { Take } from '../universe/address/faces';
import type { Moment } from '../universe/time/clock';
import { designPlace } from '../engine/render/level/system';
import { broken } from '../core/result';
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
import { FlatGround, pageRequest, root, type GroundDelivery, type GroundPatch, type PatchView } from './things/ground';

interface PatchCell extends Cell { patch: GroundPatch; frame: Frame; ground: FlatGround; view: GroundView }

// source: tools/perf/filling.test.ts: a horizon of 2,000 patches takes six makers a second; what is made for later has left the table again
const GROUND_S = 5;

const gasLand = (planet: Planet): Land => ({ seed: planet.seed, gravity: planet.gravity, oldestGyr: Math.min(3.9, planet.age), planet });

function surface({ land, planet }: GroundBody['sphere']) {
  return land ?? (planet?.giant ? gasLand(planet) : undefined);
}

const groundKey = (id: string, radiusM: number, land: Land, depth?: number) => JSON.stringify([id, radiusM, land, depth]);

export class FlatBodies {
  private searchFault?: string;
  private readonly nearby = new Map<string, PageMaker<Page | Patch>>();
  readonly ledger;
  private readonly active = new Set<string>();
  private readonly keep = new Map<string, Frame>();
  private readonly loadingGlobes = new Set<string>();
  private readonly globesAhead = new Set<string>();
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

  get faults() { return [...this.searchFault ? [this.searchFault] : [], ...[...this.active].flatMap(key => this.ground(key).faults), ...this.setbacks.told.map(text => 'world ' + text)]; }

  private ground(key: string) {
    const value = this.ledger.get(key);
    return value instanceof FlatGround ? value : broken('Keep visible ground pinned until it leaves the picture');
  }

  get maps() { return heldGlobes(); }
  get swapped() { return [...this.active].reduce((sum, key) => { const ground = this.ground(key); return { patches: sum.patches + ground.swaps, share: sum.share + ground.swapShare }; }, { patches: 0, share: 0 }); }
  get loading() { return this.loadingGlobes.size; }
  get waiting() { return this.loadingGlobes.size + this.balls.length; }

  private ensureGlobe(planet: Planet, radiusM: number, reason: Reason = 'screen', radiusPx = 0): boolean {
    if (planet.giant || held(planet, radiusM)) return true;
    if (typeof Worker === 'undefined' && !this.jobs()) {
      globeOf(planet, radiusM);
      const map = mapNote({ planet }, radiusM);
      if (map) this.wake(undefined, map);
      return true;
    }
    const k = keyOf(planet, radiusM);
    const visible = reason === 'screen', loading = visible ? this.loadingGlobes : this.globesAhead;
    if (!loading.has(k) && !this.setbacks.waits(k)) {
      loading.add(k);
      void import('../kinds/land/planet/requests').then(({ climateOf }) => climateOf(this.jobs() ?? work(), planet, radiusM, reason, undefined, () => radiusPx)).then(() => {
        this.setbacks.over(k);
        if (!visible) return;
        loading.delete(k);
        this.wake(undefined, mapNote({ planet }, radiusM) ?? undefined);
      }, (why: unknown) => {
        loading.delete(k);
        this.setbacks.add(k, String(why), () => this.wake());
      });
    }
    return false;
  }

  level(patches?: PatchView, depthBar?: number, dated?: { take: Take; moment: Moment }): WorldLevel<PatchCell, GroundBody> {
    return {
      steady: true,
      here: ({ sphere, own, view, address, place, distanceM, system }) => {
        const { radiusM, planet } = sphere, land = surface(sphere);
        if (!land || !own || !view) return [];
        const depth = land.planet?.giant ? depthBar : undefined;
        const key = groundKey(own.id, radiusM, land, depth);
        this.keep.set(key, own);
        const saved = this.ledger.get(key);
        let ground = saved instanceof FlatGround ? saved : undefined;
        if (!ground) {
          if (land.planet && !this.ensureGlobe(land.planet, radiusM)) return [];
          const source = dated && place?.body && !land.small && !planet?.giant && !designPlace(system, sphere)
            ? { take: dated.take, asked: { address: placeKey(place), moment: dated.moment }, roofReady: () => false }
            : undefined;
          ground = new FlatGround(land, radiusM, this.wake, this.maker(), depth, source);
        }
        const pages = ground.select(view, true);
        this.active.add(key);
        this.ledger.put(key, ground, { pinned: true, ms: ground.costMs, bytes: ground.bytes });
        if (!ground.whole) {
          this.balls.push(address);
          this.late += ground.askRoots(radiusM * view.focalPx / Math.max(distanceM, 1));
          return [];
        }
        return pages.map(patch => {
          const { face, level, i, j } = patch.name;
          const key = place && placeKey({ ...place, ground: patch.name });
          return { standing: () => ({ is: patch.slot >= 0 ? 'ready' : level ? 'coarse' : 'missing', frame: own, position: ground.middle(patch) }),
            patch, ground, frame: own, view, address: [address, face, level, i, j].join('/'), pictureKey: key,
            ...key && { picturePage: () => !planet?.giant && !patches ? ground.page(patch) : undefined } };
        });
      },
      size: ({ patch }) => patch,
      children: () => [],
      flat: ({ ground, patch, frame, view, address }, _, out, _radiusPx, errorPx) => {
        ground.flat(out, out.space(frame), patch, errorPx, view, patches);
        if (patch.slot >= 0) {
          this.patches++;
          this.levels[patch.name.level] = (this.levels[patch.name.level] ?? 0) + 1;
          return;
        }
        this.late++;
        if (!patch.name.level) this.unmade++;
        return [address];
      },
    };
  }

  begin(ahead: readonly (EyeThen & { chosen?: boolean })[] = []) {
    this.keep.clear();
    this.patches = this.late = this.unmade = this.balls.length = 0;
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
        if (land.planet && !this.ensureGlobe(land.planet, radiusM, visible ? 'screen' : chosen ? 'chosen' : near ? 'nearby' : 'search', radiusPx)) continue;
        const depth = land.planet?.giant ? depthBar : undefined;
        const key = groundKey(groundOf(scene, sphere.id), radiusM, land, depth);
        if (this.keep.has(key) || this.ledger.get(key, false) || this.setbacks.waits(key)) continue;
        wanted.add(key);
        if (this.nearby.has(key)) continue;
        const maker = this.maker();
        this.nearby.set(key, maker);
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
    for (const key of this.active) {
      const ground = this.ground(key);
      const frame = this.keep.get(key);
      if (frame) { ground.end(this.foreseen(key, frame)); continue; }
      ground.rest();
      this.ledger.put(key, ground, { pinned: false, ms: ground.costMs, bytes: ground.bytes });
      this.active.delete(key);
    }
  }
}
