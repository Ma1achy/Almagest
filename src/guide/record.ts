import type { Name } from '../universe/census/chance';

export const LAYERS = ['universe', 'system', 'world', 'life', 'people'] as const;
export type Layer = typeof LAYERS[number];

export const READINGS = ['plain', 'near', 'scale', 'night', 'motion', 'moment', 'infrared', 'ultraviolet', 'xray', 'radio', 'sound', 'measure'] as const;
export type Reading = typeof READINGS[number];

export type Value = number | string;
export interface Fact {
    key: string;
    v: Readonly<Record<string, Value>>;
    odd: number;
    needs: Reading;
    why?: { key: string; v: Readonly<Record<string, Value>> };
}
export interface Rule {
    across: number;
  point?: boolean;
    bands?: readonly string[];
    doing?: string;
    proof?: readonly Reading[];
}
export interface Line { text: string; needs?: Reading; voice?: string;   source?: string }
export interface Page {
    id: string;
  layer: Layer;
    kind: string;
    group: string;
  name: string;   own?: string;
    truth: 'known' | 'made';
  facts: readonly Fact[];
    lines?: readonly Line[];
  rule: Rule;
    moment?: { doing: string; say: string };
    hides?: true;
    hints?: readonly string[];
  /** Metres across, when it can serve as a scale for others. */ size?: number;
  seed: Name;
}
export interface Guide {
  id: string; layer: Layer; title: string;
    parent?: { guide: string; page: string };
    version: number;
  seed: Name; pages: readonly Page[];
}
export const VERSION = 1;
export const fact = (key: string, v: Record<string, Value> = {}, odd = 0, needs: Reading = 'plain', why?: Fact['why']): Fact => ({ key, v, odd: Math.min(1, Math.max(0, odd)), needs, ...(why && { why }) });

export function faults(g: Guide): string[] {
  const out: string[] = [], ids = new Set<string>(), names = new Set<string>();
  for (const p of g.pages) {
    const bad = (s: string) => out.push(`${p.id}: ${s}`);
    if (ids.has(p.id)) bad('two pages with one id'); ids.add(p.id);
    if (names.has(p.name)) bad(`two pages named ${p.name}`); names.add(p.name);
    if (p.layer !== g.layer) bad('page of another layer');
    if (p.truth === 'known' && p.lines?.some(l => !l.source)) bad('a real thing without a source');
    if (!p.facts.length && !p.lines?.length) bad('nothing to say');
    if (!p.facts.some(f => f.needs === 'plain') && !p.lines?.some(l => (l.needs ?? 'plain') === 'plain')) bad('nothing to say after the first picture');
    if (p.hides && (p.hints?.length || !p.rule.proof?.length)) bad('a thing that hides has a hint, or opens without proof');
    for (const f of p.facts) for (const v of Object.values(f.v)) if (typeof v === 'number' && !Number.isFinite(v)) bad(`fact ${f.key} is not a number`);
    if (!(p.rule.across >= 0 && p.rule.across < 1)) bad('a rule nobody can meet');
  }
  return out;
}
