import { failed, succeeded, type Result } from '../../../../core/result';
import type { SoundEventKind } from '../events';
import type { LawId } from '../laws';
import type { BodyShape, Numbers } from '../making';
import { FRICTION_SOUND_SHARE } from '../wave/power';
import { drawFour } from '../time';

export interface Range { readonly optional?: true; readonly value: number; readonly min: number; readonly max: number; readonly unit: string }
export type FollowsCause = { readonly cause: string } & ({ readonly at: number; readonly power: number } | { readonly times: number });

export interface SoundPart {
  readonly name: string;
  readonly law: LawId;
  readonly on?: SoundEventKind;
  readonly pulse?: string;
  readonly shape?: BodyShape;
  readonly struck?: string;
  readonly striker?: string;
  readonly numbers: Numbers;
  readonly follows?: Readonly<Record<string, FollowsCause>>;
  readonly ranges?: Readonly<Record<string, { readonly min: number; readonly max: number; readonly unit: string }>>;
}
export interface SoundRecord {
  readonly id: string;
  readonly kind: 'weather' | 'craft' | 'animals' | 'voices' | 'world' | 'instrument';
  readonly summary: string;
  readonly medium: string;
  readonly heardAtM: number | { readonly cause: string };
  readonly insideHull?: true;
  readonly stuffs?: Readonly<Record<string, string>>;
  readonly causes: Readonly<Record<string, Range>>;
  readonly parts: readonly SoundPart[];
  readonly source: string;
}

export interface NoSuchCause { readonly kind: 'no-such-cause'; readonly record: string; readonly cause: string; readonly has: readonly string[] }
export interface OutsideRange { readonly kind: 'cause-outside-range'; readonly record: string; readonly cause: string; readonly value: number; readonly min: number; readonly max: number }

export function causesOf(record: SoundRecord, given: Numbers): Result<Numbers, NoSuchCause | OutsideRange> {
  for (const [cause, value] of Object.entries(given)) {
    const range = record.causes[cause];
    if (!range) return failed({ kind: 'no-such-cause', record: record.id, cause, has: Object.keys(record.causes) });
    if (!(value >= range.min && value <= range.max)) return failed({ kind: 'cause-outside-range', record: record.id, cause, value, min: range.min, max: range.max });
  }
  return succeeded({ ...Object.fromEntries(Object.entries(record.causes).filter(([, range]) => !range.optional).map(([cause, range]) => [cause, range.value])), ...given });
}
export function numbersOf(part: SoundPart, causes: Numbers): Numbers {
  const followed = Object.entries(part.follows ?? {}).filter(([, f]) => causes[f.cause] !== undefined).map(([name, f]) => [name, 'times' in f ? causes[f.cause]! * f.times : part.numbers[name]! * (causes[f.cause]! / f.at) ** f.power]);
  return { ...part.numbers, ...Object.fromEntries(followed) as Numbers };
}

const within = (value: number, min: number, max: number, amount: number, draw: number) => value + amount * (draw < 0.5 ? (1 - 2 * draw) * (min - value) : (2 * draw - 1) * (max - value));
export function varyRecord(record: SoundRecord, seed: number, amount: number, id: string): SoundRecord {
  let drawn = 0n;
  const next = () => drawFour(seed, 'sound.vary', drawn++)[0];
  const causes = Object.fromEntries(Object.entries(record.causes).map(([name, r]) => [name, { ...r, value: within(r.value, r.min, r.max, amount, next()) }]));
  const parts = record.parts.map(part => ({ ...part, numbers: { ...part.numbers, ...Object.fromEntries(Object.entries(part.ranges ?? {}).map(([name, r]) => [name, within(part.numbers[name]!, r.min, r.max, amount, next())])) } }));
  return { ...record, id, causes, parts };
}

// source: p goes as the root of a share of power and of thrust (NASA SP-8072), and as the lift of wings and the speed of a blow themselves.
const LOUDNESS = [['soundShare', 0.5], ['loudPa', 1], ['liftKg', 1], ['thrustN', 0.5], ['speedMs', 1]] as const;
const between = (a: number, b: number, t: number) => a > 0 && b > 0 ? a * (b / a) ** t : a + (b - a) * t;
const meet = (a: Numbers, b: Numbers, t: number): Numbers => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map(name => [name, between(a[name] ?? b[name]!, b[name] ?? a[name]!, t)]));
const alike = (a: SoundPart, b: SoundPart) => a.name === b.name && a.law === b.law && a.shape === b.shape && a.struck === b.struck && a.striker === b.striker;
function softer(part: SoundPart, share: number): SoundPart {
  const rubs = part.law === 'rub' || part.law === 'roll', numbers = rubs ? { soundShare: FRICTION_SOUND_SHARE, ...part.numbers } : part.numbers;
  const loudness = LOUDNESS.find(([name]) => numbers[name] !== undefined);
  if (!loudness) return part;
  const [name, power] = loudness;
  return { ...part, numbers: { ...numbers, [name]: numbers[name]! * share ** (0.5 / power) } };
}
export interface NothingShared { readonly kind: 'no-way-between'; readonly from: string; readonly to: string; readonly why: string }
export function blendRecords(a: SoundRecord, b: SoundRecord, share: number, id: string): Result<SoundRecord, NothingShared> {
  if (a.medium !== b.medium || a.insideHull !== b.insideHull || typeof a.heardAtM !== 'number' || typeof b.heardAtM !== 'number') return failed({ kind: 'no-way-between', from: a.id, to: b.id, why: 'they are heard in different places' });
  const clash = Object.keys(a.stuffs ?? {}).find(slot => b.stuffs?.[slot] !== undefined && b.stuffs[slot] !== a.stuffs![slot]);
  if (clash) return failed({ kind: 'no-way-between', from: a.id, to: b.id, why: `their ${clash} is of another material` });
  const near = share < 0.5 ? a : b, taken = new Set<SoundPart>();
  const parts = a.parts.flatMap(part => {
    const other = b.parts.find(x => alike(part, x));
    if (!other) return share < 1 ? [softer(part, 1 - share)] : [];
    taken.add(other);
    return [{ ...(share < 0.5 ? part : other), numbers: meet(part.numbers, other.numbers, share) }];
  });
  if (share > 0) parts.push(...b.parts.filter(part => !taken.has(part)).map(part => softer(part, share)));
  const causes = { ...a.causes, ...b.causes };
  for (const name of Object.keys(a.causes)) {
    const p = a.causes[name]!, q = b.causes[name];
    if (q) causes[name] = { value: between(p.value, q.value, share), min: Math.min(p.min, q.min), max: Math.max(p.max, q.max), unit: p.unit };
  }
  return succeeded({ ...near, id, summary: `Between ${a.id} and ${b.id}`, heardAtM: between(a.heardAtM, b.heardAtM, share), stuffs: { ...a.stuffs, ...b.stuffs }, causes, parts, source: `${a.source} ${b.source}` });
}
