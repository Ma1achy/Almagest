/** What a field says while nobody owns it: a flat, dry, mild world of grey. Fixed numbers, so that a kind can be written and tested before its neighbours exist. */
import { materialRow } from '../../core/matter/types';
import { substance } from '../matter/surface/substances';
import { Fields, type FieldId, type Owner } from './index';

const STILL = [0, 0, 0] as const, GREY = { material: materialRow({ sub: [substance('grey'), 0xffffffff, 0xffffffff, 0xffffffff] }), wet: 0, broken: 0.3 };
const YEAR = Array.from({ length: 12 }, () => ({ kelvin: 288, rainMm: 2, wind: STILL }));

export const STUBS: { readonly [F in FieldId]: Owner<F> } = {
  'land.height': { id: 'stub', field: 'land.height', value: () => 0 },
  'land.matter': { id: 'stub', field: 'land.matter', value: () => GREY },
  'water.level': { id: 'stub', field: 'water.level', value: () => null },
  'water.depth': { id: 'stub', field: 'water.depth', value: () => 0 },
  'water.flow': { id: 'stub', field: 'water.flow', value: () => STILL },
  'climate': { id: 'stub', field: 'climate', value: () => YEAR },
  'medium': { id: 'stub', field: 'medium', value: () => ({ density: 1.2, velocity: STILL, kelvin: 288 }) },
  'cover': { id: 'stub', field: 'cover', value: () => ({ share: 0, heightM: 0, light: 1 }) },
};
export const newFields = () => new Fields(STUBS);
