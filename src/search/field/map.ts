import { failed, succeeded } from '../../core/result';
import { direction, faceOf } from '../../core/math/geometry/cube';
import type { Vector3 } from '../../core/physics/light/sunlight';
import type { WorldMap } from '../../kinds/land/planet/maps/record';
import { placeParts } from '../../universe/address/place-key';
import { catalogueAddress } from '../../universe/catalogue/address';
import type { Answer, PlaceAsked, Take, UniverseAsked } from '../../universe/address/faces';
import type { Field, FieldValue } from '../field';
import { fields, lookupField, readField } from '../fields';
import { FieldSource, fieldSite } from './site';

const ON_BODY: readonly Field['shape'][] = ['body', 'ground', 'globe', 'sun'];
export const bodyFields = (star: boolean) => fields.filter(field => ON_BODY.includes(field.shape) && (field.shape === 'sun') === star);

const GROUPS = { physics: 'Body', geology: 'Ground', climate: 'Climate', life: 'Life', chemistry: 'Ground', generation: 'Body' } as const;
// source: the default globe climate grid has 16 cells per cube face.
const SIDE = 16;

export async function mapOfField(id: string, asked: PlaceAsked, universe: UniverseAsked, take: Take, star: boolean): Promise<Answer<WorldMap>> {
  const found = lookupField(id);
  if (!found.ok) return failed({ kind: 'nothing-there', address: asked.address, what: id + ' in the field catalogue' });
  const field = found.value;
  if (field.state === 'not in yet') return failed({ kind: 'part-not-in-yet', what: field.source });
  if (!bodyFields(star).includes(field)) return failed({ kind: 'nothing-there', address: asked.address, what: field.name + ' on this body' });
  const parts = placeParts(asked.address);
  if (!parts.ok) return failed({ kind: 'nothing-there', address: asked.address, what: 'body address' });
  const { galaxy, star: cell, body, ground } = parts.value;
  const place = catalogueAddress(galaxy);
  if (!place.ok) return failed({ kind: 'nothing-there', address: asked.address, what: 'galaxy in the catalogue' });
  const host = new FieldSource(universe.seed, universe.how).host({ galaxy: place.value, star: cell, ...star ? { sun: body } : { body }, ground, ticks: String(asked.moment) });
  const opened = field.from ? await field.from(asked, take) : succeeded(field.sample);
  if (!opened.ok) return opened;
  const record = field.from ? { ...field, sample: opened.value, here: () => true } : field;
  const at = (dir: Vector3) => readField(record, fieldSite(host, { dir, groundLevel: ground?.level }));
  const map = sampledMap(record, at);
  return map ? succeeded(map) : failed({ kind: 'nothing-there', address: asked.address, what: field.name });
}

export function sampledMap(field: Field, at: (direction: Vector3) => FieldValue | null): WorldMap | undefined {
  const constant = field.shape === 'body';
  const faceArea = SIDE * SIDE;
  const samples = constant ? [at([1, 0, 0])] : Array.from({ length: 6 * faceArea }, (_, index) => {
    const face = Math.floor(index / faceArea);
    const column = index % SIDE, row = Math.floor(index / SIDE) % SIDE;
    return at(direction(face, 2 * (column + 0.5) / SIDE - 1, 2 * (row + 0.5) / SIDE - 1));
  });
  const values = samples.filter(value => value !== null);
  if (!values.length) return undefined;
  const cell = (axis: number) => Math.min(SIDE - 1, Math.floor((axis + 1) * SIDE / 2));
  const here = (dir: Vector3) => {
    if (constant) return samples[0];
    const { face, u, v } = faceOf(dir);
    return samples[face * faceArea + cell(v) * SIDE + cell(u)];
  };
  const base = { id: field.id, name: field.name, unit: field.unit, group: GROUPS[field.science ?? field.family] };
  const says = (dir: Vector3) => {
    const value = at(dir);
    return value === null ? undefined : `${typeof value === 'number' ? Number(value.toPrecision(5)) : value} ${field.unit}`.trim();
  };
  const labels = [...new Set(values.filter(value => typeof value === 'string'))];
  if (labels.length) return { ...base, says, scale: { of: 'kinds', names: field.legend ?? labels }, read: d => {
    const value = here(d);
    return typeof value === 'string' ? (field.legend ?? labels).indexOf(value) : NaN;
  } };
  const numbers = values.filter(value => typeof value === 'number');
  const [low, high] = Array.isArray(field.range) ? field.range as readonly [number, number] : [Math.min(...numbers), Math.max(...numbers)];
  return { ...base, says, scale: { of: 'amount', low, high, ...field.colour === 'powers of ten' && low > 0 && high > low && { log: true } },
    read: d => { const value = here(d); return typeof value === 'number' ? value : NaN; },
  };
}
