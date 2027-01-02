import { waterOn } from '../../../../core/physics/matter/weather/wet';
import type { WaterReading } from '../../../../makers/land/waters/face';
import { direction } from '../../../../core/math/geometry/cube';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Answer, AnswerFault, Face, PlaceAsked, Spot, Take, UniverseAsked } from '../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../universe/address/place-key';
import type { Inward, InwardStepReading, InwardSubject } from '../gives';
import { seedForInward, splitInwardAddress } from './address';
import {
  buildInwardProfile,
  defaultStuffIdForSubject,
  microbesPerMlFromYield,
  resolveStuff,
  subjectForStuff,
  subjectFromThingId,
  type InwardProfile,
  type InwardStuff,
} from './chemistry';
import { childrenOf, explainInwardStep, resolveInwardAddress, stepAt, walkLadder } from './ladder';

// source: standard laboratory/Earth-like room warmth when a world has no measured surface air temperature yet
const FALLBACK_WARMTH_K = 288;

function spotFromGround(ground: { readonly face: number; readonly level: number; readonly i: number; readonly j: number }): Spot {
  const side = 1 << ground.level;
  const u = (2 * (ground.i + 0.5)) / side - 1;
  const v = (2 * (ground.j + 0.5)) / side - 1;
  const dir = direction(ground.face, u, v);
  const cellM = Math.max(1e-3, 1e6 / side);
  return { direction: [dir[0], dir[1], dir[2]], cellM };
}

function stuffIdFromMineralKey(id: string): string {
  if (id === 'halite') return 'salt';
  if (id === 'waterIce') return 'clear ice';
  if (id === 'co2Ice') return 'dry ice';
  return id.replace(/[A-Z]/g, letter => ' ' + letter.toLowerCase());
}

export function openInward(take: Take, universe: UniverseAsked): Face<Inward> {
  return {
    async of(asked: PlaceAsked): Promise<Result<Inward, AnswerFault>> {
      const split = splitInwardAddress(asked.address);
      if (!split.ok) {
        return failed({ kind: 'nothing-there', address: asked.address, what: 'an address to inspect inward' });
      }
      const { place, segments } = split.value;
      const parts = placeParts(place);
      if (!parts.ok || !parts.value.star || !parts.value.body) {
        return failed({ kind: 'nothing-there', address: asked.address, what: 'a world, ground tile or thing to inspect inward' });
      }
      const { galaxy, star, body, ground, thing } = parts.value;
      const bodyAddress = placeKey({ galaxy, star, body });
      const bodyAsked: PlaceAsked = { address: bodyAddress, moment: asked.moment };

      const substancesFace = await take('substances');
      if (!substancesFace.ok) return substancesFace;
      const substances = await substancesFace.value.of(bodyAsked);
      if (!substances.ok) return substances;

      const mineralsFace = await take('minerals');
      const minerals = mineralsFace.ok ? await mineralsFace.value.of(bodyAsked) : undefined;
      if (minerals && !minerals.ok && minerals.error.kind !== 'nothing-there' && minerals.error.kind !== 'part-not-in-yet') {
        return minerals;
      }

      const lifeFace = await take('life');
      const life = lifeFace.ok ? await lifeFace.value.of(bodyAsked) : undefined;
      if (life && !life.ok && life.error.kind !== 'nothing-there' && life.error.kind !== 'part-not-in-yet') {
        return life;
      }

      const watersFace = await take('waters');
      const waters = watersFace.ok ? await watersFace.value.of(bodyAsked) : watersFace;
      if (!waters.ok && !['nothing-there', 'part-not-in-yet', 'not-in-yet'].includes(waters.error.kind)) return waters;
      const waterAt = (spot: Spot): Answer<WaterReading | 'dry' | 'untold'> => {
        const here = waters.ok ? waterOn(waters.value, spot) : waters;
        if (here.ok) return succeeded(here.value ?? 'dry');
        return here.error.kind === 'nothing-there' || here.error.kind === 'part-not-in-yet' || here.error.kind === 'not-in-yet' ? succeeded('untold') : here;
      };
      const isWet = (water: WaterReading | 'dry' | 'untold', soaked: boolean) => water === 'untold' ? soaked : water !== 'dry';
      const liquidOf = (water: WaterReading | 'dry' | 'untold'): string => 'liquid ' + (typeof water === 'object' && water.liquid ? water.liquid : 'water');
      const stuffOf = (id: string): Answer<InwardStuff> => id.startsWith('liquid ') ? resolveStuff(id, asked.address) : substances.value.stuff({ id });

      const thingSubject = thing ? subjectFromThingId(thing) : undefined;
      if (thingSubject === 'alien' && !(universe.how.imagined > 0)) {
        return failed({ kind: 'off', face: 'inward', giver: 'imagined' });
      }

      const baseSpot: Spot = ground ? spotFromGround(ground) : { direction: [1, 0, 0], cellM: 1 };

      const profileAtSpot = async (spot: Spot, overrideSubject?: InwardSubject): Promise<Result<InwardProfile, AnswerFault>> => {
        const seed = seedForInward(universe.seed, place);
        let temperatureK = FALLBACK_WARMTH_K;
        let mineralShares: Readonly<Record<string, number>> | undefined;
        let groundStuffId: string | undefined;
        let groundSubject: InwardSubject = overrideSubject ?? 'rock';
        let microbesPerMl = 0;
        const causes: string[] = [], water = waterAt(spot);
        if (!water.ok) return water;

        if (minerals?.ok) {
          const rock = minerals.value.at(spot);
          if (rock.ok) {
            mineralShares = rock.value.minerals;
            const topMineral = Object.entries(rock.value.minerals)
              .filter(([, share]) => share > 0)
              .sort((a, b) => b[1] - a[1])[0]?.[0];
            groundStuffId = topMineral ? stuffIdFromMineralKey(topMineral) : rock.value.matter.base;
            if (!overrideSubject) {
              if (rock.value.ices.totalShare > 0.5) groundSubject = 'ice';
              else if (rock.value.formation.weathering > 0.25 && rock.value.soil.organicShare > 0.005) groundSubject = 'soil';
              else groundSubject = 'rock';
            }
            temperatureK = minerals.value.profile.warmthK;
            causes.push(`minerals: ${rock.value.rock} (${rock.value.why})`);
          }
        }

        const sampledGround = substances.value.at(spot);
        if (sampledGround.ok) {
          temperatureK = sampledGround.value.kelvin;
          if (!mineralShares || !Object.keys(mineralShares).length) {
            mineralShares = sampledGround.value.minerals;
          }
          if (!overrideSubject && isWet(water.value, sampledGround.value.wet >= 0.98)) {
            groundSubject = 'water';
          }
          causes.push(`ground warmth ${temperatureK.toFixed(1)} K`);
        }

        if (life?.ok) {
          const web = life.value.web(spot);
          if (web.ok) {
            const productionGM2Yr = web.value.species
              .filter(s => s.record.role === 'producer')
              .reduce((sum, s) => sum + s.growsGM2Yr, 0);
            microbesPerMl = microbesPerMlFromYield(productionGM2Yr, temperatureK);
            if (microbesPerMl > 0) {
              causes.push(`biosphere yield ${productionGM2Yr.toFixed(1)} g C/m2/yr (~${Math.round(microbesPerMl)} cells/mL)`);
            }
          }
        }

        let stuffId = (overrideSubject ?? groundSubject) === 'water' ? liquidOf(water.value) : overrideSubject ? defaultStuffIdForSubject(overrideSubject) : groundSubject === 'ice' ? defaultStuffIdForSubject(groundSubject) : (groundStuffId ?? defaultStuffIdForSubject(groundSubject));
        if (overrideSubject === 'skin' && thing) {
          const bodiesFace = await take('bodies');
          if (bodiesFace.ok) {
            const bodies = await bodiesFace.value.of(bodyAsked);
            if (bodies.ok) {
              const grown = bodies.value.grown({ species: thing, individual: seed & 0xffff, ageShare: 0.5, spot });
              if (grown.ok) {
                const coatWord = grown.value.coat.word;
                if (coatWord === 'shell' || coatWord === 'chitin') {
                  groundSubject = 'shell';
                  stuffId = coatWord === 'chitin' ? 'chitin' : 'calcite';
                } else if (coatWord === 'leaf') {
                  groundSubject = 'leaf';
                  stuffId = 'oak leaf';
                } else if (coatWord === 'bark') {
                  groundSubject = 'wood';
                  stuffId = 'oak bark';
                } else {
                  stuffId = 'animal tissue';
                }
                causes.push(`grown body ${grown.value.speciesId} (${coatWord})`);
              }
            }
          } else {
            causes.push('bodies face not in yet; using animal tissue from substances');
          }
        }

        let stuffRes = stuffOf(stuffId);
        if (!stuffRes.ok && stuffId.startsWith('liquid ')) return stuffRes;
        if (!stuffRes.ok) {
          const fallbackId = defaultStuffIdForSubject(groundSubject);
          stuffRes = stuffOf(fallbackId);
          if (!stuffRes.ok) return stuffRes;
          stuffId = fallbackId;
        }
        const resolvedSubject = overrideSubject ?? (thingSubject ?? (groundSubject === 'water' || groundSubject === 'soil' ? groundSubject : subjectForStuff(stuffRes.value)));
        if (resolvedSubject === 'alien' && !(universe.how.imagined > 0)) {
          return failed({ kind: 'off', face: 'inward', giver: 'imagined' });
        }

        return succeeded(buildInwardProfile({
          address: place,
          seed,
          subject: resolvedSubject,
          stuffId,
          stuff: stuffRes.value,
          temperatureK,
          mineralShares: resolvedSubject === 'rock' || resolvedSubject === 'soil' ? mineralShares : undefined,
          microbesPerMl,
          cause: causes.length > 0 ? causes.join('; ') : `substance ${stuffId} at ${place}`,
        }));
      };

      const defaultProfile = await profileAtSpot(baseSpot, thingSubject);
      if (!defaultProfile.ok) return defaultProfile;
      const profile = defaultProfile.value;

      const inward: Inward = {
        step: sizeM => stepAt(profile, sizeM, asked.moment, segments),
        at: (spot): Answer<InwardStepReading> => {
          const dirLen = Math.hypot(spot.direction[0], spot.direction[1], spot.direction[2]);
          if (!(Number.isFinite(dirLen) && dirLen > 0 && Number.isFinite(spot.cellM) && spot.cellM > 0)) {
            return failed({ kind: 'outside-law', law: 'inward', says: 'Give a finite direction and positive cell size in metres' });
          }
          const unitDir: [number, number, number] = [spot.direction[0] / dirLen, spot.direction[1] / dirLen, spot.direction[2] / dirLen];
          const cleanSpot: Spot = { ...spot, direction: unitDir };
          const water = waterAt(cleanSpot);
          if (!water.ok) return water;
          const mineralAt = minerals?.ok ? minerals.value.at(cleanSpot) : undefined;
          const groundAt = substances.value.at(cleanSpot);
          const webAt = life?.ok ? life.value.web(cleanSpot) : undefined;

          const temperatureK = groundAt.ok
            ? groundAt.value.kelvin
            : minerals?.ok
              ? minerals.value.profile.warmthK
              : profile.temperatureK;
          const mineralShares = mineralAt?.ok
            ? mineralAt.value.minerals
            : groundAt.ok
              ? groundAt.value.minerals
              : undefined;
          const productionGM2Yr = webAt?.ok
            ? webAt.value.species.filter(s => s.record.role === 'producer').reduce((sum, s) => sum + s.growsGM2Yr, 0)
            : 0;
          const microbesPerMl = microbesPerMlFromYield(productionGM2Yr, temperatureK);

          let subject: InwardSubject = thingSubject ?? 'rock';
          if (!thingSubject) {
            if (isWet(water.value, groundAt.ok && groundAt.value.wet >= 0.98)) subject = 'water';
            else if (mineralAt?.ok && mineralAt.value.ices.totalShare > 0.5) subject = 'ice';
            else if (mineralAt?.ok && mineralAt.value.formation.weathering > 0.25 && mineralAt.value.soil.organicShare > 0.005) subject = 'soil';
            else subject = 'rock';
          }
          const topMineral = mineralShares
            ? Object.entries(mineralShares).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1])[0]?.[0]
            : undefined;
          const wantedStuff = thingSubject && thingSubject !== 'water'
            ? defaultStuffIdForSubject(thingSubject)
            : subject === 'water' ? liquidOf(water.value) : topMineral && subject !== 'ice'
              ? stuffIdFromMineralKey(topMineral)
              : defaultStuffIdForSubject(subject);
          let stuffRes = stuffOf(wantedStuff);
          let stuffId = wantedStuff;
          if (!stuffRes.ok && subject === 'water') return stuffRes;
          if (!stuffRes.ok) {
            stuffId = defaultStuffIdForSubject(subject);
            stuffRes = stuffOf(stuffId);
            if (!stuffRes.ok) return stuffRes;
          }
          const spotProfile = buildInwardProfile({
            address: place,
            seed: seedForInward(universe.seed, `${place}@${unitDir[0].toFixed(4)},${unitDir[1].toFixed(4)},${unitDir[2].toFixed(4)}`),
            subject,
            stuffId,
            stuff: stuffRes.value,
            temperatureK,
            mineralShares: subject === 'rock' || subject === 'soil' ? mineralShares : undefined,
            microbesPerMl,
            cause: mineralAt?.ok
              ? `${mineralAt.value.rock} (${mineralAt.value.why})`
              : groundAt.ok
                ? groundAt.value.why
                : profile.cause,
          });
          return stepAt(spotProfile, spot.cellM, asked.moment);
        },
        ofAddress: inwardAddress => resolveInwardAddress(profile, inwardAddress, asked.moment),
        children: inwardAddress => childrenOf(profile, inwardAddress, asked.moment),
        walk: (fromSizeM, toSizeM, count) => walkLadder(profile, fromSizeM, toSizeM, asked.moment, count),
        why: sizeM => {
          const reading = stepAt(profile, sizeM, asked.moment, segments);
          return reading.ok ? succeeded(explainInwardStep(reading.value)) : reading;
        },
      };

      return succeeded(inward);
    },
  };
}
