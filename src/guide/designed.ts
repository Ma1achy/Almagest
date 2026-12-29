/**
 * A guide written by hand: the same record as a generated one, as plain JSON. Facts go through the same bank of words; `lines` are the designer's own
 * sentences and stand first. What is left out is filled in: seed from the id, the usual rule and truth 'made'. Throws with every fault it finds.
 */
import type { Name } from '../photometric/census/chance';
import { faults, LAYERS, READINGS, VERSION, type Fact, type Guide, type Layer, type Line, type Page, type Rule } from './record';
import { BANK } from './text/bank';

export interface DesignedPage { id: string; kind: string; group: string; name: string; own?: string; facts?: (Pick<Fact, 'key'> & Partial<Fact>)[]; lines?: Line[]; rule?: Partial<Rule>; moment?: Page['moment']; hides?: boolean; hints?: string[]; size?: number }
export interface Designed { v: 1; id: string; layer: Layer; title: string; /** What it is a good base for, as in every index of records. */ base: string; parent?: Guide['parent']; pages: DesignedPage[] }
/** Two words from an id, the same everywhere. */
export function nameOf(id: string): Name { let a = 0x811c9dc5, b = 0x9e3779b9; for (const c of id) { a = Math.imul(a ^ c.codePointAt(0)!, 0x01000193); b = Math.imul(b ^ a ^ b >>> 13, 0x85ebca6b); } return { hi: a >>> 0, lo: (b ^ b >>> 16) >>> 0 }; }
export function designed(d: Designed): Guide {
  const wrong: string[] = []; if (d.v !== 1) wrong.push('another version'); if (!LAYERS.includes(d.layer)) wrong.push(`no layer ${d.layer}`);
  const pages = d.pages.map((p): Page => {
    for (const f of p.facts ?? []) if (!BANK[f.key]) wrong.push(`${p.id}: no words for ${f.key}`); for (const r of [...(p.facts ?? []).map(f => f.needs), ...(p.lines ?? []).map(l => l.needs)]) if (r && !READINGS.includes(r)) wrong.push(`${p.id}: no reading ${r}`);
    return { id: `${d.id}/${p.id}`, layer: d.layer, kind: p.kind, group: p.group, name: p.name, ...(p.own && { own: p.own }), truth: 'made', facts: (p.facts ?? []).map(f => ({ v: {}, odd: 0.5, needs: 'plain', ...f })), ...(p.lines && { lines: p.lines }), rule: { across: 0.06, ...p.rule }, ...(p.moment && { moment: p.moment }), ...(p.hides && { hides: true as const }), ...(p.hints && { hints: p.hints }), ...(p.size && { size: p.size }), seed: nameOf(`${d.id}/${p.id}`) };
  });
  const g: Guide = { id: d.id, layer: d.layer, title: d.title, ...(d.parent && { parent: d.parent }), version: VERSION, seed: nameOf(d.id), pages };
  wrong.push(...faults(g)); if (wrong.length) throw new TypeError(wrong.join('\n')); return g;
}
