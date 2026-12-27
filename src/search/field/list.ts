import { failed, succeeded, type Result } from '../../core/result';
import type { FieldChoice } from '../../makers/galaxy/types';
import type { Field, Scale, Science, Shape } from '../field';
import { fields } from '../fields';

export { sciences } from '../field';
export interface ListedField {
  id: string; name: string; unit: string; scale: Scale; science: Science; shape: Shape;
  state: Field['state'];   why?: string;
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

export const fieldList: readonly ListedField[] = fields.map(f => ({
  id: f.id, name: f.name, unit: f.unit, scale: f.scale, science: scienceOf(f), shape: f.shape, state: f.state,
  ...f.state === 'not in yet' && { why: f.source },
  ...f.legend && { legend: f.legend },
}));

export function findFields(query: string): ListedField[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return fieldList.filter(f => {
    const text = [f.id, f.name, f.scale, f.science].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  });
}

export const MOST_FIELDS = 6;
type ChoiceFault = { kind: 'count'; count: number; message: string } | { kind: 'field'; word: string; message: string };
export function chooseFields(text: string): Result<FieldChoice | undefined, ChoiceFault> {
  const words = text.split(/[\s,]+/).filter(Boolean);
  if (words.length === 1 && words[0] === 'off') return succeeded(undefined);
  const last = words.at(-1), layout = last === 'height' || last === 'side' ? (words.pop(), last) : 'side';
  if (!words.length || words.length > MOST_FIELDS) return failed({ kind: 'count', count: words.length, message: `Name 1 to ${MOST_FIELDS} fields` });
  const list = [];
  for (const word of words) {
    const found = fieldList.find(f => f.id.toLowerCase() === word.toLowerCase());
    if (!found) return failed({ kind: 'field', word, message: 'No field ' + word + '. Try /view fields ' + word.split('.').at(-1) });
    const { id, name, unit, shape, why } = found;
    list.push({ id, name, unit, shape, ...why && { why } });
  }
  return succeeded({ layout, list });
}
