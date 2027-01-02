import type { Answer, FaceName, PlaceAsked, Take } from '../universe/address/faces';
import type { FieldSite } from './field/site';

export const scales = ['universe', 'galaxy', 'nebula', 'system', 'star', 'planet', 'ground', 'things'] as const;
export type Scale = typeof scales[number];
export const sciences = ['physics', 'chemistry', 'geology', 'climate', 'life', 'generation'] as const;
export type Science = typeof sciences[number];
export type Family = 'physics' | 'chemistry' | 'generation';
export type FieldValue = number | string;
export type Sample = (site: FieldSite) => FieldValue | null | undefined;
export type Limits = readonly [number, number];
export type Shape = 'epoch' | 'web' | 'halo' | 'disc' | 'region' | 'space' | 'system' | 'orbit' | 'belt' | 'sun' | 'body' | 'globe' | 'ground';
export interface Field {
  id: string;
  name: string;
  unit: string;
  scale: Scale;
  family: Family;
  range: Limits | 'sample' | null;
  colour: 'linear' | 'powers of ten';
  shape: Shape;
  finest: string;
  cost: string;
  state: 'used' | 'unread' | 'not in yet';
  source: string;
  reads: readonly string[];
  legend?: readonly string[];
  sample?: Sample;
  faces?: readonly FaceName[];
  from?: (asked: PlaceAsked, take: Take) => Promise<Answer<Sample>>;
  science?: Science;
  here?: (site: FieldSite) => unknown;
  kinds?: boolean;
  mix?: (site: FieldSite) => { names: readonly string[]; share: ArrayLike<number> } | undefined;
  flow?: (site: FieldSite) => readonly number[] | null | undefined;
}

export const share = [0, 1] as const;
export const log = 'powers of ten';
export function entries(scale: Scale, shape: Shape, finest: string, cost: string, source: string) {
  return (family: Family, key: string, name: string, unit: string, sample: Sample,
    reads: string[] = [], range: Limits | typeof log | null = null, unread = false,
    legend?: readonly string[]): Field => ({
    scale, shape, finest, cost, source, family, id: scale + '.' + key, name, unit, reads, sample,
    range: range && range !== log ? range : 'sample', colour: range === log ? log : 'linear',
    state: unread ? 'unread' : 'used',
    ...legend && { legend },
  });
}

export function missing(scale: Scale, shape: Shape, family: Family, reason: string, names: Record<string, string>): Field[] {
  return Object.entries(names).map(([key, name]) => ({
    id: scale + '.' + key, name, unit: '', scale, shape, family, source: reason, reads: [],
    state: 'not in yet', range: null, colour: 'linear', finest: '', cost: '',
  }));
}

export function withScience(list: readonly Field[], named: Partial<Record<Science, string>>, otherwise?: Science): Field[] {
  const byKey = new Map<string, Science>();
  for (const [science, words] of Object.entries(named)) {
    for (const key of words.split(' ').filter(Boolean)) byKey.set(key, science as Science);
  }
  return list.map(field => {
    const science = field.science ?? byKey.get(field.id.slice(field.scale.length + 1)) ?? otherwise;
    return science ? { ...field, science } : field;
  });
}
