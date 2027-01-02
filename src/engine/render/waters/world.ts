import { heard } from '../../../core/workers/spawn';
import type { Frame } from '../../../core/physics/frames/coordinates';
import { seaCore } from '../../../makers/land/sea/core';
import { octaveTiles } from '../../../makers/land/sea/octaves';
import { lacePyramid } from '../../../makers/land/sea/lace';
import { attempt, attemptAsync, succeeded } from '../../../core/result';
import { profileMs } from '../../../core/tape/profile';
import type { WaterLightAt } from '../../../makers/land/waters/light/incident';
import type { Waters } from '../../../makers/land/waters/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../../universe/address/faces';
import { bodyKeyOf, groundPart, placeKey, placeParts, WITHIN } from '../../../universe/address/place-key';
import { DAYLIGHT_LASTS, Readings } from '../../../universe/address/readings';
import type { Moment } from '../../../universe/time/clock';
import { answerWords } from '../../simulate/settlements/face-fault';
import type { OpenWorld, WorldHost } from '../level/open-world';
import type { Cell, Extent, WorldLevel } from '../level/world';
import { BoundedMap } from '../../../core/memory/cache';
import type { TileAt } from '../../../universe/address/place-key';
import { drawWaterTile, enteringLightNmgy, waterView } from './surface/mesh';
import { layWater, type WaterLaying } from './lay';
import { grainsFallM, packWater, type PackedWater } from './pack';
import { tileWaves, type CornerWaves } from './record';
import { openSidesOf } from './hems';
import { FALL_KEY, LACE_KEY, wavesKey } from './part';
import { notMade, Pattern } from './patterns';
import { waterPlan, type MadeWater, type WaterAsk } from './requests';
import { Shores } from './shores';
import { washed } from './wash';
import type { ShoreMap } from '../../../makers/land/waters/shore/solve';
import { lightLasts, lowest, seaCorner, standsOn, waterChangesPx, waterTile, type Bed, type WaterTile } from './tile';
import { EYES } from '../camera/flight/over-ground';
import { UNSEEN_PX } from '../../run/level/texels';
import { lowerWater, type DrawTile, type WaterUnderlay } from './underlay';

interface SurfaceReading {
  readonly water: Pick<Waters, 'at' | 'dryAt' | 'holdsNone'>;
  readonly isFirst?: true;
  readonly lightAt?: WaterLightAt;
  readonly changes: number;
}
interface HeldWater { readonly page: Bed; readonly visit: SurfaceReading; readonly made: MadeWater; readonly moment: Moment }
interface AskedWater { readonly page: Bed; readonly visit: SurfaceReading; readonly stop: AbortController; picture: number }

interface GroundCell extends Cell {
  readonly patch?: Extent;
  readonly tile?: TileAt;
  readonly radiusM?: number;
  readonly frame?: Frame;
  overHorizon?(): boolean;
}

// source: OURS, twice the pieces of ground that a picture asks for at most
const PLACES = 4096;
// source: OURS, a picture without hands to ask makes no more tiles once they took this long; the rest comes in the next ones, coarse before fine, and the coarser stand for them
const MADE_MS = 6;
// source: ESTIMATE, the thirty widest tiles of a world; its finer ones come from the hands
const FIRST_HERE = 1;
// source: OURS, waves begin to feel a shore enough to be seen some four of their heights deep
const SURF_DEPTHS = 4, SHORE_CELL_M = 200;
// source: OURS, a wash is a few centimetres of water, seen from no farther
const WASH_M = 400;
interface WaterCell extends DrawTile {
  readonly made: MadeWater;
  readonly waters: SurfaceReading['water'];
  readonly lightAt?: WaterLightAt;
  readonly pictureKey: string;
  readonly size: Extent;
  readonly isHidden: boolean;
}

// source: OURS, each second of the clock has a reading of its own, and a tile is made again only where something happened to its waters or its light has changed by a part that is seen
const isStill = ({ visit: was, made, moment }: HeldWater, visit: SurfaceReading, now: Moment) => was === visit ||
  was.isFirst === visit.isFirst && was.changes === visit.changes && (now > moment ? now - moment : moment - now) <= lightLasts(made.tile);

export async function openWaterWorld(host: WorldHost, underlay: (slots: number) => WaterUnderlay, lightAt: (asked: PlaceAsked) => Promise<Answer<WaterLightAt>>): Promise<OpenWorld> {
  const face = await host.take('waters');
  if (!face.ok) return { roots: [], levels: () => ({}), faults: [answerWords(face.error)] };
  const waters = face.value, early = await host.take('first-waters');
  const selected: WaterCell[] = [];
  const faults = new Set<string>();
  const places = new BoundedMap<string, Bed>(PLACES);
  let spentMs = 0, waiting = 0;
  let active: ReturnType<typeof waterView>;
  let pictured = false;
  let inLight = false;
  const held = new Map<string, { readonly named: string; readonly revision: number; readonly data: Float32Array }>();
  const lace = new Pattern('lace', () => host.wake()), surf = new Pattern('surf', () => host.wake());
  let nearFoam = false, focalPx = 0;
  const shores = new Shores(() => host.wake());
  let changes = 0;
  for (const face of [waters, ...early.ok ? [early.value] : []]) face.moved?.(() => { changes++; });
  const readings = (lit: boolean) => new Readings<SurfaceReading>({ face: 'waters', lasts: DAYLIGHT_LASTS, wake: () => host.wake(),
    async read(asked, watch) {
      watch(waters);
      const now = changes;
      const water = await waters.of(asked);
      if (!water.ok) return water;
      const light = lit ? await lightAt(asked) : undefined;
      if (light && !light.ok) return light;
      return succeeded({ water: water.value, lightAt: light?.value, changes: now });
    } });
  const lit = readings(true), plain = readings(false);
  // source: OURS, the seas of a world stand with its first ground, and its climate, its weather and its rivers come to them later
  const first = early.ok && new Readings<SurfaceReading>({ face: 'first-waters', lasts: DAYLIGHT_LASTS, wake: () => host.wake(),
    async read(asked) {
      const now = changes, water = await early.value.of(asked);
      if (!water.ok) return water;
      const light = await lightAt(asked);
      return light.ok ? succeeded({ water: water.value, lightAt: light.value, isFirst: true, changes: now }) : light;
    } });
  const tiles = new BoundedMap<string, HeldWater>(PLACES), asking = new Map<string, AskedWater>(), refused = new Map<string, { readonly why: string; picture: number }>();
  const washedTiles = new WeakMap<MadeWater, { readonly tile: WaterTile; readonly corners: CornerWaves[]; readonly shore: ShoreMap }>();
  const packed = new WeakMap<WaterTile, PackedWater>();
  let picture = 0;

  function make(key: string, page: Bed, visit: SurfaceReading, asked: PlaceAsked, isLit: boolean, sizePx: number) {
    // source: OURS, a tile on its way is taken even where its ground or its moment has moved on since: both change while it is made, and a tile given up each time would never come. What is newest then is asked for once it stands
    const before = asking.get(key);
    if (before) { before.picture = picture; return; }
    const jobs = host.jobs?.();
    const keep = (made: Answer<MadeWater>) => {
      if (made.ok) { tiles.set(key, { page, visit, made: made.value, moment: asked.moment }); refused.delete(key); }
      else refused.set(key, { why: answerWords(made.error), picture });
    };
    // source: OURS, the widest first tiles are calm and few, and no hand has to open the waters for them: the sea stands with the first ground
    if (!jobs || visit.isFirst && page.tile.level <= FIRST_HERE) {
      if (spentMs >= MADE_MS) return;
      const beganMs = profileMs(), tile = waterTile(page, visit.water, visit.lightAt);
      keep(tile.ok ? succeeded({ tile: tile.value, corners: tileWaves(page, tile.value) }) : tile);
      spentMs += profileMs() - beganMs;
      return;
    }
    const ask: AskedWater = { page, visit, stop: new AbortController(), picture };
    asking.set(key, ask);
    const { tile, above, radiusM, pointsM } = page, { address, moment } = asked, lowM = lowest(page);
    const wish: WaterAsk = { universe: { seed: host.seed, how: host.how }, address, ticks: String(moment), lit: isLit, page: { tile, above, radiusM, ...pointsM && { pointsM }, ...lowM && { lowM } } };
    heard(attemptAsync(() => jobs.request<Answer<MadeWater>>(waterPlan, visit.isFirst ? 'first-tile' : 'tile', wish, 'screen', ask.stop.signal, () => sizePx),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'waters', why: String(why) })).then(answer => {
      if (asking.get(key) !== ask) return;
      asking.delete(key);
      keep(answer.ok ? answer.value : answer);
      host.wake();
    }), 'A water tile could not be taken');
  }
  let now: Moment = 0n;

  const level: WorldLevel<WaterCell, GroundCell> = {
    steady: true,
    *here(parent, eye) {
      const { tile, radiusM, pictureKey: key } = parent;
      if (!key || !parent.patch || !parent.frame) return;
      const page: Bed | undefined = parent.picturePage?.() ?? (tile && radiusM ? places.getOrMake(key, () => ({ tile, radiusM,
        ...tile.level && { above: { face: tile.face, level: tile.level - 1, i: tile.i >> 1, j: tile.j >> 1 } } })) : undefined);
      if (!page) return;
      const address = bodyKeyOf(key);
      if (!address) return;
      const isLit = pictured || active === 'light', asked = { address, moment: eye.time }, truly = (isLit ? lit : plain).at(asked);
      const isTold = truly && (truly.ok || truly.error.kind === 'nothing-there'), calm = !isTold && isLit && first ? first.at(asked) : undefined;
      // source: OURS, a world without first seas waits for its true ones
      if (calm && !calm.ok && calm.error.kind !== 'nothing-there') faults.add(address + ' first seas: ' + answerWords(calm.error));
      const reading = isTold || !calm?.ok ? truly : calm;
      if (!reading) return;
      if (!reading.ok) {
        if (!pictured || reading.error.kind !== 'nothing-there') faults.add(address + ' ' + answerWords(reading.error));
        return;
      }
      if (reading.value.water.holdsNone) return;
      const visit = reading.value, before = tiles.get(key), { distanceM, radiusM: reachM } = parent.patch;
      if (!before || !isStill(before, visit, asked.moment) || !standsOn(before, page, UNSEEN_PX * Math.max(distanceM - reachM, EYES) / eye.focalPx)) make(key, page, visit, asked, isLit, waterChangesPx(eye.focalPx * reachM / Math.max(distanceM - reachM, reachM), page.tile, page.above && tiles.get(address + WITHIN + groundPart(page.above))?.made.tile));
      const held = tiles.get(key), refusal = refused.get(key);
      if (refusal) {
        refusal.picture = picture;
        faults.add(key + ' ' + refusal.why);
      }
      if (!held) { waiting++; return; }
      const place = placeParts(key);
      if (!place.ok) return;
      yield { address: placeKey({ ...place.value, thing: 'water' }), pictureKey: key, body: address,
        frame: parent.frame, page: held.page, tile: held.made.tile, made: held.made, waters: visit.water, lightAt: visit.lightAt, size: parent.patch, isHidden: !!parent.overHorizon?.() };
    },
    size: ({ size }) => size,
    children: () => [],
    flat(item, eye) {
      selected.push(item);
      focalPx = eye.focalPx;
      // source: sea-maker Lace::cover, last pattern spans 31 m across four texels.
      if (inLight && !nearFoam && item.size.distanceM - item.size.radiusM < 31 / 4 * eye.focalPx
        && item.tile.corners.some(c => c.reading.wave.foamShare > 0)) {
        nearFoam = true;
        const jobs = host.jobs?.();
        if (jobs) lace.ask(jobs, 'screen', eye.focalPx);
        else lace.made ??= attempt(() => seaCore.ask(core => lacePyramid(core).data), notMade);
        if (lace.made && !lace.made.ok) faults.add(answerWords(lace.made.error));
      }
    },
  };

  return {
    roots: ['waters'],
    begin(request) {
      inLight = !!request.pictureBands;
      nearFoam = false;
      spentMs = waiting = 0;
      const jobs = inLight ? host.jobs?.() : undefined;
      if (jobs) for (const pattern of [lace, surf]) pattern.ask(jobs, 'going', 0);
      for (const [key, ask] of asking) if (ask.picture < picture) { ask.stop.abort(); asking.delete(key); }
      for (const [key, refusal] of refused) if (refusal.picture < picture) refused.delete(key);
      picture++;
      shores.begin();
      active = waterView(request.debug.system);
      pictured = !request.debug.system || request.debug.system === 'bare' || !!request.pictureBands;
      now = request.time;
      for (const held of [lit, plain, ...first ? [first] : []]) held.begin(!!active || pictured);
      selected.length = 0;
      faults.clear();
    },
    levels: (): Readonly<Record<string, WorldLevel<Cell>>> => active || pictured ? { waters: level } : {},
    get late() { return [...lit.late, ...plain.late, ...Array.from({ length: waiting }, (_, i) => 'water ' + (i + 1)), ...Array.from({ length: shores.asking }, (_, i) => 'shore ' + (i + 1)), ...lace.late ? ['foam'] : [], ...surf.late ? ['the surf'] : []]; },
    get faults() { return [...faults, ...shores.faults]; },
    drawPicture(out) {
      if (waiting && !asking.size) host.wake();
      if (!pictured || !selected.length) return;
      const fallM = grainsFallM(now);
      out.volumes.hold({ key: FALL_KEY, revision: fallM, data: Float32Array.of(fallM, 0, 0, 0) });
      if (nearFoam && lace.made?.ok) out.volumes.hold({ key: LACE_KEY, revision: 1, data: lace.made.value });
      const surfTiles = surf.made?.ok ? surf.made.value : undefined;
      const under = lowerWater(selected, underlay);
      const previous = out.by, laid: WaterLaying[] = [];
      const nameOf = (body: string, tile: { face: number; level: number; i: number; j: number }) => [body, tile.face, tile.level, tile.i, tile.j].join('/');
      // source: OURS, a tile with finer ones over it does not meet its neighbour corner for corner
      const drawn = new Set(selected.filter((_, slot) => !under.covered[slot]).map(({ body, page }) => nameOf(body, page.tile)));
      const running = new Map<number, { readonly tile: WaterTile; octaves: number }>();
      selected.forEach(({ address, body, page, frame, tile: still, made: water, waters, lightAt, size, isHidden }, slot) => {
        // source: OURS, the four quarters of a tile that finer ones hide, or the edge of its world
        if (isHidden || under.covered[slot] === 15) return;
        out.by = address;
        const space = out.space(frame);
        if (still.corners.some(({ clearanceM, reading }) => Math.abs(clearanceM) < Math.max(SURF_DEPTHS * reading.wave.significantHeightM, SURF_DEPTHS / 2))) shores.want(space, body, page.tile, page.radiusM, size.distanceM - size.radiusM, waters);
        const shore = surfTiles && size.distanceM - size.radiusM < WASH_M ? shores.standing(body, page.tile, page.radiusM, map => seaCorner(map.seaward, SHORE_CELL_M, waters, lightAt)) : undefined;
        let { tile, corners } = water;
        if (shore) {
          const had = washedTiles.get(water);
          if (had?.shore === shore.map) ({ tile, corners } = had);
          else {
            tile = washed(still, shore.map, shore.sea);
            corners = tileWaves(page, tile);
            washedTiles.set(water, { tile, corners, shore: shore.map });
          }
        }
        if (!corners.length) return;
        const wet = running.get(space) ?? { tile, octaves: 0 };
        running.set(space, wet);
        for (const { octaves } of corners) wet.octaves |= octaves;
        const openSides = openSidesOf(page.tile, name => drawn.has(nameOf(body, name))), had = packed.get(tile), block = had?.openSides === openSides && had.covered === under.covered[slot]! ? had : packWater(tile, corners, openSides, under.covered[slot]!);
        packed.set(tile, block);
        laid.push({ key: address, frame: space, water: block });
      });
      layWater(out, laid);
      const [first] = running.values();
      if (first) shores.lay(out, now, first.tile.corners[0]!.reading.wave.windSea.shape.state.gravityMS2, surfTiles);
      if (!surfTiles && shores.wants) {
        const jobs = host.jobs?.();
        if (jobs) surf.ask(jobs, 'screen', focalPx);
        if (surf.made && !surf.made.ok) faults.add(answerWords(surf.made.error));
      }
      for (const [space, { tile, octaves }] of running) {
        const { gravityMS2, liquid } = tile.corners[0]!.reading.wave.windSea.shape.state, key = wavesKey(space);
        const named = [gravityMS2, liquid.id, octaves, now].join('/'), before = held.get(key);
        if (before?.named !== named) {
          const tiles = attempt(() => octaveTiles({ gravityMS2, tensionM3S2: liquid.tensionOverDensityM3S2 }, octaves, now),
            (why): AnswerFault => ({ kind: 'not-loaded', face: 'waters', why: String(why) }));
          if (!tiles.ok) { faults.add(answerWords(tiles.error)); continue; }
          held.set(key, { named, revision: (before?.revision ?? 0) + 1, data: tiles.value.rows });
        }
        const { revision, data } = held.get(key)!;
        out.volumes.hold({ key, revision, data });
      }
      out.by = previous;
    },
    drawView(out, view) {
      const mode = waterView('waters/' + view);
      if (!mode || !selected.length) return;
      const under = lowerWater(selected, underlay);
      let brightestNmgy = 0;
      if (mode === 'light') for (const { tile } of selected) for (const corner of tile.corners) {
        brightestNmgy = Math.max(brightestNmgy, enteringLightNmgy(corner));
      }
      const previous = out.by;
      selected.forEach(({ address, frame, tile }, slot) => {
        out.by = address;
        drawWaterTile(out, out.space(frame), tile, under.mesh(slot, tile.pointsM), mode, brightestNmgy);
      });
      out.by = previous;
    },
  };
}
