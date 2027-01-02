import { arrangements, choices, isDesign, layers, type Layer, type Repetition, type Patterned, type SurfaceRecipe } from '../../engine/simulate/matter/patterns';
import { failed, succeeded } from '../../core/result';
import type { Change } from '../plug/contract';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { read } from '../../universe/time/clock';

const fraction = { unit: 'fraction', range: [0, 1] } as const;
// source: smallest normal and largest finite binary16 length in the material table
const metres = { unit: 'm', range: [2 ** -14, 65504] } as const;
const fields: Record<keyof Repetition, Pick<Change, 'range' | 'unit'>> = {
  pattern: { unit: arrangements.join(' or ') }, spacingM: metres, regularity: fraction,
  sizeSpread: fraction, shapeSpread: fraction, angleSpreadRad: { unit: 'rad', range: [0, Math.PI] },
  colourSpread: fraction, changeM: metres,
};

export const patternKey = (design: string, layer: string, field: string) => design.replaceAll(' ', '-') + '.' + layer + '.' + field;
export const patternChanges: Record<string, Change> = {};
for (const design of Object.keys(choices)) for (const layer of layers) for (const [field, unit] of Object.entries(fields)) {
  patternChanges[patternKey(design, layer, field)] = { of: 'body', name: [design, layer, field].join(' '), ...unit };
}

export function patternBody(address: string) {
  const parts = placeParts(address);
  return parts.ok && parts.value.body ? placeKey({ ...parts.value, ground: undefined, thing: undefined }) : undefined;
}

export function patternValue(key: string, value: unknown): Answer<number | Repetition['pattern']> {
  const field = patternChanges[key];
  const law = '@stuffs.' + key;
  if (!field || !Object.hasOwn(patternChanges, key)) return failed({ kind: 'outside-law', law, says: 'Choose a material layer and a field from stuff recipe' });
  if (!field.range) {
    for (const pattern of arrangements) if (pattern === value) return succeeded(pattern);
    return failed({ kind: 'outside-law', law, says: 'Use ' + field.unit });
  }
  const [lo, hi] = field.range;
  return typeof value === 'number' && value >= lo && value <= hi ? succeeded(value)
    : failed({ kind: 'outside-law', law, says: 'Use ' + lo + ' to ' + hi + ' ' + field.unit });
}

type Edits = Map<string, Partial<Record<Layer, Partial<Repetition>>>>;
export async function patternEdits(take: Take, asked: PlaceAsked): Promise<Answer<{ edits: Edits; missing?: string }>> {
  const address = patternBody(asked.address);
  const edits: Edits = new Map();
  if (!address) return succeeded({ edits });
  const changes = await take('changes');
  if (!changes.ok) return changes.error.kind === 'not-in-yet' ? succeeded({ edits, missing: 'Saved material edits not in yet' }) : changes;
  const dated = await changes.value.of({ ...asked, address });
  if (!dated.ok) return dated;
  for (const record of dated.value.records) {
    if (!record.field.startsWith('@stuffs.')) continue;
    const since = read(record.since);
    if (!since.ok) return failed({ kind: 'outside-law', law: record.field, says: since.error.message });
    if (since.value > asked.moment) continue;
    const key = record.field.slice('@stuffs.'.length);
    const parsed = patternValue(key, record.value);
    if (!parsed.ok) return parsed;
    const [id, name, field] = key.split('.');
    const design = id!.replaceAll('-', ' ');
    const layer = name as Layer;
    const byLayer = edits.get(design) ?? {};
    byLayer[layer] = { ...byLayer[layer], [field!]: parsed.value };
    edits.set(design, byLayer);
  }
  return succeeded({ edits });
}

export function edited(recipe: SurfaceRecipe, edits: Edits): SurfaceRecipe {
  const row = editLayers(recipe, edits);
  return row.parent ? { ...row, parent: editLayers(row.parent, edits) } : row;
}

function editLayers(recipe: Patterned, edits: Edits): Patterned;
function editLayers(recipe: SurfaceRecipe, edits: Edits): SurfaceRecipe;
function editLayers(recipe: SurfaceRecipe, edits: Edits): SurfaceRecipe {
  if (!recipe.design || !recipe.layers || !isDesign(recipe.design)) return recipe;
  const changes = edits.get(recipe.design);
  if (!changes) return recipe;
  const result = { ...recipe.layers };
  for (const layer of layers) if (changes[layer]) result[layer] = { ...result[layer], ...changes[layer] };
  const { length, height } = recipe.piece;
  const spacingM = changes.pieces?.spacingM;
  const piece = spacingM && (length || height) ? { ...recipe.piece, [length ? 'length' : 'height']: spacingM } : recipe.piece;
  return { ...recipe, piece, layers: result };
}
