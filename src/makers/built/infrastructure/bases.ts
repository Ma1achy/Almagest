import { draw } from '../../../core/random/chain';
import alienTechRaw from '../../life/alien/machines/records.json';
import baseKindsRaw from '../made/rust/records/base/kinds.json';
import craftIndexRaw from '../made/rust/records/craft/index.json';
import instrumentsIndexRaw from '../made/rust/records/instruments/index.json';
import type { PeopleBaseRecord } from '../settlements/records';
import { ARCHITECTURE_WAYS } from '../settlements/architecture-ways';
import type { Kelvin, Ratio } from './types';

export interface InfrastructureDesignBase {
  readonly id: string;
  readonly sourceFamily: 'architecture' | 'instrument' | 'space-base' | 'craft' | 'alien-machine';
  readonly summary: string;
  readonly capabilityTags: readonly string[];
  readonly medium: 'air' | 'water' | 'space' | 'any';
  readonly minTechRatio: Ratio;
  readonly otherSocietyOnly: boolean;
}

interface RawAlienMachine {
  readonly id: string;
  readonly name: string;
  readonly need: string;
  readonly what: string;
  readonly uses?: readonly string[];
  readonly level?: number;
}

interface RawIndexRecord {
  readonly id: string;
  readonly group?: string;
  readonly base: string;
}

interface RawSpaceKind {
  readonly base: string;
  readonly span: number;
  readonly stuff: string;
}

function inferInstrumentTags(rec: RawIndexRecord): readonly string[] {
  const text = `${rec.id} ${rec.group ?? ''} ${rec.base}`.toLowerCase();
  const tags: string[] = [];
  if (text.includes('word') || text.includes('relay') || text.includes('hiss') || text.includes('wire') || text.includes('crater')) {
    tags.push('msg-relay', 'msg-dish', 'msg-mast');
  }
  if (text.includes('sun') || text.includes('mirror') || text.includes('shade')) {
    tags.push('light-mast', 'power-solar', 'power-beam');
  }
  if (text.includes('ear') || text.includes('sound') || text.includes('whisper') || text.includes('conch')) {
    tags.push('sound-caller', 'sound-plinth', 'msg-beacon');
  }
  if (text.includes('time') || text.includes('weather') || text.includes('radar') || text.includes('warm')) {
    tags.push('keep-watch', 'keep-orbit', 'msg-relay');
  }
  if (!tags.length) tags.push('keep-archive', 'msg-dish');
  return tags;
}

function inferAlienTags(rec: RawAlienMachine): readonly string[] {
  const uses = (rec.uses ?? []).join(' ').toLowerCase();
  const text = `${rec.need} ${rec.what} ${uses}`.toLowerCase();
  const tags: string[] = [];
  if (uses.includes('pipe sound') || rec.need === 'speak') tags.push('sound-plinth', 'sound-caller', 'sound-pipe', 'msg-post');
  if (uses.includes('pipe light') || rec.need === 'light') tags.push('light-mast', 'light-pipe', 'heat-source');
  if (rec.need === 'water' || text.includes('filter') || text.includes('nursery')) tags.push('water-pump', 'air-pump', 'water-intake');
  if (rec.need === 'know' || rec.need === 'count') tags.push('keep-archive', 'keep-school');
  if (rec.need === 'reach' || text.includes('cord')) tags.push('way-bridge', 'msg-runner');
  if (rec.need === 'mine' || uses.includes('vent heat')) tags.push('heat-source', 'fuel-refinery');
  if (uses.includes('store') || uses.includes('spin')) tags.push('power-store', 'power-mill');
  if (!tags.length) tags.push('keep-store');
  return tags;
}

function inferSpaceBaseTags(id: string, rec: RawSpaceKind): readonly string[] {
  const text = `${id} ${rec.base}`.toLowerCase();
  const tags: string[] = [];
  if (text.includes('tank') || text.includes('drink')) tags.push('fuel-depot');
  if (text.includes('mirror') || text.includes('sun') || text.includes('light')) tags.push('power-solar', 'power-beam', 'light-mast');
  if (text.includes('track') || text.includes('throw')) tags.push('way-pad', 'way-lift', 'way-spaceyard');
  if (text.includes('dish')) tags.push('msg-relay', 'msg-dish');
  if (text.includes('farm') || text.includes('drum') || text.includes('wheel')) tags.push('keep-store', 'wall-dome', 'wall-shield');
  if (!tags.length) tags.push('way-spaceyard', 'keep-orbit');
  return tags;
}

function buildDesignBaseCatalogue(): readonly InfrastructureDesignBase[] {
  const list: InfrastructureDesignBase[] = [];

  for (const arch of ARCHITECTURE_WAYS) {
    const k = arch.planKind.toLowerCase();
    const tags: string[] = [
      'water-well',
      'water-intake',
      'water-dam',
      'water-tower',
      'water-pump',
      'waste-clean',
      'waste-tip',
      'heat-source',
      'heat-store',
      'power-mill',
      'power-station',
      'power-substation',
      'fuel-wood',
      'fuel-refinery',
      'msg-post',
      'msg-beacon',
      'way-yard',
      'way-station',
      'way-harbour',
      'way-airfield',
      'wall-bastion',
      'keep-store',
      'keep-archive',
      'keep-clinic',
      'keep-school',
      'keep-watch',
    ];
    if (k.includes('hall') || k.includes('tower')) tags.push('wall-dome', 'way-pad');
    list.push({
      id: `architecture:${arch.id}`,
      sourceFamily: 'architecture',
      summary: `${arch.title} (${arch.wallName}, ${arch.roofForm})`,
      capabilityTags: tags,
      medium: 'air',
      minTechRatio: Math.min(1, Math.max(0, arch.craft)),
      otherSocietyOnly: false,
    });
  }

  const instRecords = (instrumentsIndexRaw as { readonly records: readonly RawIndexRecord[] }).records;
  for (const inst of instRecords) {
    const inSpace = (inst.group ?? '').includes('satellites') || (inst.group ?? '').includes('beyond') || (inst.group ?? '').includes('hundred');
    list.push({
      id: `instrument:${inst.id}`,
      sourceFamily: 'instrument',
      summary: inst.base,
      capabilityTags: inferInstrumentTags(inst),
      medium: inSpace ? 'space' : 'any',
      minTechRatio: inSpace ? 0.7 : 0.25,
      otherSocietyOnly: (inst.group ?? '').startsWith('by '),
    });
  }

  const spaceKinds = (baseKindsRaw as { readonly kinds: Readonly<Record<string, RawSpaceKind>> }).kinds;
  for (const [id, spec] of Object.entries(spaceKinds)) {
    list.push({
      id: `space-base:${id}`,
      sourceFamily: 'space-base',
      summary: spec.base,
      capabilityTags: inferSpaceBaseTags(id, spec),
      medium: 'space',
      minTechRatio: spec.stuff === 'near' ? 0.8 : 0.65,
      otherSocietyOnly: false,
    });
  }

  const craftRecords = (craftIndexRaw as { readonly records?: readonly RawIndexRecord[] }).records ?? [];
  for (const craft of craftRecords) {
    list.push({
      id: `craft:${craft.id}`,
      sourceFamily: 'craft',
      summary: craft.base,
      capabilityTags: ['way-pad', 'way-airfield', 'way-spaceyard', 'fuel-depot'],
      medium: 'space',
      minTechRatio: 0.65,
      otherSocietyOnly: false,
    });
  }

  const alienRecords = Object.values(alienTechRaw as Readonly<Record<string, RawAlienMachine>>);
  for (const machine of alienRecords) {
    const waterBound = machine.what.toLowerCase().includes('sea') || machine.what.toLowerCase().includes('reef');
    list.push({
      id: `alien-machine:${machine.id}`,
      sourceFamily: 'alien-machine',
      summary: machine.what,
      capabilityTags: inferAlienTags(machine),
      medium: waterBound ? 'water' : 'any',
      minTechRatio: Math.min(1, ((machine.level ?? 1) - 1) * 0.3),
      otherSocietyOnly: true,
    });
  }

  return list.sort((a, b) => a.id.localeCompare(b.id));
}

export const INFRASTRUCTURE_DESIGN_BASES: readonly InfrastructureDesignBase[] = buildDesignBaseCatalogue();

export function matchDesignBaseForWork(
  capabilityTag: string,
  people: PeopleBaseRecord,
  techLevel: Ratio,
  inSpace: boolean,
  temperatureK: Kelvin,
  seed: number,
): string {
  const medium = inSpace ? 'space' : people.environment.medium;
  const allowOther = people.family === 'other';
  let bestId = INFRASTRUCTURE_DESIGN_BASES[0]!.id;
  let bestScore = -Infinity;

  for (let i = 0; i < INFRASTRUCTURE_DESIGN_BASES.length; i++) {
    const candidate = INFRASTRUCTURE_DESIGN_BASES[i]!;
    if (candidate.otherSocietyOnly && !allowOther) continue;
    if (!candidate.capabilityTags.includes(capabilityTag)) continue;
    if (inSpace && candidate.medium !== 'space' && candidate.medium !== 'any') continue;
    if (!inSpace && candidate.medium === 'space') continue;

    const mediumBonus = candidate.medium === medium ? 1.2 : candidate.medium === 'any' ? 0.6 : -0.8;
    const familyBonus = allowOther && candidate.otherSocietyOnly ? 0.95 : 0.25;
    const techFit = 1 - Math.abs(candidate.minTechRatio - techLevel);
    const coldBonus = temperatureK < 275 && candidate.summary.toLowerCase().includes('cold') ? 0.3 : 0;
    const jitter = 0.14 * draw(seed, 'infra.base.pick', i);
    const score = mediumBonus + familyBonus + techFit + coldBonus + jitter;
    if (score > bestScore) {
      bestScore = score;
      bestId = candidate.id;
    }
  }

  return bestId;
}
