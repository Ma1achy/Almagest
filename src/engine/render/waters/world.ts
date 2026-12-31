import type { Frame } from '../../../core/physics/frames/coordinates';
import { seaCore } from '../../../makers/land/sea/core';
import type { RippleTiles } from '../../../makers/land/sea/ripples';
import { lacePyramid } from '../../../makers/land/sea/lace';
import { attempt, attemptAsync, succeeded } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { WaterLightAt } from '../../../makers/land/waters/light/incident';
import type { Waters } from '../../../makers/land/waters/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../../universe/address/faces';
import { placeKey, placeParts, touches } from '../../../universe/address/place-key';
import { answerWords } from '../../simulate/settlements/face-fault';
import type { OpenWorld, WorldHost } from '../level/open-world';
import type { Cell, Extent, WorldLevel } from '../level/world';
import type { GroundSamples } from '../matter/gives';
import { drawWaterTile, enteringLightNmgy, waterView } from './surface/mesh';
import { cornerWaves, pageWaves, waterFaces, type KnownWaves, type PageWaves } from './record';
import { openSidesOf } from './hems';
import { ripplesKey } from './part';
import { waterTile, type WaterTile } from './tile';
import { lowerWater, type DrawTile, type WaterUnderlay } from './underlay';

interface SurfaceReading {
  readonly water: Waters;
  readonly lightAt?: WaterLightAt;
}

interface WetVisit {
  readonly asked: PlaceAsked;
  readonly tiles: WeakMap<GroundSamples, Answer<WaterTile>>;
  readonly waves: WeakMap<GroundSamples, Answer<PageWaves>>;
  readonly anchors: WeakMap<GroundSamples, Answer<PageWaves[]>>;
  readonly lit: boolean;
  known: KnownWaves;
  reading?: Answer<SurfaceReading>;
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
  const visits = new Map<string, WetVisit>();
  const seen = new Set<string>();
  const selected: WaterCell[] = [];
  const waiting = new Set<string>();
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
  waters.moved?.(moved => {
    for (const address of visits.keys()) if (touches(moved, address)) visits.delete(address);
    host.wake();
  });

  async function read({ asked, lit }: WetVisit): Promise<Answer<SurfaceReading>> {
    const water = await waters.of(asked);
    if (!water.ok) return water;
    if (!lit) return succeeded({ water: water.value });
    const light = await lightAt(asked);
    return light.ok ? succeeded({ water: water.value, lightAt: light.value }) : light;
  }

  async function open(visit: WetVisit) {
    const got = await attemptAsync(() => read(visit), (why): AnswerFault =>
      ({ kind: 'not-loaded', face: 'waters', why: String(why) }));
    if (visits.get(visit.asked.address) !== visit) return;
    visit.reading = got.ok ? got.value : got;
    host.wake();
  }

  const level: WorldLevel<WaterCell, GroundCell> = {
    steady: true,
    *here(parent, eye) {
      const page = parent.picturePage?.(), key = parent.pictureKey;
      if (!page || !key || !parent.patch || !parent.frame) return;
      const place = placeParts(key);
      if (!place.ok || !place.value.body) return;
      const { galaxy, star, body } = place.value;
      const address = placeKey({ galaxy, star, body });
      seen.add(address);
      let visit = visits.get(address);
      if (!visit) {
        visit = { asked: { address, moment: eye.time }, lit: pictured || active === 'light', known: new Map(), anchors: new WeakMap(), tiles: new WeakMap(), waves: new WeakMap() };
        visits.set(address, visit);
        heard(open(visit), 'Read waters at ' + address);
      }
      if (!visit.reading) { waiting.add(address); return; }
      if (!visit.reading.ok) {
        if (!pictured || visit.reading.error.kind !== 'nothing-there') faults.add(address + ' ' + answerWords(visit.reading.error));
        return;
      }
      let surface = visit.tiles.get(page);
      if (!surface) {
        surface = waterTile(page, visit.reading.value.water, visit.reading.value.lightAt);
        visit.tiles.set(page, surface);
      }
      if (!surface.ok) { faults.add(key + ' ' + answerWords(surface.error)); return; }
      let waves: PageWaves | undefined;
      let anchors: PageWaves[] | undefined;
      if (pictured) {
        let found = visit.waves.get(page);
        if (!found) {
          found = pageWaves(visit.reading.value.water, visit.asked.moment, surface.value);
          visit.waves.set(page, found);
        }
        if (!found.ok) { faults.add(key + ' ' + answerWords(found.error)); return; }
        waves = found.value;
        if (inLight && parent.patch.distanceM - parent.patch.radiusM < waves.longestM * eye.focalPx) {
          let local = visit.anchors.get(page);
          if (!local) {
            local = cornerWaves(visit.reading.value.water, surface.value, waves, visit.known);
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
      for (const [address, { asked, lit }] of visits) {
        if (!active && !pictured || asked.moment !== request.time || !seen.has(address) || lit !== (pictured || active === 'light')) visits.delete(address);
      }
      seen.clear();
      selected.length = 0;
      waiting.clear();
      faults.clear();
    },
    levels: (): Readonly<Record<string, WorldLevel<Cell>>> => active || pictured ? { waters: level } : {},
    get late() { return [...waiting]; },
    get faults() { return [...faults]; },
    drawPicture(out) {
      if (!pictured || !selected.length) return;
      if (nearFoam && laceMap?.ok) out.volumes.hold({ key: 'waters/lace', revision: 1, data: laceMap.value });
      const under = lowerWater(selected, underlay);
      const previous = out.by, tables = new Map<PageWaves['rows'], number>(), bubbled = new Map<string, number>();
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
      selected.forEach(({ address, body, page, frame, tile, waves, anchors }, slot) => {
        // source: OURS, the four quarters of a tile that finer ones hide
        if (!waves || under.covered[slot] === 15) return;
        out.by = address;
        const space = out.space(frame);
        out.volumes.hold({ key: ripplesKey(space), revision: revisionOf(waves.ripples), data: waves.ripples.rows });
        const table = tableOf(waves);
        waterFaces(tile, under.mesh(slot, tile.pointsM), waves, table, bubblesOf(waves), (a, b, c) => {
          for (const { pointM, words } of [a, b, c]) out.waterVertex(space, pointM, words);
        }, anchors?.map(local => ({ waves: local, table: tableOf(local) })), openSidesOf(page.tile, name => drawn.has(nameOf(body, name))));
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
