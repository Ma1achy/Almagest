import { succeeded } from '../../../core/result';
import type { PlaceAsked, Take } from '../../../universe/address/faces';
import type { Enclosure } from './gives';
import { readEnclosure } from './inspect';

function enclosureField(id: string, name: string, unit: string, source: string, measure: (place: Enclosure) => number) {
  return {
    id, name, unit, source,
    scale: 'things', shape: 'body', family: 'generation', science: 'generation',
    range: 'sample', colour: 'linear', state: 'used',
    reads: ['enclosures'], faces: ['enclosures'],
    finest: 'one enclosure', cost: 'one dated work reading',
    async from(asked: PlaceAsked, take: Take) {
      const reading = await readEnclosure(take, asked);
      if (!reading.ok) return reading;
      return succeeded(() => measure(reading.value));
    },
  } as const;
}

export const enclosureFields = [
  enclosureField('things.enclosurePower', 'Enclosure power', 'W', 'Dated work power and saved enclosure power cut', place => place.power.powerW),
  enclosureField('things.enclosurePressure', 'Enclosure pressure', 'Pa', 'Pressure retained by the dated shell', place => place.airPa),
  enclosureField('things.enclosureGravity', 'Deck gravity', 'm/s²', 'Deck bearing and current spin', place => place.gravityMS2),
] as const;
