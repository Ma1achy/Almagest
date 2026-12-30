import type { Frame } from '../../../core/physics/frames/coordinates';
import { attemptAsync, succeeded } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { WaterLightAt } from '../../../makers/land/waters/light/incident';
import type { Waters } from '../../../makers/land/waters/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../../universe/address/faces';
import { placeKey, placeParts, touches } from '../../../universe/address/place-key';
import { answerWords } from '../../simulate/settlements/face-fault';
import type { OpenWorld, WorldHost } from '../level/open-world';
import type { Cell, Extent, WorldLevel } from '../level/world';
import type { GroundSamples } from '../matter/gives';
import { drawWaterTile, enteringLightNmgy, waterView } from './mesh';
import { pageWaves, waterFaces, type PageWaves } from './record';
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
  readonly lit: boolean;
  reading?: Answer<SurfaceReading>;
}

interface GroundCell extends Cell {
  readonly patch?: Extent;
  readonly frame?: Frame;
}
interface WaterCell extends DrawTile {
  readonly waves?: PageWaves;
  readonly pictureKey: string;
  readonly size: Extent;
}

export async function openWaterWorld(host: WorldHost, underlay: (slots: number) => WaterUnderlay, lightAt: (asked: PlaceAsked) => Promise<Answer<WaterLightAt>>): Promise<OpenWorld> {
  const face = await host.take('waters');
  if (!face.ok) return { roots: [], levels: () => ({}), faults: [answerWords(face.error)] };
  const waters = face.value;
  const visits = new Map<string, WetVisit>();
  const seen = new Set<string>();
  const selected: (DrawTile & { waves?: PageWaves })[] = [];
  const waiting = new Set<string>();
  const faults = new Set<string>();
  let active: ReturnType<typeof waterView>;
  let pictured = false;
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
        visit = { asked: { address, moment: eye.time }, lit: pictured || active === 'light', tiles: new WeakMap(), waves: new WeakMap() };
        visits.set(address, visit);
        heard(open(visit), 'Read waters at ' + address);
      }
      if (!visit.reading) { waiting.add(address); return; }
      if (!visit.reading.ok) {
        // A world with nowhere for water to collect is usual in a picture, and no fault of it.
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
      if (pictured) {
        let found = visit.waves.get(page);
        if (!found) {
          found = pageWaves(visit.reading.value.water, visit.asked.moment, surface.value.pointsM);
          visit.waves.set(page, found);
        }
        if (!found.ok) { faults.add(key + ' ' + answerWords(found.error)); return; }
        waves = found.value;
      }
      yield { address: placeKey({ ...place.value, thing: 'water' }), pictureKey: key, body: address,
        frame: parent.frame, page, tile: surface.value, waves, size: parent.patch };
    },
    size: ({ size }) => size,
    children: () => [],
    flat: item => { selected.push(item); },
  };

  return {
    roots: ['waters'],
    begin(request) {
      active = waterView(request.debug.system);
      pictured = !request.debug.system;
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
      const under = lowerWater(selected, underlay);
      const previous = out.by;
      selected.forEach(({ address, frame, tile, waves }, slot) => {
        if (!waves) return;
        out.by = address;
        const space = out.space(frame), table = out.waveTable(waves.rows);
        waterFaces(tile, under.mesh(slot, tile.pointsM), waves, table, (a, b, c) => {
          for (const { pointM, words } of [a, b, c]) out.waterVertex(space, pointM, words);
        });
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
