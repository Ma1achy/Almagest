import { failed, succeeded, type Result } from '../../../../core/result';
import { elapsedGyr } from '../../../../universe/time/now';
import { branchAt, livingAt } from './branch';
import { knockOn } from './knockon';
import { worldOfBody } from './planet/from-body';
import { seededAtlas } from './planet/places';
import type { LineageFault, LineageWorld, WorldChange } from './planet/setting';
import type { StarSystem } from '../../../../universe/systems/record';
import type { Moment } from '../../../../universe/time/clock';
import { usualWorld } from './planet/world';

export interface Asked {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly moment: Moment;
  readonly system?: StarSystem;
}
type VerbFault = LineageFault | { readonly kind: 'usage'; readonly say: string };

const usage = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say } as const);

function worldAsked(ask: Asked): Result<LineageWorld, VerbFault> {
  if (!ask.flags.kind) return succeeded(usualWorld(ask.seed));
  const system = ask.system, body = system?.bodies.find(b => b.id === ask.flags.kind);
  if (!system || !body) return usage('Visit a star and give one of its bodies with --kind');
  return worldOfBody(system, body, system.spec.age + elapsedGyr(ask.moment));
}

function changesAsked(ask: Asked, ageGyr: number): WorldChange[] {
  const { flags } = ask, sinceGyr = Number(flags.since ?? ageGyr - 0.1), out: WorldChange[] = [];
  if (flags.light !== undefined) out.push({ kind: 'light', factor: Number(flags.light), sinceGyr });
  if (flags.water !== undefined) out.push({ kind: 'water', seaShare: Number(flags.water), sinceGyr });
  if (flags.greenhouse !== undefined) out.push({ kind: 'air', greenhouseK: Number(flags.greenhouse), sinceGyr });
  if (flags.without !== undefined) out.push({ kind: 'extinct', lineage: flags.without, sinceGyr });
  return out;
}

export function lineageVerb(ask: Asked): Result<unknown, VerbFault> {
  const [action, ...rest] = ask.args, base = worldAsked(ask);
  if (!base.ok) return base;
  const age = Number((action === 'branch' ? rest[1] : rest[0]) ?? base.value.ageGyr);
  if (!(age >= 0 && age <= 14)) return usage('Give the age of the world in billions of years');
  const changes = changesAsked(ask, age);
  if (changes.some(c => !Number.isFinite(c.sinceGyr) || 'factor' in c && !(c.factor > 0))) return usage('Give the changes as numbers');
  const atlas = seededAtlas(base.value.seed), world = { ...base.value, changes };
  if (action === 'living') {
    const { occupied, living } = livingAt(world, atlas, age);
    return succeeded({ ageGyr: age, climate: occupied.climate, living, ended: occupied.endings.slice(-12) });
  }
  if (action === 'branch') {
    const found = branchAt(world, atlas, rest[0]!, age);
    return found.ok ? succeeded(found.value) : found;
  }
  if (action === 'knock') {
    if (!changes.length) return usage('Give a change: --light, --water, --greenhouse or --without');
    return succeeded({ ageGyr: age, changes, steps: knockOn(base.value, world, atlas, age) });
  }
  return usage('Choose living, branch or knock');
}
