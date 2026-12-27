import { failed, succeeded, type Result } from '../../../core/result';
import alienMachinesRaw from '../../alien/technology/records.json';
import baseKindsRaw from '../../made/core/records/base/kinds.json';
import type { Recipe } from '../../records/form';
import type { SpaceWorkFault } from '../faults';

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
  '../../made/core/records/base/*.json',
  { eager: true, import: 'default' },
);
const craftJsonModules = import.meta.glob<Record<string, unknown>>(
  '../../made/core/records/craft/*.json',
  { eager: true, import: 'default' },
);
const instrumentJsonModules = import.meta.glob<Record<string, unknown>>(
  '../../made/core/records/instruments/*.json',
  { eager: true, import: 'default' },
);
const greenTextModules = import.meta.glob<string>(
  '../../made/core/records/green/*.txt',
  { query: '?raw', eager: true, import: 'default' },
);
const littleTextModules = import.meta.glob<string>(
  '../../made/core/records/little/f*.txt',
  { query: '?raw', eager: true, import: 'default' },
);

function deepFreezeClone<T>(value: T): T {
  const cloned = structuredClone(value);
  return freezeInPlace(cloned);
}

function freezeInPlace<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) {
      freezeInPlace(child);
    }
  }
  return value;
}

export function asRecord(value: unknown): Readonly<Record<string, unknown>> {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Readonly<Record<string, unknown>>;
  }
  return {};
}

export function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

export function readBodyPath(body: Readonly<Record<string, unknown>>, path: string): unknown {
  const steps = path.split('.');
  let cur: unknown = body;
  for (const step of steps) {
    if (cur === null || typeof cur !== 'object' || Array.isArray(cur)) return undefined;
    cur = (cur as Record<string, unknown>)[step];
  }
  return cur;
}

export function writeBodyPath(
  body: Readonly<Record<string, unknown>>,
  path: string,
  nextValue: unknown,
): Record<string, unknown> {
  const root = structuredClone(body) as Record<string, unknown>;
  const steps = path.split('.');
  let cur: Record<string, unknown> = root;
  for (let i = 0; i < steps.length - 1; i++) {
    const key = steps[i]!;
    const existing = cur[key];
    if (existing === null || typeof existing !== 'object' || Array.isArray(existing)) {
      const fresh: Record<string, unknown> = {};
      cur[key] = fresh;
      cur = fresh;
    } else {
      cur = existing as Record<string, unknown>;
    }
  }
  const leaf = steps[steps.length - 1]!;
  cur[leaf] = structuredClone(nextValue);
  return root;
}

function collectNumericHandles(
  record: Readonly<Record<string, unknown>>,
  prefixes: readonly string[],
): Record<string, NumberHandle> {
  const out: Record<string, NumberHandle> = {};
  for (const prefix of prefixes) {
    const sub = asRecord(record[prefix]);
    for (const [key, val] of Object.entries(sub)) {
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        const path = `${prefix}.${key}`;
        const isRatio = key === 'cell' || key === 'shade' || key === 'worn';
        const isTemp = key === 'trad' || key === 'sink';
        const lo = isRatio ? Math.max(0.02, val * 0.6) : isTemp ? Math.max(40, val * 0.85) : val * 0.65;
        const hi = isRatio ? Math.min(0.95, val * 1.35) : isTemp ? val * 1.25 : val * 1.55;
        if (hi > lo) {
          out[path] = {
            range: [lo, hi],
            scale: hi / Math.max(lo, 1e-9) > 8 ? 'log' : 'linear',
          };
        }
      }
    }
  }
  return out;
}

function wantsForBaseRecord(id: string, kind: string, summary: string): readonly SpaceWantTag[] {
  const text = `${id} ${kind} ${summary}`.toLowerCase();
  const tags = new Set<SpaceWantTag>();
  if (text.includes('ring') && (text.includes('5 000') || text.includes('great'))) {
    tags.add('live');
    tags.add('gather-light');
  }
  if (text.includes('farm') || text.includes('valley') || text.includes('green')) tags.add('grow');
  if (text.includes('depot') || text.includes('cycler') || text.includes('ship') || text.includes('thrower')) tags.add('carry');
  if (text.includes('mirror') || text.includes('sun') || text.includes('light')) tags.add('gather-light');
  if (text.includes('pole') || text.includes('mine') || text.includes('stone') || text.includes('bag')) tags.add('mine');
  if (text.includes('dish') || text.includes('watch')) tags.add('watch');
  if (tags.size === 0 || text.includes('station') || text.includes('drum') || text.includes('city') || text.includes('wheel')) {
    tags.add('live');
  }
  return [...tags];
}

function wrapBaseJsonRecord(id: string, raw: Readonly<Record<string, unknown>>): SpaceDesignBase {
  const kind = asString(raw.kind, 'station');
  const summary = asString(raw.base, id);
  const peopleId = asString(raw.people, 'harbour-city-now');
  const seed = asNumber(raw.seed, 11);
  const craft = asRecord(raw.craft);
  const need = asRecord(raw.need);
  const strength = asNumber(craft.strength, 1.5e8);
  const radius = asNumber(need.radius, 0);
  const isGreat = kind === 'ring' || radius > 1e5;
  const imagined = strength > 3e9;
  const brokenRule = imagined
    ? 'structural working stress exceeds 3 GPa macroscopic chemical bond limit (invented hoopstuff)'
    : undefined;
  const numbers = collectNumericHandles(raw, ['craft', 'need', 'place']);
  const joinVal = craft.join;
  const choices: Record<string, ChoiceHandle> =
    typeof joinVal === 'string'
      ? { 'craft.join': { from: ['bolt', 'weld', 'spun', 'grown'] } }
      : {};
  const parts: Record<string, PartSlotSpec> = {
    craft: { fits: ['base.craft'] },
    need: { fits: ['base.need'] },
    place: { fits: ['base.place'] },
  };
  const techMin = imagined ? 0.9 : strength > 8e8 ? 0.52 : 0.36;
  return {
    id,
    name: id,
    summary,
    family: isGreat ? 'great-work' : 'station',
    sourceGroup: 'base',
    author: 'hand',
    peopleId,
    seed,
    body: deepFreezeClone(raw),
    numbers,
    choices,
    parts,
    causes: {
      techLevel: [techMin, 1.0],
      crew: [Math.max(1, asNumber(need.crew, 6) * 0.2), Math.max(20, asNumber(need.crew, 6) * 5)],
    },
    wants: wantsForBaseRecord(id, kind, summary),
    imagined,
    brokenRule,
  };
}

function wrapBaseKindEntry(id: string, raw: Readonly<Record<string, unknown>>): SpaceDesignBase {
  const summary = asString(raw.base, id);
  const stuffTier = asString(raw.stuff, 'known');
  const imagined = stuffTier === 'none';
  const span = asNumber(raw.span, 120);
  const spin = asRecord(raw.spin);
  const numbers: Record<string, NumberHandle> = {
    span: { range: [span * 0.65, span * 1.55], scale: 'linear', unit: 'm' },
  };
  if (typeof spin.r === 'number' && spin.r > 0) {
    numbers['spin.r'] = { range: [spin.r * 0.7, spin.r * 1.4], scale: 'linear', unit: 'm' };
  }
  if (typeof spin.g === 'number' && spin.g > 0) {
    numbers['spin.g'] = { range: [Math.max(0.5, spin.g * 0.5), spin.g * 1.3], scale: 'linear', unit: 'm/s2' };
  }
  const rawParts = Array.isArray(raw.parts) ? raw.parts : [];
  const parts: Record<string, PartSlotSpec> = {};
  rawParts.forEach((entry, idx) => {
    const pObj = asRecord(entry);
    const pKind = asString(pObj.p, 'part');
    parts[`parts.${idx}`] = { fits: [`kind-part.${pKind}`, 'kind-part.any'] };
  });
  const usesShell = rawParts.some(entry => asString(asRecord(entry).k, '') === 'SHELL');
  const lowSpinGravity = typeof spin.g === 'number' && spin.g > 0 && spin.g < 3.5;
  const peopleId = usesShell && lowSpinGravity ? 'wing-folk' : stuffTier === 'near' ? 'people-2130' : 'harbour-city-now';
  return {
    id,
    name: id,
    summary,
    family: 'station',
    sourceGroup: 'base-kind',
    author: 'hand',
    peopleId,
    seed: id.length * 37 + Math.round(span),
    body: deepFreezeClone({ id, ...raw }),
    numbers,
    choices: { stuff: { from: ['known', 'near'] } },
    parts,
    causes: {
      techLevel: [stuffTier === 'near' ? 0.54 : 0.36, 1.0],
      spanM: [span * 0.4, span * 2.5],
    },
    wants: wantsForBaseRecord(id, 'station-kind', summary),
    imagined,
    brokenRule: imagined ? 'requires stuff tier marked none in kinds.json' : undefined,
  };
}

function wrapCraftRecord(id: string, raw: Readonly<Record<string, unknown>>): SpaceDesignBase {
  const summary = asString(raw.base, id);
  const peopleId = asString(raw.people, 'harbour-city-now');
  const seed = asNumber(raw.seed, 17);
  const step = asNumber(raw.step, 2);
  const craft = asRecord(raw.craft);
  const need = asRecord(raw.need);
  const fuels = Array.isArray(craft.fuel) ? craft.fuel.map(String) : [];
  const driveTag = typeof craft.drive === 'string' ? craft.drive : '';
  const ruleText = typeof raw.rule === 'string' ? raw.rule : undefined;
  const bent =
    step >= 7 ||
    driveTag === 'bent' ||
    typeof craft.bend === 'string' ||
    Boolean(craft.bent) ||
    Boolean(ruleText) ||
    fuels.some(f => f === 'antimatter-beam' || f === 'bent' || f === 'field');
  const brokenText = typeof craft.broken === 'string' ? craft.broken : ruleText;
  const imagined = bent || Boolean(brokenText);
  const far = asNumber(need.far, 0);
  const to = asString(need.to, 'orbit');
  const wants: SpaceWantTag[] =
    step >= 5 || far > 1e5
      ? ['go-to-the-stars', 'carry']
      : to === 'watch' || summary.includes('telescope') || summary.includes('probe')
        ? ['watch', 'relay']
        : summary.includes('ore') || summary.includes('mine') || summary.includes('ice')
          ? ['mine', 'carry']
          : ['carry'];
  const numbers = collectNumericHandles(raw, ['craft', 'need']);
  const techMin = clampStepToTech(step, imagined);
  return {
    id,
    name: id,
    summary,
    family: 'ship',
    sourceGroup: 'craft',
    author: 'hand',
    peopleId,
    seed,
    body: deepFreezeClone(raw),
    numbers,
    choices:
      typeof craft.join === 'string'
        ? { 'craft.join': { from: ['bolt', 'weld', 'spun', 'grown'] } }
        : {},
    parts: {
      craft: { fits: ['craft.drive'] },
      need: { fits: ['craft.need'] },
      look: { fits: ['craft.look'] },
    },
    causes: {
      techLevel: [techMin, 1.0],
      step: [Math.max(1, step - 0.5), step + 1.5],
    },
    wants,
    imagined,
    brokenRule: brokenText ?? (imagined ? 'reactionless or field-bent propulsion rule' : undefined),
  };
}

function clampStepToTech(step: number, imagined: boolean): number {
  if (imagined) return 0.92;
  if (step <= 1) return 0.24;
  if (step === 2) return 0.36;
  if (step === 3) return 0.5;
  if (step === 4) return 0.66;
  return 0.8;
}

function wrapInstrumentRecord(id: string, raw: Readonly<Record<string, unknown>>): SpaceDesignBase {
  const summary = asString(raw.base, id);
  const peopleId = asString(raw.people, 'harbour-city-now');
  const seed = asNumber(raw.seed, 101);
  const stepText = asString(raw.step, 'today');
  const need = asRecord(raw.need);
  const place = asRecord(raw.place);
  const where = asString(place.where, 'ground');
  const signal = asString(need.signal, 'light');
  const imagined = stepText === 'far' && (signal === 'gravity-lens' || Boolean(raw.bent));
  const techMin =
    stepText === 'stone'
      ? 0.05
      : stepText === 'brass'
        ? 0.16
        : stepText === 'domes'
          ? 0.26
          : stepText === 'today'
            ? 0.38
            : 0.62;
  const wants: SpaceWantTag[] = signal === 'radio' ? ['watch', 'relay'] : ['watch'];
  return {
    id,
    name: id,
    summary,
    family: 'instrument',
    sourceGroup: 'instrument',
    author: 'hand',
    peopleId,
    seed,
    body: deepFreezeClone(raw),
    numbers: collectNumericHandles(raw, ['need', 'place', 'state']),
    choices: {
      'place.where': { from: [where, 'ground', 'low', 'far', 'moon'] },
    },
    parts: {
      need: { fits: ['instrument.need'] },
      place: { fits: ['instrument.place'] },
    },
    causes: {
      techLevel: [techMin, 1.0],
      where: [where],
    },
    wants,
    imagined,
    brokenRule: typeof raw.bent === 'string' ? raw.bent : undefined,
  };
}

function wrapAlienMachineRecord(id: string, raw: Readonly<Record<string, unknown>>): SpaceDesignBase {
  const name = asString(raw.name, id);
  const summary = asString(raw.what, name);
  const peopleId = asString(raw.people, 'latch');
  const seed = asNumber(raw.seed, 11);
  const level = asNumber(raw.level, 1);
  const bent = typeof raw.bent === 'string' ? raw.bent : undefined;
  const imagined = level >= 4 || Boolean(bent);
  const varsObj = asRecord(raw.vars);
  const numbers: Record<string, NumberHandle> = {};
  for (const [varKey, specVal] of Object.entries(varsObj)) {
    const spec = asRecord(specVal);
    const lo = asNumber(spec.lo, 0);
    const hi = asNumber(spec.hi, 0);
    if (hi > lo) {
      numbers[`vars.${varKey}.v`] = {
        range: [lo, hi],
        scale: hi / Math.max(lo, 1e-6) > 10 ? 'log' : 'linear',
      };
    }
  }
  const partsObj = asRecord(raw.parts);
  const parts: Record<string, PartSlotSpec> = {};
  for (const [partName, partVal] of Object.entries(partsObj)) {
    const pRec = asRecord(partVal);
    const kind = asString(pRec.kind, 'lump');
    parts[`parts.${partName}`] = { fits: [`alien.${kind}`] };
  }
  const needStr = asString(raw.need, 'make');
  const wants: SpaceWantTag[] =
    needStr === 'mine' || needStr === 'dig'
      ? ['mine']
      : needStr === 'speak'
        ? ['relay']
        : needStr === 'count' || needStr === 'know'
          ? ['watch']
          : needStr === 'light'
            ? ['gather-light']
            : needStr === 'reach'
              ? ['carry']
              : ['live'];
  return {
    id,
    name,
    summary,
    family: 'alien-machine',
    sourceGroup: 'alien-machine',
    author: 'hand',
    peopleId,
    seed,
    body: deepFreezeClone(raw),
    numbers,
    choices: {},
    parts,
    causes: {
      techLevel: [(level - 1) * 0.25, Math.min(1, level * 0.28 + 0.15)],
      people: [peopleId],
    },
    wants,
    imagined,
    brokenRule: bent,
  };
}

function parseFlightRocketText(
  id: string,
  text: string,
  sourceGroup: 'green' | 'little',
  flightPath: string,
): SpaceDesignBase {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const header = (lines[0] ?? 'rocket orbit 50000 28 3 0.9 11').split(/\s+/);
  const destination = header[1] ?? 'orbit';
  const startMassKg = asNumber(Number(header[2]), 50000);
  const heightM = asNumber(Number(header[3]), 28);
  const crew = Math.max(0, Math.round(asNumber(Number(header[4]), 2)));
  const seed = Math.max(1, Math.round(asNumber(Number(header[6]), 17)));
  const stages = lines.filter(l => l.startsWith('stage ')).length || 2;
  const body: Record<string, unknown> = {
    v: 1,
    id,
    kind: 'rocket',
    step: 2,
    flightPath,
    destination,
    stages,
    need: {
      crew,
      load: Math.max(250, startMassKg * 0.03),
      more: destination === 'orbit' ? 3800 : 6200,
    },
    craft: {
      heightM,
      startMassKg,
      join: 'bolt',
      trad: 315,
    },
  };
  return {
    id,
    name: id,
    summary: `${sourceGroup} multi-stage flight vehicle (${stages} stages, ${Math.round(heightM)} m tall)`,
    family: 'ship',
    sourceGroup,
    author: 'hand',
    peopleId: 'harbour-city-now',
    seed,
    body: deepFreezeClone(body),
    numbers: collectNumericHandles(body, ['need', 'craft']),
    choices: { 'craft.join': { from: ['bolt', 'weld'] } },
    parts: {
      need: { fits: ['craft.need'] },
      craft: { fits: ['craft.drive'] },
    },
    causes: {
      techLevel: [0.32, 0.78],
      crew: [Math.max(0, crew - 1), Math.max(4, crew + 4)],
    },
    wants: ['carry'],
    imagined: false,
  };
}

function buildAllSpaceBases(): ReadonlyMap<string, SpaceDesignBase> {
  const map = new Map<string, SpaceDesignBase>();

  for (const [path, raw] of Object.entries(baseJsonModules)) {
    const file = path.split('/').pop() ?? '';
    if (file === 'index.json' || file === 'kinds.json') continue;
    const id = asString(raw.id, file.replace(/\.json$/, ''));
    map.set(id, wrapBaseJsonRecord(id, raw));
  }

  const kindsContainer = asRecord((baseKindsRaw as Record<string, unknown>).kinds);
  for (const [kindId, kindSpec] of Object.entries(kindsContainer)) {
    const specRec = asRecord(kindSpec);
    if (map.has(kindId) && typeof specRec.whole === 'string') continue;
    map.set(kindId, wrapBaseKindEntry(kindId, specRec));
  }

  for (const [path, raw] of Object.entries(craftJsonModules)) {
    const file = path.split('/').pop() ?? '';
    if (file === 'index.json') continue;
    const id = asString(raw.id, file.replace(/\.json$/, ''));
    map.set(id, wrapCraftRecord(id, raw));
  }

  for (const [path, raw] of Object.entries(instrumentJsonModules)) {
    const file = path.split('/').pop() ?? '';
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
