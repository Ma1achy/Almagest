import { byName, draw, inCell } from '../../../core/random/chain';
import { unit, type Vector3 } from '../../../core/math/vec';
import { SOUND_RECORDS } from '../../../makers/shared/sound/records/catalogue';
import type { SoundRecord } from '../../../makers/shared/sound/records/form';
import type { PlaceSpecies } from '../../../makers/life/biospheres/web';
import { faceOf } from '../../../core/math/geometry/cube';
import { directionAway, farM, heard, placedM, quiet, ringFarM, saidOf, type Around, type Layer, type Sounding } from './here';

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

function beating(voice: Voice, pause: number, phase: number): SoundRecord {
  return { ...voice.record, parts: voice.record.parts.map(part => part.on || part.numbers.periodS ? { ...part, numbers: { ...part.numbers, periodS: Number(((part.numbers.periodS ?? 2) * pause).toFixed(2)), phase: Number(phase.toFixed(2)) } } : part) };
}

interface Caller { readonly species: PlaceSpecies; readonly voice: Voice; readonly atM: Vector3; readonly awayM: number; readonly seed: number }

function nearCallers(here: Around, kinds: readonly { species: PlaceSpecies; voice: Voice }[], level: number, groundM: (d: Vector3) => number | undefined): Caller[] {
  const n = 2 ** level, out: Caller[] = [];
  const under = faceOf(unit(here.walker.atM)), across = Math.ceil(NEAR_M / CELL_M) + 1;
  const atI = Math.floor((under.u + 1) / 2 * n), atJ = Math.floor((under.v + 1) / 2 * n), face = under.face;
  for (let i = Math.max(0, atI - across); i <= Math.min(n - 1, atI + across); i++) for (let j = Math.max(0, atJ - across); j <= Math.min(n - 1, atJ + across); j++) {
    for (const { species, voice } of kinds) {
      const name = species.record.id, cell = inCell(byName(here.seed, 'stand', `${here.address} ${name}`), 'stand', face, level, i, j);
      const mean = species.densityPerM2 * species.activity * CALLING * CELL_M ** 2;
      const many = Math.floor(mean) + Number(draw(cell, 'sound.callers') < mean - Math.floor(mean));
      for (let k = 0; k < Math.min(many, 3); k++) {
        const u = draw(cell, 'sound.caller-u', k), v = draw(cell, 'sound.caller-v', k);
        const a = 2 * (i + u) / n - 1, b = 2 * (j + v) / n - 1, axis = face >> 1, q: Vector3 = [0, 0, 0];
        q[axis] = face & 1 ? -1 : 1; q[(axis + 1) % 3] = a; q[(axis + 2) % 3] = b;
        const direction = unit(q), low = groundM(direction);
        if (low === undefined) continue;
        const atM = placedM(here, direction, low + 0.2), awayM = farM(here, atM);
        if (awayM <= NEAR_M) out.push({ species, voice, atM, awayM, seed: inCell(cell, 'individual', face, level, i, j, k) });
      }
    }
  }
  return out.sort((a, b) => a.awayM - b.awayM || a.seed - b.seed);
}

export function animalLayer(here: Around): Layer {
  const { life } = here, direction = directionAway(here, 0, 0);
  if (!life.ok) return quiet('animals', saidOf(life.error));
  const groundM = here.groundM(direction);
  if (!groundM.ok) return quiet('animals', saidOf(groundM.error));
  const web = life.value.web({ direction, heightM: groundM.value, cellM: 20 });
  if (!web.ok) return quiet('animals', saidOf(web.error));
  const kinds = web.value.species.flatMap(species => {
    if (species.record.role !== 'eater' && species.record.role !== 'hunter') return [];
    const voice = voiceOf(species);
    return voice && species.densityPerM2 * species.activity > 0 ? [{ species, voice }] : [];
  });
  if (!kinds.length) return quiet('animals', 'no animals that live out of the water are awake here');
  const n = Math.max(1, Math.round(Math.log2(Math.PI / 2 * here.radiusM / CELL_M)));
  const near = nearCallers(here, kinds, n, d => { const low = here.groundM(d); return low.ok ? low.value : undefined; });
  const sounding: Sounding[] = near.slice(0, MOST_APART).map(caller => {
    const id = `${here.address}/animals/${caller.species.record.id}/${caller.seed}`;
    return {
      address: id, kind: 'animals', atM: caller.atM, reachM: NEAR_M * 4,
      make: { law: caller.voice.record.id, record: beating(caller.voice, 2 + 6 * draw(caller.seed, 'sound.pause'), draw(caller.seed, 'sound.phase')), seed: caller.seed, numbers: caller.voice.numbers },
      why: `a ${caller.species.record.name} ${caller.voice.how}, ${Math.round(caller.awayM)} m off`,
    };
  });
  const apart = new Set(near.slice(0, MOST_APART).map(c => c.species.record.id));
  const far = [...kinds].sort((a, b) => b.species.densityPerM2 * b.species.activity - a.species.densityPerM2 * a.species.activity || a.species.record.id.localeCompare(b.species.record.id)).slice(0, SPECIES_FAR);
  for (const { species, voice } of far) {
    const ringM = ringFarM(NEAR_M, OUT_M), count = species.densityPerM2 * species.activity * CALLING * Math.PI * (OUT_M ** 2 - NEAR_M ** 2);
    if (count < 1) continue;
    const bearing = 2 * Math.PI * draw(byName(here.seed, 'species', species.record.id), 'sound.bearing');
    const low = here.groundM(directionAway(here, bearing, ringM));
    if (!low.ok) continue;
    sounding.push({
      address: `${here.address}/animals/${species.record.id}/far`, kind: 'animals', atM: placedM(here, directionAway(here, bearing, ringM), low.value + 1), reachM: OUT_M * 4,
      make: { law: voice.record.id, record: voice.record, seed: byName(here.seed, 'species', `${species.record.id} ${here.address}`), numbers: voice.numbers, count: Math.round(count) },
      why: `some ${Math.round(count)}${apart.has(species.record.id) ? ' more' : ''} of the ${species.record.name} kind, ${voice.many} within ${OUT_M} m, as a sum`,
    });
  }
  if (!sounding.length) return quiet('animals', 'none of the animals here is calling now');
  return heard(sounding);
}
