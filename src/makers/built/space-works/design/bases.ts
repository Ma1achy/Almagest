import { failed, succeeded, type Result } from '../../../../core/result';
import alienMachinesRaw from '../../../life/alien/machines/records.json';
import type { Provisions } from './provisions';
import type { Recipe } from '../../../shared/records/form';
import type { SpaceWorkFault } from '../faults';
import { asRecord, asString } from './body-path';
import {
  parseFlightRocketText,
  wrapAlienMachineRecord,
  wrapBaseJsonRecord,
  wrapBaseKindEntry,
  wrapCraftRecord,
  wrapInstrumentRecord,
} from './wrap-bases';

export type SpaceWorkFamily = 'station' | 'ship' | 'instrument' | 'great-work' | 'alien-machine';
export type SpaceBaseSourceGroup =
  | 'base'
  | 'base-kind'
  | 'craft'
  | 'instrument'
  | 'alien-machine'
  | 'green'
  | 'little';
export const SPACE_GROUPS = ['base', 'base-kind', 'craft', 'instrument', 'alien-machine', 'green', 'little'] as const satisfies readonly SpaceBaseSourceGroup[];
export type NumberScale = 'linear' | 'log';

export interface NumberHandle {
  readonly range: readonly [number, number];
  readonly scale: NumberScale;
  readonly unit?: string;
}

export interface ChoiceHandle {
  readonly from: readonly string[];
}

export interface PartSlotSpec {
  readonly fits: readonly string[];
}

export type CauseSpan = readonly [number, number] | readonly string[];

export type SpaceWantTag =
  | 'watch'
  | 'relay'
  | 'carry'
  | 'mine'
  | 'live'
  | 'grow'
  | 'gather-light'
  | 'move-worlds'
  | 'go-to-the-stars';

export interface SpaceDesignBase {
  readonly provisions: Provisions;
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly family: SpaceWorkFamily;
  readonly sourceGroup: SpaceBaseSourceGroup;
  readonly author: 'hand' | 'grown';
  readonly peopleId: string;
  readonly seed: number;
  readonly body: Readonly<Record<string, unknown>>;
  readonly numbers: Readonly<Record<string, NumberHandle>>;
  readonly choices: Readonly<Record<string, ChoiceHandle>>;
  readonly parts: Readonly<Record<string, PartSlotSpec>>;
  readonly causes: Readonly<Record<string, CauseSpan>>;
  readonly wants: readonly SpaceWantTag[];
  readonly imagined: boolean;
  readonly brokenRule?: string;
  readonly recipe?: Recipe;
  readonly mended?: readonly string[];
}

const baseJsonModules = import.meta.glob<Record<string, unknown>>(
  ['../../made/records/base/**/*.json', '!../../made/records/base/peoples/*.json'],
  { eager: true, import: 'default' },
);
const craftJsonModules = import.meta.glob<Record<string, unknown>>(
  ['../../made/records/craft/**/*.json', '!../../made/records/craft/peoples/*.json'],
  { eager: true, import: 'default' },
);
const instrumentJsonModules = import.meta.glob<Record<string, unknown>>(
  ['../../made/records/instruments/**/*.json', '!../../made/records/instruments/peoples/*.json'],
  { eager: true, import: 'default' },
);
const greenTextModules = import.meta.glob<string>(
  '../../made/records/green/*.txt',
  { query: '?raw', eager: true, import: 'default' },
);
const littleTextModules = import.meta.glob<string>(
  '../../made/records/little/f*.txt',
  { query: '?raw', eager: true, import: 'default' },
);

function byFileName(files: Record<string, Record<string, unknown>>) {
  return Object.entries(files).map(([path, raw]) => [path.slice(path.lastIndexOf('/') + 1), raw] as const)
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}

function buildAllSpaceBases(): ReadonlyMap<string, SpaceDesignBase> {
  const map = new Map<string, SpaceDesignBase>();

  for (const [file, raw] of byFileName(baseJsonModules)) {
    if (file === 'index.json' || file === 'kinds.json') continue;
    const id = asString(raw.id, file.replace(/\.json$/, ''));
    map.set(id, wrapBaseJsonRecord(id, raw));
  }

  const kindsContainer = asRecord(baseJsonModules['../../made/records/base/kinds.json']!.kinds);
  for (const [kindId, kindSpec] of Object.entries(kindsContainer)) {
    const specRec = asRecord(kindSpec);
    if (map.has(kindId) && typeof specRec.whole === 'string') continue;
    map.set(kindId, wrapBaseKindEntry(kindId, specRec));
  }

  for (const [file, raw] of byFileName(craftJsonModules)) {
    if (file === 'index.json') continue;
    const id = asString(raw.id, file.replace(/\.json$/, ''));
    map.set(id, wrapCraftRecord(id, raw));
  }

  for (const [file, raw] of byFileName(instrumentJsonModules)) {
    if (file === 'index.json') continue;
    const id = asString(raw.id, file.replace(/\.json$/, ''));
    map.set(id, wrapInstrumentRecord(id, raw));
  }

  const alienMap = alienMachinesRaw as Readonly<Record<string, Record<string, unknown>>>;
  for (const [machineId, raw] of Object.entries(alienMap)) {
    map.set(machineId, wrapAlienMachineRecord(machineId, raw));
  }

  for (const [path, text] of Object.entries(greenTextModules)) {
    const file = path.split('/').pop() ?? 'rocket.txt';
    const stem = file.replace(/\.txt$/, '');
    const id = `green-${stem}`;
    map.set(id, parseFlightRocketText(id, text, 'green', `green/${file}`));
  }

  for (const [path, text] of Object.entries(littleTextModules)) {
    const file = path.split('/').pop() ?? 'f10.txt';
    const stem = file.replace(/\.txt$/, '');
    const id = `little-${stem}`;
    map.set(id, parseFlightRocketText(id, text, 'little', `little/${file}`));
  }

  return map;
}

const ALL_SPACE_BASES = buildAllSpaceBases();

export function listAllSpaceBases(): readonly SpaceDesignBase[] {
  return [...ALL_SPACE_BASES.values()];
}

export function listSpaceBasesByFamily(family: SpaceWorkFamily): readonly SpaceDesignBase[] {
  return [...ALL_SPACE_BASES.values()].filter(b => b.family === family);
}

export function listSpaceBasesByGroup(group: SpaceBaseSourceGroup): readonly SpaceDesignBase[] {
  return [...ALL_SPACE_BASES.values()].filter(b => b.sourceGroup === group);
}

export function findSpaceBaseById(id: string): Result<SpaceDesignBase, SpaceWorkFault> {
  const found = ALL_SPACE_BASES.get(id);
  if (!found) return failed({ kind: 'unknown-base', id });
  return succeeded(found);
}
