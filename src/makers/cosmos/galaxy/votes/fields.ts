import { failed, succeeded, unhandled, type Result } from '../../../../core/result';
// source: decode_gz2_catalogue.py, app23.js:L1784-1792
import type { Extras, Votes } from './index';
import { catalogueSeed } from './index';
import type { Catalogue } from './decode';

export const MEASURE_FIELDS = [
  'q',
  'pa',
  'wind',
  'nvotes',
  'conc',
  'r90',
  'gr',
  'z',
  'fdev',
] as const;
export type MeasureField = (typeof MEASURE_FIELDS)[number];

export const VOTE_FIELDS = [
  'smooth',
  'feat',
  'star',
  'edge',
  'bar',
  'spiral',
  'b0',
  'b1',
  'b2',
  'b3',
  'odd',
  'ring',
  'lens',
  'disturbed',
  'irregular',
  'other',
  'merger',
  'dust',
  'bround',
  'bboxy',
  'bnone',
  'tight',
  'medium',
  'loose',
  'a1',
  'a2',
  'a3',
  'a4',
  'amore',
  'acant',
] as const;
export type VoteField = (typeof VOTE_FIELDS)[number];

export type Field = VoteField | MeasureField;

export function fieldValue(cat: Catalogue, field: Field, i: number): number | undefined {
  const b = (cat.cols[field] as Uint8Array)[i] as number;
  switch (field) {
    case 'q':
    case 'fdev':
      return b ? (b - 1) / 254 : undefined;
    case 'pa':
      return (b / 255) * 180;
    case 'wind':
      return ((b << 24) >> 24) / 127;
    case 'nvotes':
      return b;
    case 'conc':
      return b ? b / 60 + 1 : undefined;
    case 'r90':
      return b ? b / 4 : undefined;
    case 'gr':
      return b ? b / 170 - 0.3 : undefined;
    case 'z':
      return b ? b / 800 : undefined;
    case 'smooth': case 'feat': case 'star': case 'edge': case 'bar': case 'spiral':
    case 'b0': case 'b1': case 'b2': case 'b3': case 'odd': case 'ring':
    case 'lens': case 'disturbed': case 'irregular': case 'other': case 'merger': case 'dust':
    case 'bround': case 'bboxy': case 'bnone': case 'tight': case 'medium': case 'loose':
    case 'a1': case 'a2': case 'a3': case 'a4': case 'amore': case 'acant':
      return b / 15;
    default: return unhandled(field);
  }
}

export function votesAt(cat: Catalogue, i: number): Votes {
  const vote = (field: VoteField): number => (cat.cols[field] as Uint8Array)[i]! / 15;
  return {
    smooth: vote('smooth'),
    feat: vote('feat'),
    star: vote('star'),
    edge: vote('edge'),
    bar: vote('bar'),
    spiral: vote('spiral'),
    b0: vote('b0'),
    b1: vote('b1'),
    b2: vote('b2'),
    b3: vote('b3'),
    odd: vote('odd'),
    ring: vote('ring'),
    lens: vote('lens'),
    disturbed: vote('disturbed'),
    irregular: vote('irregular'),
    other: vote('other'),
    merger: vote('merger'),
    dust: vote('dust'),
    bround: vote('bround'),
    bboxy: vote('bboxy'),
    bnone: vote('bnone'),
    tight: vote('tight'),
    medium: vote('medium'),
    loose: vote('loose'),
    a1: vote('a1'),
    a2: vote('a2'),
    a3: vote('a3'),
    a4: vote('a4'),
    amore: vote('amore'),
    acant: vote('acant'),
  };
}

export function extrasAt(cat: Catalogue, i: number): Extras {
  const c = cat.cols;
  const o: Extras = {};
  if ((c.conc as Uint8Array)[i]) o.conc = fieldValue(cat, 'conc', i) as number;
  if ((c.r90 as Uint8Array)[i]) o.r90 = fieldValue(cat, 'r90', i) as number;
  if ((c.gr as Uint8Array)[i]) o.gr = fieldValue(cat, 'gr', i) as number;
  if ((c.z as Uint8Array)[i]) o.z = fieldValue(cat, 'z', i) as number;
  if ((c.fdev as Uint8Array)[i]) o.fdev = fieldValue(cat, 'fdev', i) as number;
  return o;
}

export interface CatalogueGalaxy {
  index: number;
  objid: string;
  ra: number;
  dec: number;
  votes: Votes;
  n: number;
  q: number;
  pa: number;
  wind: number;
  windSign: number;
  extras: Extras;
  seed: number;
}

// source: app23.js:L1788–1790
export type RowFault = { kind: 'row'; index: number; message: string };
export function galaxyAt(cat: Catalogue, i: number): Result<CatalogueGalaxy, RowFault> {
  if (!(i >= 0 && i < cat.n && Number.isInteger(i))) return failed({ kind: 'row', index: i, message: `No galaxy ${i}` });
  const qb = (cat.cols.q as Uint8Array)[i] as number;
  const w = ((((cat.cols.wind as Uint8Array)[i] as number) << 24) >> 24) / 127;
  const strong = Math.abs(w) > 0.25;
  const id = cat.objid[i] as bigint;
  return succeeded({
    index: i,
    objid: id.toString(),
    ra: cat.ra[i] as number,
    dec: cat.dec[i] as number,
    votes: votesAt(cat, i),
    n: (cat.cols.nvotes as Uint8Array)[i] as number,
    q: qb ? (qb - 1) / 254 : 0.8,
    pa: (((cat.cols.pa as Uint8Array)[i] as number) / 255) * 180,
    wind: strong ? w : 0,
    windSign: strong ? Math.sign(w) : 0,
    extras: extrasAt(cat, i),
    seed: catalogueSeed(id),
  });
}
