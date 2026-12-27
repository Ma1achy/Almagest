import type { FieldChoice } from '../../makers/galaxy/types';
import type { Field, Scale, Science, Shape } from '../field';
import { fields } from '../fields';

export { sciences } from '../field';
export interface ListedField {
  id: string; name: string; unit: string; scale: Scale; science: Science; shape: Shape;
  state: Field['state']; /** Of one not in yet: what is missing. */ why?: string;
  legend?: readonly string[];
}

const under = (scale: string, keys: string) => keys.split(' ').map(key => scale + '.' + key);
const named: Partial<Record<Science, ReadonlySet<string>>> = {
  geology: new Set([
    ...under('planet', 'volcanoes basins formed height range high inland plates age stress tides bodyRegime smallSort blocks'),
    ...under('ground', 'height broken exposure craters fresh held grain0 grain1 grain2 grain3 loose slope bank soil minerals halite albite augite forsterite magnetite quartz nutrients magnesium stress pressure rock oreKind oreGrade iceKind iceShare density strength christiansen radarPermittivity reach pullTilt pullSlope'),
    ...under('things', 'stone0 stone1 stone2 stone3 stone4 stone5'),
  ]),
  climate: new Set([
    ...under('planet', 'wind windDensity windField windPressure warmth rain moist decks heaps haze column currents iceSheet turbulence east north rivers lakes flows weatherPressure weatherPressureAnomaly weatherTemperature weatherWindSpeed weatherWindEast weatherWindNorth weatherWindUp weatherMoisture weatherCloudCover weatherCloudLow weatherCloudMid weatherCloudHigh weatherCloudKind weatherRain weatherRainKind weatherLightning weatherDust weatherFront weatherStorm weatherVisibility'),
    ...under('ground', 'level water warmth swing soaked wet snow rain'),
  ]),
  life: new Set([...under('planet', 'plants chl'), ...under('ground', 'whole')]),
};
function scienceOf(field: Field): Science {
  if (field.science) return field.science;
  for (const [science, ids] of Object.entries(named)) if (ids.has(field.id)) return science as Science;
  return field.scale === 'things' ? 'life' : field.family;
}

/** The register as one table, by scale and then by science: the page, the console and the command line all read it. */
export const fieldList: readonly ListedField[] = fields.map(f => ({
  id: f.id, name: f.name, unit: f.unit, scale: f.scale, science: scienceOf(f), shape: f.shape, state: f.state,
  ...f.state === 'not in yet' && { why: f.source },
  ...f.legend && { legend: f.legend },
}));

/** Every word has to stand in the name, the address, the scale or the science. */
export function findFields(query: string): ListedField[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return fieldList.filter(f => {
    const text = [f.id, f.name, f.scale, f.science].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  });
}

export const MOST_FIELDS = 6;
/** `<id>[,<id>…] [side|height]`, or `off`. */
export function chooseFields(text: string): FieldChoice | undefined {
  const words = text.split(/[\s,]+/).filter(Boolean);
  if (words.length === 1 && words[0] === 'off') return;
  const last = words.at(-1), layout = last === 'height' || last === 'side' ? (words.pop(), last) : 'side';
  if (!words.length || words.length > MOST_FIELDS) throw Error(`Name 1 to ${MOST_FIELDS} fields`);
  const list = words.map(word => {
    const found = fieldList.find(f => f.id.toLowerCase() === word.toLowerCase());
    if (!found) throw Error('No field ' + word + '. Try /view fields ' + word.split('.').at(-1));
    const { id, name, unit, shape, why } = found;
    return { id, name, unit, shape, ...why && { why } };
  });
  return { layout, list };
}
