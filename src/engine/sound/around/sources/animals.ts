import { sayFault } from '../../../../universe/address/faces';
import { byName, draw, inCell } from '../../../../core/random/chain';
import { cross, len, unit, type Vector3 } from '../../../../core/math/vec';
import { SOUND_RECORDS } from '../../../../makers/shared/sound/records/catalogue';
import type { SoundRecord } from '../../../../makers/shared/sound/records/form';
import type { PlaceSpecies } from '../../../../makers/life/biospheres/web';
import { faceOf, onFace } from '../../../../core/math/geometry/cube';
import { directionAway, farM, heard, placedM, quiet, ringFarM, type Around, type Layer, type Sounding } from '../here';

const NEAR_M = 40, OUT_M = 300, MOST_APART = 6, CELL_M = 16, SPECIES_FAR = 3;
// source: PRIOR: the share of the active animals that call, chirp or buzz within any few seconds.
const CALLING = 0.002;
const SMALL_KG = 0.015;

interface Voice { readonly record: SoundRecord; readonly numbers: Readonly<Record<string, number>>; readonly how: string; readonly many: string }

function voiceOf({ record, variant }: PlaceSpecies): Voice | null {
  const massKg = record.body.massKg.value * variant.massScale, inWater = record.media.feeds.water > 0.5 && record.media.rests.water > 0.5;
  if (inWater) return null;
  const of = (law: string, cause: string, how: string, many: string): Voice => {
    const sound = SOUND_RECORDS.get(law)!, range = sound.causes[cause]!;
    return { record: sound, numbers: { [cause]: Math.min(range.max, Math.max(range.min, Number(massKg.toPrecision(2)))) }, how, many };
  };
  if (massKg >= SMALL_KG) return of('animal-call', 'bodyKg', 'calls', 'calling');
  return record.media.feeds.air > 0.3 ? of('insect-buzz', 'bodyKg', 'buzzes on the wing', 'buzzing') : of('insect-chirp', 'bodyKg', 'chirps', 'chirping');
}

// source: ESTIMATE, pauses of two to eight record periods for individuals, the same mean in the distant population.
const MIN_PAUSE = 2, PAUSE_RANGE = 6;
function beating(voice: Voice, pause: number, phase: number): SoundRecord {
  return { ...voice.record, parts: voice.record.parts.map(part => part.on || part.numbers.periodS ? { ...part, numbers: { ...part.numbers, periodS: Number(((part.numbers.periodS ?? 2) * pause).toFixed(2)), phase: Number(phase.toFixed(2)) } } : part) };
}

interface Caller { readonly species: PlaceSpecies; readonly voice: Voice; readonly atM: Vector3; readonly awayM: number; readonly seed: number }

interface Candidate { species: PlaceSpecies; voice: Voice; direction: Vector3; leastM: number; seed: number }

function nearCallers(here: Around, kinds: readonly { species: PlaceSpecies; voice: Voice }[], level: number, missing: Set<string>): Caller[] {
  const n = 2 ** level, candidates: Candidate[] = [];
  const under = faceOf(unit(here.walker.atM)), across = Math.ceil(NEAR_M / CELL_M) + 1;
  const atI = Math.floor((under.u + 1) / 2 * n), atJ = Math.floor((under.v + 1) / 2 * n), face = under.face;
  for (let i = Math.max(0, atI - across); i <= Math.min(n - 1, atI + across); i++) for (let j = Math.max(0, atJ - across); j <= Math.min(n - 1, atJ + across); j++) {
    for (const { species, voice } of kinds) {
      const name = species.record.id, cell = inCell(byName(here.seed, 'stand', `${here.address} ${name}`), 'stand', face, level, i, j);
      const mean = species.densityPerM2 * species.activity * CALLING * CELL_M ** 2;
      const many = Math.floor(mean) + Number(draw(cell, 'sound.callers') < mean - Math.floor(mean));
      for (let k = 0; k < Math.min(many, 3); k++) {
        const u = draw(cell, 'sound.caller-u', k), v = draw(cell, 'sound.caller-v', k);
        const a = 2 * (i + u) / n - 1, b = 2 * (j + v) / n - 1;
        const direction = unit(onFace(face, a, b));
        // source: distance from the ear to the radial line is |ear x unit direction|, a lower bound for any ground height.
        const leastM = len(cross(here.walker.atM, direction));
        if (leastM <= NEAR_M) candidates.push({ species, voice, direction, leastM, seed: inCell(cell, 'individual', face, level, i, j, k) });
      }
    }
  }
  const nearest: Caller[] = [];
  for (const { species, voice, direction, seed, leastM } of candidates.sort((a, b) => a.leastM - b.leastM || a.seed - b.seed)) {
    if (nearest.length === MOST_APART && leastM > nearest[MOST_APART - 1]!.awayM) break;
    const low = here.groundM(direction);
    if (!low.ok) { missing.add(sayFault(low.error)); continue; }
    const atM = placedM(here, direction, low.value + 0.2), awayM = farM(here, atM);
    if (awayM > NEAR_M) continue;
    nearest.push({ species, voice, atM, awayM, seed });
    nearest.sort((a, b) => a.awayM - b.awayM || a.seed - b.seed);
    if (nearest.length > MOST_APART) nearest.pop();
  }
  return nearest;
}

export function animalLayer(here: Around): Layer {
  const { life } = here, direction = directionAway(here, 0, 0);
  if (!life.ok) return quiet('animals', sayFault(life.error));
  const groundM = here.groundM(direction);
  if (!groundM.ok) return quiet('animals', sayFault(groundM.error));
  const web = here.coverWeb?.(20) ?? life.value.web({ direction, heightM: groundM.value, cellM: 20 });
  if (!web.ok) return quiet('animals', sayFault(web.error));
  const kinds = web.value.species.flatMap(species => {
    if (species.record.role !== 'eater' && species.record.role !== 'hunter') return [];
    const voice = voiceOf(species);
    return voice && species.densityPerM2 * species.activity > 0 ? [{ species, voice }] : [];
  });
  if (!kinds.length) return quiet('animals', 'no animals that live out of the water are awake here');
  const n = Math.max(1, Math.round(Math.log2(Math.PI / 2 * here.radiusM / CELL_M)));
  const missing = new Set<string>(), near = nearCallers(here, kinds, n, missing);
  const sounding: Sounding[] = near.map(caller => {
    const id = `${here.address}/animals/${caller.species.record.id}/${caller.seed}`;
    return {
      address: id, kind: 'animals', foliageM: caller.awayM * web.value.cover.share, atM: caller.atM, reachM: NEAR_M * 4,
      make: { law: caller.voice.record.id, record: beating(caller.voice, MIN_PAUSE + PAUSE_RANGE * draw(caller.seed, 'sound.pause'), draw(caller.seed, 'sound.phase')), seed: caller.seed, numbers: caller.voice.numbers },
      why: `a ${caller.species.record.name} ${caller.voice.how}, ${Math.round(caller.awayM)} m off`,
    };
  });
  const apart = new Set(near.map(c => c.species.record.id));
  const far = [...kinds].sort((a, b) => b.species.densityPerM2 * b.species.activity - a.species.densityPerM2 * a.species.activity || a.species.record.id.localeCompare(b.species.record.id)).slice(0, SPECIES_FAR);
  for (const { species, voice } of far) {
    const ringM = ringFarM(NEAR_M, OUT_M), count = species.densityPerM2 * species.activity * CALLING * Math.PI * (OUT_M ** 2 - NEAR_M ** 2);
    if (count < 1) continue;
    const callerSeed = byName(here.seed, 'species', species.record.id);
    const bearing = 2 * Math.PI * draw(callerSeed, 'sound.bearing');
    const low = here.groundM(directionAway(here, bearing, ringM));
    if (!low.ok) { missing.add(sayFault(low.error)); continue; }
    sounding.push({
      address: `${here.address}/animals/${species.record.id}/far`, kind: 'animals', foliageM: ringM * web.value.cover.share, atM: placedM(here, directionAway(here, bearing, ringM), low.value + 1), reachM: OUT_M * 4,
      make: { law: voice.record.id, record: beating(voice, MIN_PAUSE + PAUSE_RANGE / 2, draw(callerSeed, 'sound.phase')), seed: byName(here.seed, 'species', `${species.record.id} ${here.address}`), numbers: voice.numbers, count: Math.round(count) },
      why: `some ${Math.round(count)}${apart.has(species.record.id) ? ' more' : ''} of the ${species.record.name} kind, ${voice.many} within ${OUT_M} m, as a sum`,
    });
  }
  if (!sounding.length && !missing.size) return quiet('animals', 'none of the animals here is calling now');
  return heard(sounding, [...missing].map(why => ({ layer: 'animals', why })));
}
