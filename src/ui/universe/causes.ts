import type { Row } from '../drawing/rows/index';
import { plugs } from '../../session/plug/cards';
import type { Cause, Plug } from '../../session/plug/contract';
import { commonIn, COSMIC_KEYS, COSMIC_LAWS, cosmicSystemKey, KINDS, LAW_KEYS, LAWS, onStep, sameLaws, type Common, type Kind, type LawKey, type Settings } from '../../universe/common';
import { cosmologyIn } from '../../universe/cosmology';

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
  ['Faster expansion', { systems: { 'cosmos.hubbleOver100': .74, 'cosmos.matterShare': .25 } }],
];

const ready = READY.map(([, set]) => commonIn(set));
const isLawKey = (id: string): id is LawKey => LAW_KEYS.some(key => key === id);
export const readyIndex = (how: Common) => ready.findIndex(set => sameLaws(how, set) && KINDS.every(k => how[k] === set[k]));
export function kindName(how: Common) {
  const at = readyIndex(how);
  if (at >= 0) return READY[at]![0];
  const changed = KINDS.filter(k => how[k] !== ready[0]![k]).length
    + LAW_KEYS.filter(k => how[k] !== ready[0]![k]).length
    + Object.keys(how.systems ?? {}).length;
  return changed + ' changed';
}

export function lawText(k: LawKey, v: number) {
  return causeText(k, LAWS[k].unit, v);
}

export function causeText(id: string, unit: string, v: number) {
  if (id === 'metals') return (v > 0 ? '+' : '') + Number(v.toFixed(2)) + ' dex';
  if (id === 'cosmos.hubbleOver100') return `${(v * 100).toFixed(1)} km/s/Mpc`;
  if (unit === 'share') return v <= 0 ? 'Off' : `${Number((v * 100).toFixed(1))}%`;
  const value = Number(v.toFixed(2));
  if (unit === 'times ours') return value + '×';
  return unit ? value + ' ' + unit : String(value);
}

const help: Readonly<Record<string, string>> = {
  began: 'Time since the universe began',
  mergers: 'How often galaxies come together',
  gas: 'Gas left for each new star',
  cooling: 'Above this mass, gas stays hot',
  multiples: 'Stars born with companions',
  planets: 'How often stars form planets',
  giants: 'How often large gas planets form',
  wet: 'Water on the inner rocky worlds',
  metals: 'Each step of 1 means ten times as much',
  'cosmos.hubbleOver100': 'Expansion rate today, through cosmologyOf',
  'cosmos.matterShare': 'Total matter share of critical density',
  'cosmos.ordinaryMatterShare': 'Ordinary matter share of critical density',
  'cosmos.rippleStrength': 'Clumpiness of early density ripples',
  'cosmos.rippleTilt': 'Tilt of early ripples across scales',
  imagined: 'Share of suitable worlds with imagined life',
  peoples: 'Share of suitable worlds with peoples',
};

const kindNames: Readonly<Record<Kind, string>> = { imagined: 'Imagined life', peoples: 'Peoples' };

export function commonRows(how: Common, put: (set: Settings) => void, apartFirst = true): Row[] {
  return KINDS.map((kind, index): Row => {
    const value = how[kind];
    const set = (x: number) => put({ ...how, [kind]: Math.min(1, Math.max(0, Math.round(x * 100) / 100)) });
    return {
      id: 'common-' + kind, name: kindNames[kind], apart: apartFirst && index === 0,
      text: value > 0 ? Math.round(value * 100) + '%' : 'Off', says: help[kind], lit: value > 0,
      share: value, step: by => set(value + by * .05), set: s => set(s),
      typed: String(Math.round(value * 100)),
      type: text => {
        const clean = text.trim().replace(',', '.').replace(/\s*%$/, '');
        if (!clean || !Number.isFinite(Number(clean))) return false;
        const parsed = Number(clean);
        set(parsed > 1 || text.includes('%') ? parsed / 100 : parsed);
        return true;
      },
    };
  });
}

export function lawRow(k: LawKey, how: Common, put: (set: Settings) => void): Row {
  return causeRow(k, LAWS[k], how, put, false);
}

export interface PlugCauseEntry {
  readonly id: string;
  readonly system: string;
  readonly systemName: string;
  readonly cause: Cause;
}

export function plugCauses(list: readonly Plug[] = plugs): readonly PlugCauseEntry[] {
  const entries: PlugCauseEntry[] = [];
  const seen = new Set<string>();
  for (const plug of list) {
    const laws = Object.entries(plug.laws ?? {}).sort(([, a], [, b]) => a.order - b.order);
    for (const [key, law] of laws) {
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({ id: key, system: plug.id, systemName: plug.name, cause: law });
    }
    if (plug.id === 'cosmos') {
      for (const key of COSMIC_KEYS) {
        const id = cosmicSystemKey(key);
        if (seen.has(id) || plug.causes?.[key]) continue;
        seen.add(id);
        entries.push({ id, system: plug.id, systemName: plug.name, cause: COSMIC_LAWS[key] });
      }
    }
    for (const [key, cause] of Object.entries(plug.causes ?? {})) {
      const id = plug.id + '.' + key;
      if (seen.has(id)) continue;
      seen.add(id);
      entries.push({ id, system: plug.id, systemName: plug.name, cause });
    }
  }
  return entries;
}

export function causeRow(id: string, cause: Cause, how: Common, put: (set: Settings) => void, apart: boolean): Row {
  const isLaw = isLawKey(id);
  const current = isLaw ? how[id] : how.systems?.[id];
  const value = current ?? cause.usual;
  const set = (next: number) => {
    const stepped = onStep(cause, next);
    if (isLaw) {
      put({ ...how, [id]: stepped });
      return;
    }
    const systems: Record<string, number> = { ...how.systems };
    if (Math.abs(stepped - cause.usual) < 1e-9) delete systems[id];
    else systems[id] = stepped;
    put({ ...how, systems });
  };
  return {
    id: (isLaw ? 'law-' : 'cause-') + id, name: cause.name, apart,
    text: causeText(id, cause.unit, value), says: help[id] ?? `${cause.name} (${cause.unit})`,
    lit: current !== undefined,
    share: (value - cause.least) / (cause.most - cause.least),
    step: by => set(value + by * cause.step * (isLaw ? 2 : 1)),
    set: s => set(cause.least + s * (cause.most - cause.least)),
    typed: String(value),
    type: text => {
      const clean = text.trim().replace(',', '.').replace('−', '-').replace(/\s*(dex|×|%|billion years|km\/s\/Mpc)$/i, '');
      if (!clean || !Number.isFinite(Number(clean))) return false;
      let parsed = Number(clean);
      if (id === 'cosmos.hubbleOver100' && parsed > 10) parsed /= 100;
      else if (cause.unit === 'share' && (text.includes('%') || parsed > 1)) parsed /= 100;
      set(parsed);
      return true;
    },
  };
}

export function causeRows(how: Common, put: (set: Settings) => void, list: readonly Plug[] = plugs): Row[] {
  const at = readyIndex(how);
  const pickPreset = (by: number) => {
    const next = at < 0 ? 0 : (at + by + READY.length) % READY.length;
    put(commonIn(READY[next]![1]));
  };
  const cosmos = cosmologyIn(how);
  const rows: Row[] = [
    { id: 'preset', name: 'Preset', text: kindName(how), lit: at !== 0, step: by => pickPreset(by), run: () => pickPreset(1), says: 'Ready-made laws, or Like ours to reset' },
    { id: 'cosmos-age', name: 'Age from expansion', text: `${cosmos.ageGyr(0).toFixed(2)} billion years`, says: `Hubble ${cosmos.hubbleKmSPerMpc.toFixed(1)} km/s/Mpc, matter ${Math.round(cosmos.numbers.matterShare * 100)}%` },
  ];
  let lastSystem = '';
  for (const entry of plugCauses(list)) {
    const apart = entry.system !== lastSystem;
    lastSystem = entry.system;
    rows.push(causeRow(entry.id, entry.cause, how, put, apart));
  }
  return rows;
}
