import type { Frame } from '../../../core/physics/frames/coordinates';
import { seaCore } from '../../../makers/land/sea/core';
import { octaveTiles } from '../../../makers/land/sea/octaves';
import { lacePyramid } from '../../../makers/land/sea/lace';
import { attempt, succeeded } from '../../../core/result';
import type { WaterLightAt } from '../../../makers/land/waters/light/incident';
import type { Waters } from '../../../makers/land/waters/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { DAYLIGHT_LASTS, Readings } from '../../../universe/address/readings';
import type { Moment } from '../../../universe/time/clock';
import { answerWords } from '../../simulate/settlements/face-fault';
import type { OpenWorld, WorldHost } from '../level/open-world';
import type { Cell, Extent, WorldLevel } from '../level/world';
import { BoundedMap } from '../../../core/memory/cache';
import type { TileAt } from '../../../universe/address/place-key';
import { drawWaterTile, enteringLightNmgy, waterView } from './surface/mesh';
import { tileWaves, waterFaces, type BubbleRows, type CornerWaves } from './record';
import { openSidesOf } from './hems';
import { LACE_KEY, wavesKey } from './part';
import { Shores } from './shores';
import { washed } from './wash';
import type { ShoreMap } from '../../../makers/land/waters/shore/solve';
import { seaCorner, waterTile, type Bed, type WaterTile } from './tile';
import { lowerWater, type DrawTile, type WaterUnderlay } from './underlay';

interface SurfaceReading {
  readonly water: Waters;
  readonly lightAt?: WaterLightAt;
  readonly tiles: WeakMap<Bed, Answer<WaterTile>>;
  readonly waves: WeakMap<Bed, { readonly tile: WaterTile; readonly corners: CornerWaves[]; readonly shore?: ShoreMap }>;
}


interface GroundCell extends Cell {
  readonly patch?: Extent;
  readonly tile?: TileAt;
  readonly radiusM?: number;
  readonly frame?: Frame;
}

// source: OURS, twice the pieces of ground that a picture asks for at most
const PLACES = 4096;
// source: OURS, some 50 ms of a picture; the rest comes in the next ones, coarse before fine, and the coarser stand for them
const MADE_AT_ONCE = 48;
// source: OURS, waves begin to feel a shore enough to be seen some four of their heights deep
const SURF_DEPTHS = 4, SHORE_CELL_M = 200;
// source: OURS, a wash is a few centimetres of water, seen from no farther
const WASH_M = 400;
interface WaterCell extends DrawTile {
  readonly waves: SurfaceReading['waves'];
  readonly waters: Waters;
  readonly lightAt?: WaterLightAt;
  readonly pictureKey: string;
  readonly size: Extent;
}

export async function openWaterWorld(host: WorldHost, underlay: (slots: number) => WaterUnderlay, lightAt: (asked: PlaceAsked) => Promise<Answer<WaterLightAt>>): Promise<OpenWorld> {
  const face = await host.take('waters');
  if (!face.ok) return { roots: [], levels: () => ({}), faults: [answerWords(face.error)] };
  const waters = face.value;
  const selected: WaterCell[] = [];
  const faults = new Set<string>();
  const places = new BoundedMap<string, Bed>(PLACES);
  let made = 0, waiting = 0;
  let active: ReturnType<typeof waterView>;
  let pictured = false;
  let inLight = false;
  const held = new Map<string, { readonly named: string; readonly revision: number; readonly data: Float32Array }>();
  let laceMap: Answer<Float32Array> | undefined;
  let nearFoam = false;
  const shores = new Shores(() => host.wake());
  const readings = (lit: boolean) => new Readings<SurfaceReading>({ face: 'waters', lasts: DAYLIGHT_LASTS, wake: () => host.wake(),
    async read(asked, watch) {
      watch(waters);
      const water = await waters.of(asked);
      if (!water.ok) return water;
      const light = lit ? await lightAt(asked) : undefined;
      if (light && !light.ok) return light;
      return succeeded({ water: water.value, lightAt: light?.value, tiles: new WeakMap(), waves: new WeakMap() });
    } });
  const lit = readings(true), plain = readings(false);
  let now: Moment = 0n;

  const level: WorldLevel<WaterCell, GroundCell> = {
    steady: true,
    *here(parent, eye) {
      const { tile, radiusM, pictureKey: key } = parent;
      if (!key || !parent.patch || !parent.frame) return;
      const page: Bed | undefined = parent.picturePage?.() ?? (tile && radiusM ? places.getOrMake(key, () => ({ tile, radiusM,
        ...tile.level && { above: { face: tile.face, level: tile.level - 1, i: tile.i >> 1, j: tile.j >> 1 } } })) : undefined);
      if (!page) return;
      const place = placeParts(key);
      if (!place.ok || !place.value.body) return;
      const { galaxy, star, body } = place.value;
      const address = placeKey({ galaxy, star, body });
      const reading = (pictured || active === 'light' ? lit : plain).at({ address, moment: eye.time });
      if (!reading) return;
      if (!reading.ok) {
        if (!pictured || reading.error.kind !== 'nothing-there') faults.add(address + ' ' + answerWords(reading.error));
        return;
      }
      const visit = reading.value;
      let surface = visit.tiles.get(page);
      if (!surface) {
        if (made >= MADE_AT_ONCE) { waiting++; return; }
        made++;
        surface = waterTile(page, visit.water, visit.lightAt);
        visit.tiles.set(page, surface);
      }
      if (!surface.ok) { faults.add(key + ' ' + answerWords(surface.error)); return; }
      yield { address: placeKey({ ...place.value, thing: 'water' }), pictureKey: key, body: address,
        frame: parent.frame, page, tile: surface.value, waves: visit.waves, waters: visit.water, lightAt: visit.lightAt, size: parent.patch };
    },
    size: ({ size }) => size,
    children: () => [],
    flat(item, eye) {
      selected.push(item);
      // source: sea-maker Lace::cover, last pattern spans 31 m across four texels.
      if (inLight && !nearFoam && item.size.distanceM - item.size.radiusM < 31 / 4 * eye.focalPx
        && item.tile.corners.some(c => c.reading.wave.foamShare > 0)) {
        nearFoam = true;
        laceMap ??= attempt(() => seaCore.ask(core => lacePyramid(core).data),
          (why): AnswerFault => ({ kind: 'not-loaded', face: 'waters', why: String(why) }));
        if (!laceMap.ok) faults.add(answerWords(laceMap.error));
      }
    },
  };

  return {
    roots: ['waters'],
    begin(request) {
      inLight = !!request.pictureBands;
      nearFoam = false;
      made = waiting = 0;
      shores.begin();
      active = waterView(request.debug.system);
      pictured = !request.debug.system || request.debug.system === 'bare' || !!request.pictureBands;
      now = request.time;
      for (const held of [lit, plain]) held.begin(!!active || pictured);
      selected.length = 0;
      faults.clear();
    },
    levels: (): Readonly<Record<string, WorldLevel<Cell>>> => active || pictured ? { waters: level } : {},
    get late() { return [...lit.late, ...plain.late, ...Array.from({ length: waiting }, (_, i) => 'water ' + (i + 1)), ...Array.from({ length: shores.asking }, (_, i) => 'shore ' + (i + 1))]; },
    get faults() { return [...faults, ...shores.faults]; },
    drawPicture(out) {
      if (waiting) host.wake();
      if (!pictured || !selected.length) return;
      if (nearFoam && laceMap?.ok) out.volumes.hold({ key: LACE_KEY, revision: 1, data: laceMap.value });
      const under = lowerWater(selected, underlay);
      const previous = out.by, tables = new Map<CornerWaves, number>(), bubbled = new Map<string, number>();
      const tableOf = (corner: CornerWaves) => {
        const at = tables.get(corner) ?? out.waveTable(corner.rows);
        tables.set(corner, at);
        return at;
      };
      const bubblesOf = (bubbles: BubbleRows) => {
        const colours = bubbles[1] + '/' + bubbles.at(-1), at = bubbled.get(colours) ?? out.waveTable(bubbles);
        bubbled.set(colours, at);
        return at;
      };
      const nameOf = (body: string, tile: { face: number; level: number; i: number; j: number }) => [body, tile.face, tile.level, tile.i, tile.j].join('/');
      // source: OURS, a tile with finer ones over it does not meet its neighbour corner for corner
      const drawn = new Set(selected.filter((_, slot) => !under.covered[slot]).map(({ body, page }) => nameOf(body, page.tile)));
      const running = new Map<number, { readonly tile: WaterTile; octaves: number }>();
      selected.forEach(({ address, body, page, frame, tile: still, waves, waters, lightAt, size }, slot) => {
        // source: OURS, the four quarters of a tile that finer ones hide
        if (under.covered[slot] === 15) return;
        out.by = address;
        const space = out.space(frame);
        if (still.corners.some(({ clearanceM, reading }) => Math.abs(clearanceM) < Math.max(SURF_DEPTHS * reading.wave.significantHeightM, SURF_DEPTHS / 2))) shores.want(space, body, page.tile, page.radiusM, size.distanceM - size.radiusM, waters);
        const shore = size.distanceM - size.radiusM < WASH_M ? shores.standing(body, page.tile, page.radiusM, map => seaCorner(map.seaward, SHORE_CELL_M, waters, lightAt)) : undefined;
        const kept = waves.get(page), tile = kept?.shore === shore?.map ? kept?.tile ?? still : shore ? washed(still, shore.map, shore.sea) : still;
        const corners = kept?.tile === tile ? kept.corners : tileWaves(page, tile);
        waves.set(page, { tile, corners, shore: shore?.map });
        if (!corners.length) return;
        const wet = running.get(space) ?? { tile, octaves: 0 };
        running.set(space, wet);
        for (const { octaves } of corners) wet.octaves |= octaves;
        const placed = corners.map(corner => ({ table: tableOf(corner), bubbles: bubblesOf(corner.bubbles) }));
        waterFaces(tile, under.mesh(slot, tile.pointsM), corners, placed, now, (a, b, c) => {
          for (const { pointM, words } of [a, b, c]) out.waterVertex(space, pointM, words);
        }, openSidesOf(page.tile, name => drawn.has(nameOf(body, name))));
      });
      const [first] = running.values();
      if (first) shores.lay(out, now, first.tile.corners[0]!.reading.wave.windSea.shape.state.gravityMS2, 1);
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
