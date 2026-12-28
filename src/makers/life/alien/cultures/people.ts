// source: cloud/studio-peoples 5d73eeda0 studio-peoples/people.ts
import { broken } from '../../../../core/result';
import RECORDS from './records.json';
import { type People, faults as shared, people as base } from '../town-plans/people.ts';
import type { Look } from './make.ts';
export const VERSION = 1;
export const ASKED = ['idea', 'body', 'senses', 'needs', 'fears', 'beauty', 'together', 'quarrel', 'memory', 'dead', 'streets', 'fields', 'boats', 'sky', 'leaves', 'orbit', 'door'] as const;
export type Tale = Record<(typeof ASKED)[number], string>;
type UnitShare = number;
type Degrees = number;
export interface Tongue { round: UnitShare; rise: number; taper: UnitShare; lean: Degrees; closed: UnitShare; heavy: UnitShare; even: UnitShare; beat: number; nest: number; rough: UnitShare; accent: UnitShare; colours: { name: string; refl: [number, number, number]; why: string }[]; lamp: { K: number; high: number; each: number; why: string } }
export interface Studio { v: number; id: string; name: string;   base: string; seed: number; scale: 'families' | 'towns' | 'planet' | 'system' | 'stars'; state: 'living' | 'fading' | 'gone' | 'asleep' | 'guests' | 'waiting'; human: boolean; honesty: 'ordinary' | 'plausible' | 'speculative' | 'invented';   broken?: string; world: { name: string; from: string; g: number; T: number; air: string; light: string; needs: string }; tale: Tale; tongue: Tongue;   numbers?: { like: string; set: Record<string, unknown> }; look?: Pick<Look, 'stuff' | 'place'>; round: 1 | 2 | 3 }
export function people(id: string): Studio {
  if (!Object.hasOwn(RECORDS, id)) broken(`no studio people ${id}`);
  return structuredClone(RECORDS[id as keyof typeof RECORDS]) as Studio;
}
export const all = (): Studio[] => Object.keys(RECORDS).map(people);
const lay = (a: unknown, b: unknown): unknown => b && typeof b === 'object' && !Array.isArray(b) && a && typeof a === 'object' ? { ...a, ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, lay((a as Record<string, unknown>)[k], v)])) } : b;
export const settled = (s: Studio): People | null => s.numbers ? { ...(lay(base(s.numbers.like), s.numbers.set) as People), id: s.id, base: s.base, seed: s.seed } : null;
export function faults(s: Studio): string[] { const e: string[] = []; if (s.v !== VERSION) e.push('version'); for (const k of ASKED) if (!s.tale[k] || s.tale[k].length < 12) e.push(`tale.${k} is missing`); const t = s.tongue; for (const k of ['round', 'closed', 'heavy', 'even', 'rough', 'accent'] as const) if (!(t[k] >= 0 && t[k] <= 1)) e.push(`tongue.${k} = ${t[k]}`); if (!(t.rise >= 0.02 && t.rise <= 4000)) e.push(`tongue.rise = ${t.rise}`); if (!t.colours.length) e.push('no colours'); for (const c of t.colours) if (c.refl.some(x => x < 0 || x > 0.95) || !c.why) e.push(`colour ${c.name}`); if (s.honesty === 'invented' && !s.broken) e.push('invented, but does not say what'); const p = settled(s); if (p) for (const f of shared(p)) e.push('settlements: ' + f); return e; }
