import { atPlace } from '../../../engine/run/fields/addressed';
import { succeeded } from '../../../core/result';
import type { Field } from '../../../search/field';

const townReadings = [
  { key: 'thermalHeatFluxWm2', id: 'townHeat', name: 'Planet mean town waste heat', unit: 'W/m²' },
  { key: 'smokeFluxKgS', id: 'townSmoke', name: 'Town smoke emissions', unit: 'kg/s' },
] as const;

export const impactFields: readonly Field[] = townReadings.map(({ key, id, name, unit }): Field => ({
  id: 'planet.' + id, name, unit, scale: 'planet', family: 'physics', science: 'climate', range: 'sample',
  shape: 'body', state: 'used', colour: 'linear', finest: 'world total', cost: 'dated infrastructure reading',
  source: 'town-impact', reads: [], faces: ['town-impact'],
  async from(asked, take) {
    const reading = await atPlace(take, 'town-impact', asked);
    if (!reading.ok) return reading;
    return succeeded(() => reading.value[key]);
  },
}));
