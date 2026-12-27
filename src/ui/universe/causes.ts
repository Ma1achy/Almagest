import type { Row } from '../drawing/rows/index';
import { commonIn, KINDS, LAW_KEYS, LAWS, type Common, type LawKey, type Settings } from '../../universe/common';

export const GROUPS = [
  { id: 'cosmos', name: 'Cosmos', keys: ['began'] },
  { id: 'galaxies', name: 'Galaxies', keys: ['mergers', 'gas', 'cooling'] },
  { id: 'stars', name: 'Stars and worlds', keys: ['multiples', 'planets', 'giants', 'wet', 'metals'] },
  { id: 'life', name: 'Life', keys: KINDS },
] as const;

export const READY: readonly [string, Settings][] = [
  ['Like ours', {}],
  ['Young', { began: 4 }],
  ['Old and red', { cooling: .25 }],
  ['Crowded', { planets: 2, metals: .3 }],
  ['Empty', { planets: .2, metals: -.6 }],
  ['Dry', { wet: .1 }],
  ['Full of life', { planets: 2, imagined: 1, peoples: 1 }],
];
const keys = [...KINDS, ...LAW_KEYS];
const ready = READY.map(([, set]) => commonIn(set));
export const readyIndex = (how: Common) => ready.findIndex(set => keys.every(k => how[k] === set[k]));
export function kindName(how: Common) {
  const at = readyIndex(how);
  return at < 0 ? keys.filter(k => how[k] !== ready[0]![k]).length + ' changed' : READY[at]![0];
}

export function lawText(k: LawKey, v: number) {
  const value = Number(v.toFixed(2));
  if (k === 'metals') return (v > 0 ? '+' : '') + value + ' dex';
  return LAWS[k].unit === 'times ours' ? value + '×' : value + ' ' + LAWS[k].unit;
}

const help: Record<LawKey, string> = {
  began: 'Time since the universe began',
  mergers: 'How often galaxies come together',
  gas: 'Gas left for each new star',
  cooling: 'Above this mass, gas stays hot',
  multiples: 'Stars born with companions',
  planets: 'How often stars form planets',
  giants: 'How often large gas planets form',
  wet: 'Water on the inner rocky worlds',
  metals: 'Each step of 1 means ten times as much',
};
export function lawRow(k: LawKey, how: Common, put: (set: Settings) => void): Row {
  const l = LAWS[k], v = how[k] ?? l.usual;
  const set = (x: number) => put({ ...how, [k]: x });
  return {
    id: 'law-' + k, name: l.name, text: lawText(k, v), says: help[k], lit: how[k] !== undefined,
    share: (v - l.least) / (l.most - l.least), step: by => set(v + by * l.step * 2),
    set: s => set(l.least + s * (l.most - l.least)), typed: String(v),
    type: t => {
      const value = t.trim().replace(',', '.').replace('−', '-').replace(/\s*(dex|×|billion years)$/, '');
      if (!value || !Number.isFinite(Number(value))) return false;
      set(Number(value));
      return true;
    },
  };
}
