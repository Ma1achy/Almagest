import type { Frame } from '../../../core/physics/frames/coordinates';
import { seaCore } from '../../../makers/land/sea/core';
import type { RippleTiles } from '../../../makers/land/sea/ripples';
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
import type { GroundSamples } from '../matter/gives';
import { drawWaterTile, enteringLightNmgy, waterView } from './surface/mesh';
import { cornerWaves, pageWaves, waterFaces, wavesOn, type KnownWaves, type PageWaves } from './record';
import { openSidesOf } from './hems';
import { ripplesKey } from './part';
import { waterTile, type WaterTile } from './tile';
import { lowerWater, type DrawTile, type WaterUnderlay } from './underlay';

interface SurfaceReading {
  readonly water: Waters;
  readonly moment: Moment;
  readonly lightAt?: WaterLightAt;
  readonly tiles: WeakMap<GroundSamples, Answer<WaterTile>>;
  readonly waves: WeakMap<GroundSamples, Answer<PageWaves>>;
  readonly anchors: WeakMap<GroundSamples, Answer<PageWaves[]>>;
  readonly known: KnownWaves;
}


interface GroundCell extends Cell {
  readonly patch?: Extent;
  readonly frame?: Frame;
}
interface WaterCell extends DrawTile {
  readonly waves?: PageWaves;
  readonly anchors?: PageWaves[];
  readonly pictureKey: string;
  readonly size: Extent;
}

export async function openWaterWorld(host: WorldHost, underlay: (slots: number) => WaterUnderlay, lightAt: (asked: PlaceAsked) => Promise<Answer<WaterLightAt>>): Promise<OpenWorld> {
  const face = await host.take('waters');
  if (!face.ok) return { roots: [], levels: () => ({}), faults: [answerWords(face.error)] };
  const waters = face.value;
  const selected: WaterCell[] = [];
  const faults = new Set<string>();
  let active: ReturnType<typeof waterView>;
  let pictured = false;
  let inLight = false;
  const revisions = new WeakMap<RippleTiles, number>();
  let rippled = 0;
  const revisionOf = (tiles: RippleTiles) => {
    const at = revisions.get(tiles) ?? ++rippled;
    revisions.set(tiles, at);
    return at;
  };
  let laceMap: Answer<Float32Array> | undefined;
  let nearFoam = false;
  const readings = (lit: boolean) => new Readings<SurfaceReading>({ face: 'waters', lasts: DAYLIGHT_LASTS, wake: () => host.wake(),
    async read(asked, watch) {
      watch(waters);
      const water = await waters.of(asked);
      if (!water.ok) return water;
      const light = lit ? await lightAt(asked) : undefined;
      if (light && !light.ok) return light;
      return succeeded({ water: water.value, moment: asked.moment, lightAt: light?.value, tiles: new WeakMap(), waves: new WeakMap(), anchors: new WeakMap(), known: new Map() });
    } });
  const lit = readings(true), plain = readings(false);
  let now: Moment = 0n;

  const level: WorldLevel<WaterCell, GroundCell> = {
    steady: true,
    *here(parent, eye) {
      const page = parent.picturePage?.(), key = parent.pictureKey;
      if (!page || !key || !parent.patch || !parent.frame) return;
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
        surface = waterTile(page, visit.water, visit.lightAt);
        visit.tiles.set(page, surface);
      }
      if (!surface.ok) { faults.add(key + ' ' + answerWords(surface.error)); return; }
      let waves: PageWaves | undefined;
      let anchors: PageWaves[] | undefined;
      if (pictured) {
        let found = visit.waves.get(page);
        if (!found) {
          found = pageWaves(visit.water, visit.moment, surface.value);
          visit.waves.set(page, found);
        }
        if (!found.ok) { faults.add(key + ' ' + answerWords(found.error)); return; }
        waves = found.value;
        if (inLight && parent.patch.distanceM - parent.patch.radiusM < waves.longestM * eye.focalPx) {
          let local = visit.anchors.get(page);
          if (!local) {
            local = cornerWaves(visit.water, surface.value, waves, visit.known);
            visit.anchors.set(page, local);
          }
          if (!local.ok) { faults.add(key + ' ' + answerWords(local.error)); return; }
          anchors = local.value;
        }
      }
      yield { address: placeKey({ ...place.value, thing: 'water' }), pictureKey: key, body: address,
        frame: parent.frame, page, tile: surface.value, waves, anchors, size: parent.patch };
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
      active = waterView(request.debug.system);
      pictured = !request.debug.system || request.debug.system === 'bare' || !!request.pictureBands;
      now = request.time;
      for (const held of [lit, plain]) held.begin(!!active || pictured);
      selected.length = 0;
      faults.clear();
    },
    levels: (): Readonly<Record<string, WorldLevel<Cell>>> => active || pictured ? { waters: level } : {},
    get late() { return [...lit.late, ...plain.late]; },
    get faults() { return [...faults]; },
    drawPicture(out) {
      if (!pictured || !selected.length) return;
      if (nearFoam && laceMap?.ok) out.volumes.hold({ key: 'waters/lace', revision: 1, data: laceMap.value });
      const under = lowerWater(selected, underlay);
      const previous = out.by, run = new Map<PageWaves, PageWaves>(), tables = new Map<PageWaves['rows'], number>(), bubbled = new Map<string, number>();
      const on = (waves: PageWaves) => {
        const moved = run.get(waves) ?? wavesOn(waves, now);
        run.set(waves, moved);
        return moved;
      };
      const tableOf = ({ rows }: PageWaves) => {
        const at = tables.get(rows) ?? out.waveTable(rows);
        tables.set(rows, at);
        return at;
      };
      const bubblesOf = ({ bubbles }: PageWaves) => {
        const colours = bubbles[1] + '/' + bubbles.at(-1), at = bubbled.get(colours) ?? out.waveTable(bubbles);
        bubbled.set(colours, at);
        return at;
      };
      const nameOf = (body: string, tile: { face: number; level: number; i: number; j: number }) => [body, tile.face, tile.level, tile.i, tile.j].join('/');
      // source: OURS, a tile with finer ones over it does not meet its neighbour corner for corner
      const drawn = new Set(selected.filter((_, slot) => !under.covered[slot]).map(({ body, page }) => nameOf(body, page.tile)));
      selected.forEach(({ address, body, page, frame, tile, waves: read, anchors }, slot) => {
        // source: OURS, the four quarters of a tile that finer ones hide
        if (!read || under.covered[slot] === 15) return;
        out.by = address;
        const waves = on(read), space = out.space(frame);
        out.volumes.hold({ key: ripplesKey(space), revision: revisionOf(waves.ripples), data: waves.ripples.rows });
        const table = tableOf(waves);
        waterFaces(tile, under.mesh(slot, tile.pointsM), waves, table, bubblesOf(waves), (a, b, c) => {
          for (const { pointM, words } of [a, b, c]) out.waterVertex(space, pointM, words);
        }, anchors?.map(on).map(local => ({ waves: local, table: tableOf(local) })), openSidesOf(page.tile, name => drawn.has(nameOf(body, name))));
      });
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
