/**
 * What a page of the guide is made from. One shape for a red dwarf, a moon, a waterfall, a grazer and a bridge, designed or generated.
 * A page holds facts, never sentences: `text/` turns facts into words, and may say nothing that is not a fact here.
 * Docs: docs/field-guide.md.
 */
import type { Name } from '../photometric/census/chance';

/** From the widest to the closest. A page knows its parent, and so does a guide. */
export const LAYERS = ['universe', 'system', 'world', 'life', 'people'] as const;
export type Layer = typeof LAYERS[number];

/** What a picture can teach beyond the first one. The numbers are stored: add at the end. */
export const READINGS = ['plain', 'near', 'scale', 'night', 'motion', 'moment', 'infrared', 'ultraviolet', 'xray', 'radio', 'sound', 'measure'] as const;
export type Reading = typeof READINGS[number];

export type Value = number | string;
/** One thing that is so. */
export interface Fact {
  /** Which kind of fact: the bank of words has shapes for it. */ key: string;
  /** What the words may use, already in SI or as plain words. */ v: Readonly<Record<string, Value>>;
  /** 0: like all its kind; 1: hardly ever seen. */ odd: number;
  /** What a picture must have shown before this is known. */ needs: Reading;
  /** The cause, when the record holds one: a key of the bank's causes and its values. */ why?: { key: string; v: Readonly<Record<string, Value>> };
}
/** What must be in the picture for the page to open; see seen.ts. */
export interface Rule {
  /** Least size across, as a share of the picture's height. A `point` is judged by its light instead. */ across: number;
  point?: boolean;
  /** Bands in which it can be told for what it is; none given: any. */ bands?: readonly string[];
  /** It counts only while doing this (a transit, a flare). */ doing?: string;
  /** For things that hide: one of these must be shown too, or the picture says nothing at all. */ proof?: readonly Reading[];
}
export interface Line { text: string; needs?: Reading; voice?: string; /** For real things: where it is known from. */ source?: string }
export interface Page {
  /** The thing's address, or `u/kind` for the universe. Never changes with the words or the order of pages. */ id: string;
  layer: Layer;
  /** What it is, in one or two words: 'moon', 'waterfall', 'grazer'. */ kind: string;
  /** Group inside the guide, for its contents page. */ group: string;
  name: string; /** What its own people say. */ own?: string;
  /** `known`: real science, with sources. `made`: true in this universe only. */ truth: 'known' | 'made';
  facts: readonly Fact[];
  /** Sentences written by hand: all of a real kind, or a designer's for a designed thing. */ lines?: readonly Line[];
  rule: Rule;
  /** The one doing that earns the reading `moment`. */ moment?: { doing: string; say: string };
  /** Hides from sight: until it is found the guide holds no empty page, no hint and no count for it. */ hides?: true;
  /** What an empty page may give away, from the least to the most. */ hints?: readonly string[];
  /** Metres across, when it can serve as a scale for others. */ size?: number;
  seed: Name;
}
export interface Guide {
  id: string; layer: Layer; title: string;
  /** Guide this one lies in, and the page there that it opens from. */ parent?: { guide: string; page: string };
  /** Version of the rules that made the records; finds are matched by page id, not by this. */ version: number;
  seed: Name; pages: readonly Page[];
}
export const VERSION = 1;
export const fact = (key: string, v: Record<string, Value> = {}, odd = 0, needs: Reading = 'plain', why?: Fact['why']): Fact => ({ key, v, odd: Math.min(1, Math.max(0, odd)), needs, ...(why && { why }) });

/** What is wrong with a guide; empty when it holds together. Designed guides go through the same check as generated ones. */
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
