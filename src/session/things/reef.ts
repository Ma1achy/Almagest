import { standing, inFrame } from '../../core/physics/frames/stand';
import { convert, PC_PER_KM, type Frame, type Vec3 } from '../../core/physics/frames/coordinates';
import { dot, len, scale, sub, type Vector3 } from '../../core/math/vec';
import { inCell as seedInCell } from '../../core/random/chain';
import { attemptAsync } from '../../core/result';
import { BoundedMap } from '../../core/memory/cache';
import { landDate } from '../../makers/land/planet-sites/living/land-date';
import { wetPlaces, wetSoon } from '../waters/ahead-jobs';
import { heard } from '../../core/workers/spawn';
import { eyeSpotOnBody, quantizedDirectionKey, type EyeSpot } from '../../engine/render/level/eye-spot';
import type { OpenWorld, WorldHost } from '../../engine/render/level/open-world';
import type { Cell, Extent, WorldLevel } from '../../engine/render/level/world';
import { flatPanel, type PanelLine } from '../../engine/render/debug-picture/cells';
import { Shape } from '../../engine/render/debug-picture/scene';
import { GROUND_SIDE } from '../../engine/render/debug-picture/surface/sphere';
import { hasWorkers, work } from '../../engine/run/jobs';
import { jobKey } from '../../engine/run/jobs/queue';
import { ItemIndex } from '../../engine/run/things/items';
import type { Cell as Site } from '../../engine/run/things/kind';
import { cellMiddle, cellLevel } from '../../engine/run/things/place';
import { item } from '../../engine/simulate/things/laid-kind';
import { seaLife } from '../../kinds/life/sea-life/world';
import { bleachingAndAgeState, coverAtSpot, habitatOrganisms, readHabitatFromFaces, type BleachingPhase, type SeaCommunityKind, type SeaHabitat } from '../../makers/life/reef/habitat';
import { occupants } from '../../makers/life/reef/occupants';
import { isReef } from '../../makers/life/alien-seas/places';
import { type Colonies, reefPlaceLight, type ReefPlace } from '../../makers/life/reef/places';
import { KELP_RECORD } from '../../makers/life/reef/records';
import { SCHOOL_RADIUS_M } from '../../makers/life/reef/schools';
import { reefJobs, type ReefRequest } from '../../makers/life/reef/standing';
import { mul } from '../../makers/life/flora/growth/kit';
import type { Laid } from '../../makers/shared/laid/shapes';
import type { GroundSamples } from '../../engine/render/matter/gives';
import type { Waters } from '../../makers/land/waters/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../universe/address/faces';
import { bodyKeyOf, placeKey, placeParts } from '../../universe/address/place-key';
import { readFace, Readings } from '../../universe/address/readings';
import { SECOND } from '../../universe/time/clock';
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

// source: ESTIMATE, half a minute of tide or of the Sun does not change what lives on a sea floor
const SEA_LASTS = 30n * SECOND;

function siteOf({ tile: { face, i, j }, pointsM, radiusM }: GroundSamples, node: number, level: number) {
  const x = node % (GROUND_SIDE + 1), y = Math.floor(node / (GROUND_SIDE + 1));
  const ground = { face, i: i * GROUND_SIDE + x, j: j * GROUND_SIDE + y, level };
  const at: Site['at'] = [face, ground.i, ground.j];
  return { ground, at, floorM: len(pointsM[node]!), ...cellMiddle({ frame: '', level, at }, radiusM) };
}

// source: ESTIMATE, the farthest colony of any reef view of scenes.ts
const GARDEN_REACH_M = 45;
function gardenOf(galaxy: string, body: string) {
  const place = designNamed(galaxy)?.scene.spheres.find(({ id }) => id === body)?.land?.place;
  return place?.sea && isReef(place.sea) ? { name: place.sea, direction: directionOf(...place.at) } : undefined;
}

interface SampledReefSite {
  readonly frame: Frame;
  readonly offset: Vector3;
  readonly habitat: SeaHabitat;
}

const COMMUNITY_ABGR: Record<SeaCommunityKind, number> = {
  dry: 0xff708090,
  'coral-reef': 0xff7090ff,
  'kelp-forest': 0xff40b868,
  'seagrass-meadow': 0xff50d890,
  'hydrothermal-vent': 0xff3050ff,
  'pelagic-drifters': 0xffe0b050,
  'barren-seafloor': 0xff909090,
};

const BLEACHING_ABGR: Record<BleachingPhase, number> = {
  healthy: 0xff50d870,
  stressed: 0xff40c0ff,
  bleached: 0xfff8f8f8,
  recovering: 0xffe0d050,
  dead: 0xff787878,
};

function shareColour(share: number): number {
  const clamped = Math.max(0, Math.min(1, share));
  const red = Math.round(50 + 200 * clamped);
  const green = Math.round(80 + 160 * Math.sqrt(clamped));
  const blue = Math.round(180 * (1 - clamped) + 40);
  return (0xff000000 | (blue << 16) | (green << 8) | red) >>> 0;
}

export function reefWorld(host: WorldHost): OpenWorld {
  const opening = new Set<string>();
  const wake = () => host.wake();
  const seas = new Readings<Waters>({ face: 'waters', lasts: SEA_LASTS, wake, read: (asked, watch) => readFace(host.take('waters'), asked, watch) });
  const beds = new BoundedMap<string, Answer<readonly number[]> | 'asked'>(2048);
  const planted = new Set<string>();
  const growing = new Map<string, Growth>();
  const sampled = new Map<string, SampledReefSite>();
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
  const readings = new Readings<SeaHabitat, PlaceAsked & { readonly body: PlaceAsked; readonly spot: { direction: Vec3; cellM: number } }>({ face: 'waters', lasts: SEA_LASTS, wake, within: ({ body }) => body.address,
    read: ({ body, spot }) => readHabitatFromFaces(host.take, body, spot, host.seed, host.how) });
  const faults = new Set<string>();
  let eyeSpot: { readonly bodyKey: string; readonly spot: EyeSpot; readonly reading: Answer<SeaHabitat> | undefined } | undefined;
  let missingSpot: string | undefined;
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
      const sea = seas.at(asked);
      if (!sea) { opening.add(asked.address); return; }
      if (!sea.ok) {
        if (sea.error.kind !== 'nothing-there') faults.add(asked.address + ' ' + sayFault(sea.error));
        return;
      }
      const { face, i, j } = page.tile, key = [parent.pictureKey, landDate(eye.time)].join(' '), place = { face, i, j, level: siteLevel, radiusM: page.radiusM };
      if (!hasWorkers() && !beds.get(key)) beds.set(key, wetPlaces(sea.value, place));
      const bed = beds.get(key);
      if (!bed) {
        beds.set(key, 'asked');
        const water = { universe: { seed: host.seed, how: host.how }, address: asked.address, ticks: String(landDate(asked.moment)) };
        heard(wetSoon({ sea: water, ...place }).then(found => { beds.set(key, found); host.wake(); }), 'The wet places of ' + parent.pictureKey);
      }
      if (!bed || bed === 'asked') { opening.add(asked.address); return; }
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
        const incidentByBandWm2 = reefPlaceLight(garden), place = { frame: frame.id, offset: scale(direction, radiusM / (frame.unitPc * 1000 / PC_PER_KM)), turn: standing(direction) };
        const settled = coloniesOf(garden);
        if (!settled) return [address];
        if (!settled.ok) { faults.add(address + ' ' + sayFault(settled.error)); return; }
        const items = [];
        let waiting = false;
        for (const { form, stands } of settled.value) {
          const made = grow({ form, incidentByBandWm2 });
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
      const reading = readings.at({ address, moment: asked.moment, body: asked, spot: { direction, cellM: extent.radiusM } });
      if (!reading) return [address];
      if (!reading.ok) {
        if (reading.error.kind !== 'nothing-there') faults.add(asked.address + ' reef ' + sayFault(reading.error));
        return;
      }
      const habitat = reading.value;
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
      sampled.set(address, { frame, offset, habitat });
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
      sampled.clear();
      eyeSpot = undefined;
      missingSpot = undefined;
      seas.begin();
      readings.begin();
      for (const [key, entry] of growing) {
        if (!entry.used) growing.delete(key);
        entry.used = false;
      }
      if (request.debug.system?.startsWith('reef/')) {
        const bodyKey = bodyKeyOf(request.address);
        const spotResult = eyeSpotOnBody(request, bodyKey);
        if (bodyKey && spotResult.ok) {
          const spot = spotResult.value;
          const reading = readings.at({
            address: `${bodyKey}#reef-eye@${quantizedDirectionKey(spot.direction)}`,
            moment: request.time,
            body: { address: bodyKey, moment: request.time },
            spot: { direction: spot.direction, cellM: spot.cellM },
          });
          eyeSpot = { bodyKey, spot, reading };
        } else if (bodyKey && !spotResult.ok) {
          missingSpot = `${request.debug.system}: ${spotResult.error.message}`;
        }
      }
    },
    levels: ({ request }): Readonly<Record<string, WorldLevel<Cell>>> =>
      request.pictureBands || request.debug.system?.startsWith('reef/') ? { reef: level } : {},
    drawView(out, view, request, frameReading) {
      if (view !== 'cover' && view !== 'bleaching' && view !== 'zones' && view !== 'fluorescence') return;
      const { width, height } = request.camera;
      const sites = [...sampled.values()];
      const bodyKey = bodyKeyOf(request.address);
      const remembered = eyeSpot;
      const spotResult = !sites.length ? eyeSpotOnBody(request, bodyKey, frameReading) : undefined;
      const spot = !sites.length
        ? (spotResult?.ok ? spotResult.value : (remembered && remembered.bodyKey === bodyKey ? remembered.spot : undefined))
        : undefined;
      const underEye = !sites.length && bodyKey && spot
        ? (remembered && remembered.bodyKey === bodyKey && remembered.reading && quantizedDirectionKey(remembered.spot.direction) === quantizedDirectionKey(spot.direction)
          ? remembered.reading
          : readings.at({
            address: `${bodyKey}#reef-eye@${quantizedDirectionKey(spot.direction)}`,
            moment: request.time,
            body: { address: bodyKey, moment: request.time },
            spot: { direction: spot.direction, cellM: spot.cellM },
          }))
        : undefined;
      if (!sites.length) {
        if (!bodyKey || !spot) {
          missingSpot = bodyKey && spotResult && !spotResult.ok
            ? `reef/${view}: ${spotResult.error.message}`
            : `reef/${view}: no ocean spot under the eye`;
          return;
        }
        missingSpot = undefined;
        if (!underEye) {
          flatPanel(out, width, height, [{ text: `Reef (${view}): reading marine habitat at ${bodyKey}...`, colour: 0xff80d8ff }]);
          return;
        }
        if (!underEye.ok) {
          flatPanel(out, width, height, [{ text: `Reef (${view}): ${sayFault(underEye.error)}`, colour: 0xff4040ff }]);
          return;
        }
      } else {
        missingSpot = undefined;
      }
      const habitats: readonly SeaHabitat[] = sites.length ? sites.map(site => site.habitat) : [underEye!.ok ? underEye!.value : undefined!].filter(Boolean);
      const lines: PanelLine[] = [];
      if (view === 'cover') {
        let totalSum = 0;
        let coralSum = 0;
        let kelpSum = 0;
        let grassSum = 0;
        for (const site of sites) {
          const cover = coverAtSpot(site.habitat, habitatOrganisms(site.habitat));
          const benthic = Math.min(1, cover.coralCover + cover.kelpCover + cover.seagrassCover + cover.weedCover + cover.spongeCover + cover.softCover);
          out.mark(out.space(site.frame), site.offset[0], site.offset[1], site.offset[2], shareColour(benthic), 9, 2, Shape.pin);
        }
        for (const habitat of habitats) {
          const cover = coverAtSpot(habitat, habitatOrganisms(habitat));
          const benthic = Math.min(1, cover.coralCover + cover.kelpCover + cover.seagrassCover + cover.weedCover + cover.spongeCover + cover.softCover);
          totalSum += benthic;
          coralSum += cover.coralCover;
          kelpSum += cover.kelpCover;
          grassSum += cover.seagrassCover;
        }
        const count = Math.max(1, habitats.length);
        const first = habitats[0]!;
        lines.push({ text: `Coral & weed cover   ${sites.length ? `${sites.length} live sites` : bodyKey}`, colour: 0xff80f0a0 });
        lines.push({ text: `Total ${(totalSum / count * 100).toFixed(1)}%   Coral ${(coralSum / count * 100).toFixed(1)}%   Kelp ${(kelpSum / count * 100).toFixed(1)}%   Seagrass ${(grassSum / count * 100).toFixed(1)}%` });
        lines.push({ text: `Depth ${first.depthM.toFixed(1)} m   Submerged ${first.submerged ? 'yes' : 'no'}   Habitable ${first.habitable ? 'yes' : (first.habitabilityReason ?? 'no')}` });
      } else if (view === 'bleaching') {
        const phases = new Map<BleachingPhase, number>();
        let dhwMax = 0;
        let bleachMax = 0;
        for (const site of sites) {
          const thermal = bleachingAndAgeState(site.habitat, site.habitat.seed);
          out.mark(out.space(site.frame), site.offset[0], site.offset[1], site.offset[2], BLEACHING_ABGR[thermal.phase], 9, 2, Shape.pin);
        }
        for (const habitat of habitats) {
          const thermal = bleachingAndAgeState(habitat, habitat.seed);
          phases.set(thermal.phase, (phases.get(thermal.phase) ?? 0) + 1);
          dhwMax = Math.max(dhwMax, thermal.thermalStressDhw);
          bleachMax = Math.max(bleachMax, thermal.bleachShare);
        }
        lines.push({ text: `Coral bleaching   peak ${dhwMax.toFixed(2)} DHW   bleach ${(bleachMax * 100).toFixed(1)}%`, colour: dhwMax >= 4 ? 0xff4080ff : 0xff60e880 });
        for (const [phaseName, count] of phases) {
          lines.push({ text: `${phaseName.padEnd(12)} ${count}/${habitats.length} sites`, colour: BLEACHING_ABGR[phaseName] });
        }
      } else if (view === 'zones') {
        const communities = new Map<SeaCommunityKind, number>();
        for (const site of sites) {
          const cover = coverAtSpot(site.habitat, habitatOrganisms(site.habitat));
          out.mark(out.space(site.frame), site.offset[0], site.offset[1], site.offset[2], COMMUNITY_ABGR[cover.community], 9, 2, Shape.pin);
        }
        for (const habitat of habitats) {
          const cover = coverAtSpot(habitat, habitatOrganisms(habitat));
          communities.set(cover.community, (communities.get(cover.community) ?? 0) + 1);
        }
        const first = habitats[0]!;
        lines.push({ text: `Sea floor zones   ${first.depthZone}   ${first.depthM.toFixed(1)} m   ${(first.warmthK - 273.15).toFixed(1)} C`, colour: 0xff80d8ff });
        for (const [community, count] of communities) {
          lines.push({ text: `${community.padEnd(18)} ${count}/${habitats.length} sites`, colour: COMMUNITY_ABGR[community] });
        }
      } else {
        let maxBlueWm2 = 0;
        let activeVents = 0;
        for (const site of sites) {
          const blueWm2 = (site.habitat.bandIrradianceWm2[1] ?? 0) + (site.habitat.bandIrradianceWm2[2] ?? 0);
          const glow = site.habitat.ventActive ? 0xff4060ff : shareColour(Math.min(1, blueWm2 / 25));
          out.mark(out.space(site.frame), site.offset[0], site.offset[1], site.offset[2], glow, 9, 2, Shape.pin);
        }
        for (const habitat of habitats) {
          const blueWm2 = (habitat.bandIrradianceWm2[1] ?? 0) + (habitat.bandIrradianceWm2[2] ?? 0);
          maxBlueWm2 = Math.max(maxBlueWm2, blueWm2);
          if (habitat.ventActive) activeVents++;
        }
        const first = habitats[0]!;
        lines.push({ text: `Reef glow   blue pump ${maxBlueWm2.toFixed(2)} W/m2   night ${first.isNight ? 'yes' : 'no'}`, colour: 0xffffc060 });
        lines.push({ text: `Hydrothermal vents ${activeVents}/${habitats.length}   vent warmth ${Math.round(first.ventFluidWarmthK)} K   light share ${(first.lightShare * 100).toFixed(1)}%` });
      }
      flatPanel(out, width, height, lines);
    },
    get late() { return [...opening, ...readings.late]; },
    get faults() {
      const list = [...new Set([...faults, ...readings.faults.map(([address, fault]) => `${bodyKeyOf(address.split('#')[0]!) ?? address} reef ${sayFault(fault)}`)])];
      return missingSpot ? [...list, missingSpot] : list;
    },
  };
}
