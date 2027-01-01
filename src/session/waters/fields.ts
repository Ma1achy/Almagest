import { texelM } from '../../core/math/geometry/cube';
import { failed, succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import type { WaterReading } from '../../makers/land/waters/face';
import { RESOURCE_SURVEY_LEVEL, surfaceCellIndex } from '../../makers/life/biospheres/fields';
import { entries, log, type Field, type FieldValue, type Sample } from '../../search/field';
import { waterFields } from '../../search/field/world/waters';
import type { Answer } from '../../universe/address/faces';
import { sayFault } from '../plug/register';

export const runoffSupplyField: Field = {
  id: 'planet.runoffSupply', name: 'Runoff supply', unit: 'm³/year', scale: 'planet', shape: 'globe',
  family: 'physics', science: 'climate', range: 'sample', colour: 'powers of ten', state: 'used',
  finest: 'Runoff source region', cost: 'One drainage survey per world and date',
  source: 'Runoff before downstream losses', reads: ['planet.height'], faces: ['waters'],
  async from(asked, take): Promise<Answer<Sample>> {
    const waters = await atPlace(take, 'waters', asked);
    if (!waters.ok) return waters;
    const supply = await waters.value.supply?.();
    if (!supply) return failed({ kind: 'part-not-in-yet', what: 'the regional runoff supply' });
    if (!supply.ok) return supply;
    return succeeded(({ point }) => point.dir ? supply.value.regions[surfaceCellIndex(point.dir, RESOURCE_SURVEY_LEVEL)]?.runoffM3Yr : undefined);
  },
};

const wet = (water: WaterReading, value: number): number | null => water.surfacePresent ? value : null;

const readings: Readonly<Record<string, (water: WaterReading) => FieldValue | null>> = {
  'planet.currents': water => wet(water, water.flowSpeedMS),
  'planet.tides': water => wet(water, water.level.tide.heightM),
  'planet.iceSheet': water => wet(water, water.iceThicknessM),
  'planet.seaLevel': water => wet(water, water.surfaceLevelM - (water.figureRiseM ?? 0)),
  'planet.waveHeight': water => wet(water, water.wave.significantHeightM),
  'planet.foamShare': water => wet(water, water.wave.foamShare),
  'planet.clearness': water => wet(water, water.clearnessM),
  'planet.waterTable': water => water.bodyKind === 'ground-water' ? water.waterTableM - (water.figureRiseM ?? 0) : null,
  'planet.seaZone': water => water.column.zone,
  'planet.waterDepth': water => wet(water, water.depthM),
  'planet.waveDisplacement': water => wet(water, water.wave.heightM),
};

const globe = entries('planet', 'globe', 'ground cell', 'one water reading', 'Dated waters face');
const addressed = [
  ...waterFields,
  globe('physics', 'waterDepth', 'Water depth', 'm', () => null, ['planet.seaLevel'], log),
  globe('physics', 'waveDisplacement', 'Wave displacement', 'm', () => null, ['planet.waveHeight']),
];

export const addressedWaterFields: readonly Field[] = addressed.map(field => ({
  ...field,
  faces: ['waters'],
  source: 'Dated waters face',
  async from(asked, take): Promise<Answer<Sample>> {
    const opened = await atPlace(take, 'waters', asked);
    if (!opened.ok) return opened;
    const measure = readings[field.id]!;
    return succeeded(({ body, point }) => {
      const world = body();
      if (!point.dir || !world) return null;
      const sampled = opened.value.at({
        direction: point.dir,
        cellM: texelM(world.radius, point.groundLevel ?? 0),
        heightM: -(point.depthM ?? 0),
      });
      return sampled.ok ? measure(sampled.value) : sayFault(sampled.error);
    });
  },
}));
