import kindRows from './kinds.tsv?raw';
import needRows from './needs.tsv?raw';
import { broken } from '../../../../core/result';

export interface Span { readonly at: number; readonly wide: number }
export interface FungusKind {
  readonly name: string;
  readonly on: 'soil' | 'wood';
  readonly eats: 'partner' | 'litter' | 'wood' | 'killer';
  readonly hosts: readonly string[];
  readonly rot: Span | null;
  readonly throughBark: boolean;
  readonly warmC: Span;
  readonly needsChill: boolean;
  readonly wetLeast: number;
  readonly stand: 'ring' | 'troop' | 'tuft' | 'shelf' | 'few';
  readonly gapMm: number;
  readonly many: number;
  readonly crawlMmYr: number;
  readonly lastsDays: number;
  readonly ph: Span;
  readonly moisture: Span;
  readonly light: Span;
  readonly coldC: number;
}

const rows = (text: string): string[][] => text.split('\n').filter(line => line && !line.startsWith('#') && !line.startsWith('name\t')).map(line => line.split('\t'));
const span = (word: string): Span => {
  const [at, wide] = word.split(':').map(Number);
  return at === undefined || wide === undefined || !Number.isFinite(at + wide) ? broken(`A fungus row holds value:width, got ${word}`) : { at, wide };
};
const niches = new Map(rows(kindRows).map(w => [w[0]!, w]));

export const FUNGUS_KINDS: readonly FungusKind[] = rows(needRows).map(w => {
  const n = niches.get(w[0]!) ?? broken(`${w[0]} is in needs.tsv and not in kinds.tsv`);
  return {
    name: w[0]!, on: n[2] as FungusKind['on'], eats: w[1] as FungusKind['eats'], hosts: w[2]!.split(','),
    rot: w[3] === '-' ? null : span(w[3]!), throughBark: w[4] === '1', warmC: span(w[5]!), needsChill: w[6] === '1', wetLeast: Number(w[7]),
    stand: w[8] as FungusKind['stand'], gapMm: Number(w[9]), many: Number(w[10]), crawlMmYr: Number(w[11]), lastsDays: Number(w[12]),
    ph: span(n[6]!), moisture: span(n[5]!), light: span(n[4]!), coldC: Number(n[9]),
  };
});

export const fungusKind = (name: string): FungusKind | undefined => FUNGUS_KINDS.find(k => k.name === name);
