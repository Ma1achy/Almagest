import { clamp, dot, len, scale, sub, unit } from '../../core/math/vec';
import { failed, succeeded } from '../../core/result';
import { bandsOf, BAND_HZ } from '../../makers/shared/sound/wave/bands';
import { groundPart, placeKey, placeParts, thingPart, WHOLE_UNIVERSE, WITHIN, type TileAt } from '../../universe/address/place-key';
import type { Answer, Face, Spot, Take, UniverseAsked } from '../../universe/address/faces';
import type { Moment } from '../../universe/time/clock';
import { atPlace } from '../run/fields/addressed';
import { solidOf } from '../simulate/matter/surface/solid';
import type { Contact } from '../simulate/solid/gives';
import type { Echo, Sound, SoundHit, SoundRay } from './gives';
import { localMedium } from './local-medium';
import { keeps } from './medium';
import { waterSources } from './water-sources';
import { surfaceOf, thrownBack } from './room/surface';
import { matterAt } from './around/contact-world';
import { openAround } from './around/open';

function rayFrom(contact: Answer<Contact>, asked: SoundRay): Answer<SoundHit | null> {
  const { fromM, direction, reachM, cellM } = asked;
  if (!fromM.every(Number.isFinite) || !direction.every(Number.isFinite) || !(len(direction) > 0) ||
      !Number.isFinite(reachM) || !(reachM > 0) || !Number.isFinite(cellM) || !(cellM > 0)) {
    return failed({ kind: 'outside-law', law: 'sound ray', says: 'Give a finite origin, a nonzero direction, a positive reach and a positive cell size.' });
  }
  if (!contact.ok) return contact;
  const hit = contact.value.sweep(fromM, scale(unit(direction), reachM), 0);
  if (!hit.ok) return hit;
  if (!hit.value) return succeeded(null);
  return succeeded({ ...hit.value, distanceM: len(sub(hit.value.atM, fromM)) });
}

interface SoundChangeRecord {
  readonly op: string;
  readonly field: string;
  readonly since: string;
  readonly address?: { readonly ground?: TileAt; readonly thing?: string };
}

interface SoundChanges {
  readonly records: readonly SoundChangeRecord[];
  readonly placements?: readonly SoundChangeRecord[];
  readonly tileDates?: readonly (Moment | undefined)[];
}

const isNonAcousticField = (field: string) => field === 'name' || field.startsWith('@saving.');

function changeTargetText(address: string, record: SoundChangeRecord): string {
  const ground = record.address?.ground, thing = record.address?.thing;
  const parsed = placeParts(address);
  if (parsed.ok) {
    const targetGround = ground ?? parsed.value.ground;
    const targetThing = thing ?? parsed.value.thing;
    return placeKey({
      galaxy: parsed.value.galaxy,
      ...(parsed.value.star ? { star: parsed.value.star } : {}),
      ...(parsed.value.body !== undefined ? { body: parsed.value.body } : {}),
      ...(targetGround ? { ground: targetGround } : {}),
      ...(targetThing !== undefined ? { thing: targetThing } : {}),
    });
  }
  const base = ground ? `${address}${WITHIN}${groundPart(ground)}` : address;
  return thing ? `${base}${WITHIN}${thingPart(thing)}` : base;
}

function workerMissingChanges(address: string, changes: SoundChanges, moment: Moment): string[] {
  const missing: string[] = [];
  const seen = new Set<string>();
  const note = (label: string) => {
    if (!seen.has(label)) {
      seen.add(label);
      missing.push(label);
    }
  };
  for (const list of [changes.records, changes.placements ?? []]) {
    for (const record of list) {
      if (BigInt(record.since) > moment) continue;
      if (record.op === 'set' && isNonAcousticField(record.field)) continue;
      const what = record.op === 'set' ? record.field : record.op;
      note(`${what} at ${changeTargetText(address, record)}`);
    }
  }
  if (changes.tileDates?.some(since => since === undefined || since <= moment)) {
    note(`ground tile edits at ${address}`);
  }
  return missing;
}

export function openSound(take: Take, universe: UniverseAsked): Face<Sound> {
  const { seed } = universe;
  return {
    async of(asked) {
      if (asked.address === WHOLE_UNIVERSE) {
        const needPlace = (): Answer<never> => failed({ kind: 'nothing-there', address: asked.address, what: 'a world to hear' });
        return succeeded({
          async universe(address: string): Promise<Answer<UniverseAsked>> {
            const changes = await atPlace(take, 'changes', { address, moment: asked.moment });
            if (!changes.ok) return changes;
            const missing = workerMissingChanges(address, changes.value, asked.moment);
            if (missing.length) return failed({ kind: 'part-not-in-yet', what: `${missing.join(', ')} on sound workers` });
            return succeeded(universe);
          },
          world: needPlace(), around: async () => needPlace(), sources: needPlace, ray: needPlace, medium: needPlace,
          echo: needPlace, echoOf: needPlace, matterOf: needPlace, watersAt: needPlace, happenings: needPlace,
        });
      }
      const [contact, weather, waters, happenings, materials, planet] = await Promise.all([
        atPlace(take, 'contact', asked), atPlace(take, 'weather', asked), atPlace(take, 'waters', asked),
        atPlace(take, 'happenings', asked), atPlace(take, 'substances', asked), atPlace(take, 'planet', asked),
      ]);
      const ray = (query: SoundRay) => rayFrom(contact, query);
      const medium = (spot: Spot) => localMedium(waters, weather, spot, planet.ok ? succeeded(planet.value.airShares) : planet);
      const matterOf = (hit: SoundHit, heightM: number) => {
        const found = matterAt(materials, heightM, hit.atM, hit.stuffId, hit.stuff);
        return found.ok ? succeeded(found.value.row) : found;
      };
      const echoOf = (hit: SoundHit, query: SoundRay, heightM: number): Answer<Echo | null> => {
        const air = medium({ direction: unit(query.fromM), heightM, cellM: query.cellM });
        if (!air.ok) return air;
        if (!air.value) return succeeded(null);
        const row = matterOf(hit, heightM + len(hit.atM) - len(query.fromM));
        if (!row.ok) return row;
        const material = surfaceOf(solidOf(row.value));
        const { value: wave } = air, distanceM = hit.distanceM;
        const cosine = clamp(-dot(unit(query.direction), hit.normal), 0, 1);
        const roundTripM = 2 * distanceM;
        return succeeded({ hit, delayS: roundTripM / wave.soundMps,
          returnedByBand: bandsOf(band => thrownBack(wave, material, BAND_HZ[band]!, cosine) * keeps(wave, band, roundTripM)) });
      };
      const echo = (query: SoundRay, heightM: number): Answer<Echo | null> => {
        const hit = ray(query);
        if (!hit.ok) return hit;
        return hit.value ? echoOf(hit.value, query, heightM) : succeeded(null);
      };
      return succeeded({
        ...(contact.ok && contact.value.missing?.length ? { missing: contact.value.missing } : {}),
        world: failed({ kind: 'part-not-in-yet', what: 'contact rays and media for the acoustics solver' }),
        ray, echo, echoOf, matterOf, medium,
        watersAt: spot => {
          if (!waters.ok) return waters;
          const water = waters.value.at(spot);
          return water.ok ? succeeded(water.value.sound) : water;
        },
        happenings: (span, kind) => happenings.ok ? happenings.value.between(span, kind) : happenings,
        sources: (spot, reachM, most) => waterSources(waters, ray, asked, seed, spot, reachM, most),
        around: walker => openAround(take, seed, asked, walker),
      });
    },
  };
}
