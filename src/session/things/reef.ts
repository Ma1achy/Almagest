import { standing, inFrame } from '../../core/physics/frames/stand';
import { convert, PC_PER_KM, type Frame } from '../../core/physics/frames/coordinates';
import { dot, len, scale, sub, type Vector3 } from '../../core/math/vec';
import { inCell as seedInCell } from '../../core/random/chain';
import { attemptAsync, succeeded } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import type { OpenWorld, WorldHost } from '../../engine/render/level/open-world';
import type { Cell, Extent, WorldLevel } from '../../engine/render/level/world';
import { GROUND_SIDE } from '../../engine/render/debug-picture/surface/sphere';
import { work } from '../../engine/run/jobs';
import { jobKey } from '../../engine/run/jobs/queue';
import { ItemIndex } from '../../engine/run/things/items';
import type { Cell as Site } from '../../engine/run/things/kind';
import { cellMiddle, cellLevel } from '../../engine/run/things/place';
import { item } from '../../engine/simulate/things/laid-kind';
import { seaLife } from '../../kinds/life/sea-life/world';
import { readHabitatFromFaces, type SeaHabitat } from '../../makers/life/reef/habitat';
import { occupants } from '../../makers/life/reef/occupants';
import { isReef } from '../../makers/life/alien-seas/places';
import { type Colonies, reefPlace, type ReefPlace } from '../../makers/life/reef/places';
import { KELP_RECORD } from '../../makers/life/reef/records';
import { SCHOOL_RADIUS_M } from '../../makers/life/reef/schools';
import { reefJobs, type ReefRequest } from '../../makers/life/reef/standing';
import { mul } from '../../makers/life/flora/growth/kit';
import type { Laid } from '../../makers/shared/laid/shapes';
import type { GroundSamples } from '../../engine/render/matter/gives';
import type { Waters } from '../../makers/land/waters/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { sayFault } from '../plug/register';
import { designNamed } from '../worlds/design';
import { each } from '../../core/math/geometry/components';
import { direction as directionOf } from '../../core/math/geometry/cube';

interface Bed extends Cell { frame?: Frame }
interface SiteCell extends Cell {
  garden?: ReefPlace;
  frame: Frame;
  site: Site;
  asked: PlaceAsked;
  direction: Vector3;
  radiusM: number;
  extent: Extent;
}
interface Growth {
  result?: Answer<readonly Laid[]>;
  used: boolean;
}

interface Reading {
  asked: PlaceAsked;
  result?: Answer<SeaHabitat>;
  used: boolean;
}

interface Sea {
  asked: PlaceAsked;
  waters?: Answer<Waters>;
  readonly beds: WeakMap<GroundSamples, Answer<readonly number[]>>;
  used: boolean;
}

function siteOf({ tile: { face, i, j }, pointsM, radiusM }: GroundSamples, node: number, level: number) {
  const x = node % (GROUND_SIDE + 1), y = Math.floor(node / (GROUND_SIDE + 1));
  const ground = { face, i: i * GROUND_SIDE + x, j: j * GROUND_SIDE + y, level };
  const at: Site['at'] = [face, ground.i, ground.j];
  return { ground, at, floorM: len(pointsM[node]!), ...cellMiddle({ frame: '', level, at }, radiusM) };
}

function wetNodes(page: GroundSamples, waters: Waters, level: number): Answer<readonly number[]> {
  const wet: number[] = [];
  for (let x = 0; x < GROUND_SIDE; x++) for (let y = 0; y < GROUND_SIDE; y++) {
    const node = y * (GROUND_SIDE + 1) + x;
    const { dir, reachM } = siteOf(page, node, level);
    const water = waters.at({ direction: [...dir], cellM: reachM });
    if (!water.ok) return water;
    const { surfacePresent, bodyKind } = water.value;
    if (surfacePresent && (bodyKind === 'sea' || bodyKind === 'pool')) wet.push(node);
  }
  return succeeded(wet);
}

// source: ESTIMATE, the farthest colony of any reef view of scenes.ts
const GARDEN_REACH_M = 45;
function gardenOf(galaxy: string, body: string) {
  const place = designNamed(galaxy)?.scene.spheres.find(({ id }) => id === body)?.land?.place;
  return place?.sea && isReef(place.sea) ? { name: place.sea, direction: directionOf(...place.at) } : undefined;
}

export function reefWorld(host: WorldHost): OpenWorld {
  const seas = new Map<string, Sea>();
  const opening = new Set<string>();
  function seaOf(asked: PlaceAsked) {
    const known = seas.get(asked.address);
    if (known) {
      known.used = true;
      return known;
    }
    const sea: Sea = { asked, beds: new WeakMap(), used: true };
    seas.set(asked.address, sea);
    heard(attemptAsync(async () => {
      const face = await host.take('waters');
      return face.ok ? face.value.of(asked) : face;
    }, (why): AnswerFault => ({ kind: 'not-loaded', face: 'waters', why: String(why) })).then(result => {
      sea.waters = result.ok ? result.value : result;
      if (seas.get(asked.address) === sea) host.wake();
    }), 'Waters at ' + asked.address);
    return sea;
  }
  const planted = new Set<string>();
  const growing = new Map<string, Growth>();
  function grow(request: ReefRequest) {
    const key = jobKey(reefJobs, 'grow', request);
    const known = growing.get(key);
    if (known) {
      known.used = true;
      return known.result;
    }
    const entry: Growth = { used: true };
    growing.set(key, entry);
    heard(attemptAsync(() => work().request<Laid[]>(reefJobs, 'grow', request, 'screen'),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'life', why: String(why) })).then(result => {
      entry.result = result;
      if (growing.get(key) === entry) host.wake();
    }), 'Growing sea life');
  }
  const settling = new Map<ReefPlace, Answer<readonly Colonies[]> | 'asked'>();
  function coloniesOf(place: ReefPlace) {
    const known = settling.get(place);
    if (known) return known === 'asked' ? undefined : known;
    settling.set(place, 'asked');
    heard(attemptAsync(() => work().request<readonly Colonies[]>(reefJobs, 'settle', { place }, 'screen'),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'life', why: String(why) })).then(result => {
      settling.set(place, result);
      host.wake();
    }), 'Settling ' + place);
    return undefined;
  }
  const readings = new Map<string, Reading>();
  const faults = new Set<string>();
  const level: WorldLevel<SiteCell, Bed> = {
    *here(parent, eye) {
      const page = parent.picturePage?.();
      if (!page || !parent.frame || !parent.pictureKey) return;
      const { level } = page.tile;
      const parts = placeParts(parent.pictureKey);
      if (!parts.ok || !parts.value.body) return;
      const { galaxy, star, body } = parts.value;
      const asked = { address: placeKey({ galaxy, star, body }), moment: eye.time };
      const garden = gardenOf(galaxy, body);
      if (garden) {
        if (planted.has(asked.address)) return;
        planted.add(asked.address);
        const { name, direction } = garden, { at } = siteOf(page, 0, level);
        yield { address: placeKey({ galaxy, star, body, thing: 'reef' }), garden: name, site: { frame: parent.frame.id, level, at }, frame: parent.frame, asked,
          direction, radiusM: page.radiusM, extent: { distanceM: 0, radiusM: GARDEN_REACH_M, errorM: 0 } };
        return;
      }
      // source: OURS, a design lists its own life, so nothing of the Earth settles in its sea
      if (designNamed(galaxy)) return;
      const siteLevel = cellLevel(page.radiusM, KELP_RECORD.spacingM);
      if (level + Math.log2(GROUND_SIDE) !== siteLevel) return;
      const sea = seaOf(asked);
      if (!sea.waters) { opening.add(asked.address); return; }
      if (!sea.waters.ok) {
        if (sea.waters.error.kind !== 'nothing-there') faults.add(asked.address + ' ' + sayFault(sea.waters.error));
        return;
      }
      let bed = sea.beds.get(page);
      if (!bed) sea.beds.set(page, bed = wetNodes(page, sea.waters.value, siteLevel));
      if (!bed.ok) { faults.add(parent.pictureKey + ' ' + sayFault(bed.error)); return; }
      const frame = parent.frame;
      const eyeM = scale(convert(eye.at, frame).offset, frame.unitPc * 1000 / PC_PER_KM);
      for (const node of bed.value) {
        const { ground, at, dir, reachM, floorM: radiusM } = siteOf(page, node, siteLevel);
        const site: Site = { frame: frame.id, level: siteLevel, at };
        const distanceM = len(sub(eyeM, scale(dir, radiusM)));
        yield { address: placeKey({ galaxy, star, body, ground, thing: 'reef' }), site, frame, asked, direction: [...dir],
          radiusM, extent: { distanceM, radiusM: reachM, errorM: 0 } };
      }
    },
    size: cell => cell.extent,
    children: () => [],
    flat({ address, garden, site, frame, asked, direction, radiusM, extent }, eye, out) {
      if (garden) {
        const { patch: { habitat } } = reefPlace(garden), place = { frame: frame.id, offset: scale(direction, radiusM / (frame.unitPc * 1000 / PC_PER_KM)), turn: standing(direction) };
        const settled = coloniesOf(garden);
        if (!settled) return [address];
        if (!settled.ok) { faults.add(address + ' ' + sayFault(settled.error)); return; }
        const items = [];
        let waiting = false;
        for (const { form, stands } of settled.value) {
          const made = grow({ form, incidentByBandWm2: habitat.bandIrradianceWm2 });
          if (!made) { waiting = true; continue; }
          if (!made.ok) { faults.add(address + ' ' + sayFault(made.error)); continue; }
          for (const { shape, copies } of made.value) items.push(item(items.length, place, { shape,
            copies: stands.flatMap(({ matrix, tint }) => copies.map(copy => ({ m: mul(matrix, [...copy.m]), tint: each(i => copy.tint[i]! * tint[i]!) }))) }));
        }
        const index = new ItemIndex();
        index.put(site, seaLife, items);
        out.standing.push(...index.all());
        return waiting ? [address] : undefined;
      }
      let reading = readings.get(address);
      if (!reading) {
        const entry: Reading = { used: true, asked };
        readings.set(address, entry);
        const spot = { direction, cellM: extent.radiusM };
        heard(attemptAsync(() => readHabitatFromFaces(host.take, asked, spot, host.seed, host.how),
          (why): AnswerFault => ({ kind: 'not-loaded', face: 'waters', why: String(why) })).then(result => {
          entry.result = result.ok ? result.value : result;
          if (readings.get(address) === entry) host.wake();
        }), 'Reef habitat at ' + address);
        return [address];
      }
      reading.used = true;
      if (!reading.result) return [address];
      if (!reading.result.ok) {
        if (reading.result.error.kind !== 'nothing-there') faults.add(asked.address + ' reef ' + sayFault(reading.result.error));
        return;
      }
      const habitat = reading.result.value;
      if (!habitat.submerged || !habitat.habitable) return;
      if (habitat.missingFaces.length) {
        for (const { face, reason } of habitat.missingFaces) faults.add(asked.address + ' reef ' + face + ' ' + reason);
        return;
      }
      const [face, i, j] = site.at;
      const seed = seedInCell(habitat.seed, 'stand', face, site.level, i, j);
      const metres = frame.unitPc * 1000 / PC_PER_KM;
      const turn = standing(direction);
      const surfaceM = (habitat.floorRadiusM ?? radiusM) + habitat.depthM;
      const offset = scale(direction, surfaceM / metres);
      const relative = scale(sub(convert(eye.at, frame).offset, offset), metres);
      const localEye: Vector3 = [dot(relative, inFrame(turn, [1, 0, 0])), dot(relative, inFrame(turn, [0, 1, 0])), dot(relative, direction)];
      const widthPx = eye.camera.width;
      const fovDeg = 360 / Math.PI * Math.atan(widthPx / (2 * eye.focalPx));
      const schoolSpan = 2 ** Math.max(0, site.level - cellLevel(radiusM, SCHOOL_RADIUS_M * 2));
      const schoolSite = i % schoolSpan === 0 && j % schoolSpan === 0;
      const want = { eye: localEye, look: [0, 0, -habitat.depthM] as Vector3, widthPx, fovDeg };
      const items = [];
      let waiting = false;
      for (const { form, matrix } of occupants({ ...habitat, seed }, want, schoolSite)) {
        const made = grow({ form, incidentByBandWm2: habitat.bandIrradianceWm2 });
        if (!made) { waiting = true; continue; }
        if (!made.ok) { faults.add(address + ' ' + sayFault(made.error)); continue; }
        for (const { shape, copies } of made.value) {
          const placed = copies.map(copy => ({ ...copy, m: mul(matrix, [...copy.m]) }));
          items.push(item(items.length, { frame: frame.id, offset, turn }, { shape, copies: placed }));
        }
      }
      const index = new ItemIndex();
      index.put(site, seaLife, items);
      out.standing.push(...index.all());
      if (waiting) return [address];
    },
  };
  return {
    roots: ['reef'],
    begin(request) {
      faults.clear();
      opening.clear();
      planted.clear();
      for (const [key, sea] of seas) {
        if (!sea.used || sea.asked.moment !== request.time) seas.delete(key);
        sea.used = false;
      }
      for (const [key, entry] of growing) {
        if (!entry.used) growing.delete(key);
        entry.used = false;
      }
      for (const [key, entry] of readings) {
        if (!entry.used || entry.asked.moment !== request.time) readings.delete(key);
        entry.used = false;
      }
    },
    levels: ({ request }): Readonly<Record<string, WorldLevel<Cell>>> => request.pictureBands ? { reef: level } : {},
    get late() { return [...opening]; },
    get faults() { return [...faults]; },
  };
}
