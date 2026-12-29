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
import { waterTile, type WaterTile } from './tile';
import { lowerWater, type DrawTile, type WaterUnderlay } from './underlay';

interface SurfaceReading {
  readonly water: Waters;
  readonly lightAt?: WaterLightAt;
}

interface WetVisit {
  readonly asked: PlaceAsked;
  readonly tiles: WeakMap<GroundSamples, Answer<WaterTile>>;
  readonly lit: boolean;
  reading?: Answer<SurfaceReading>;
}

interface GroundCell extends Cell {
  readonly patch?: Extent;
  readonly frame?: Frame;
}
interface WaterCell extends DrawTile {
  readonly pictureKey: string;
  readonly size: Extent;
}

export async function openWaterWorld(host: WorldHost, underlay: (slots: number) => WaterUnderlay, lightAt: (asked: PlaceAsked) => Promise<Answer<WaterLightAt>>): Promise<OpenWorld> {
  const face = await host.take('waters');
  if (!face.ok) return { roots: [], levels: () => ({}), faults: [answerWords(face.error)] };
  const waters = face.value;
  const visits = new Map<string, WetVisit>();
  const seen = new Set<string>();
  const selected: DrawTile[] = [];
  const waiting = new Set<string>();
  const faults = new Set<string>();
  let active: ReturnType<typeof waterView>;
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
        visit = { asked: { address, moment: eye.time }, lit: active === 'light', tiles: new WeakMap() };
        visits.set(address, visit);
        heard(open(visit), 'Read waters at ' + address);
      }
      if (!visit.reading) { waiting.add(address); return; }
      if (!visit.reading.ok) { faults.add(address + ' ' + answerWords(visit.reading.error)); return; }
      let surface = visit.tiles.get(page);
      if (!surface) {
        surface = waterTile(page, visit.reading.value.water, visit.reading.value.lightAt);
        visit.tiles.set(page, surface);
      }
      if (!surface.ok) { faults.add(key + ' ' + answerWords(surface.error)); return; }
      yield { address: placeKey({ ...place.value, thing: 'water' }), pictureKey: key, body: address,
        frame: parent.frame, page, tile: surface.value, size: parent.patch };
    },
    size: ({ size }) => size,
    children: () => [],
    flat: item => { selected.push(item); },
  };

  return {
    roots: ['waters'],
    begin(request) {
      active = waterView(request.debug.system);
      for (const [address, { asked, lit }] of visits) {
        if (!active || asked.moment !== request.time || !seen.has(address) || lit !== (active === 'light')) visits.delete(address);
      }
      seen.clear();
      selected.length = 0;
      waiting.clear();
      faults.clear();
    },
    levels: (): Readonly<Record<string, WorldLevel<Cell>>> => active ? { waters: level } : {},
    get late() { return [...waiting]; },
    get faults() { return [...faults]; },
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
