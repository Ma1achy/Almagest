/** Five systems as cloud/field-guide (7c9f39f47) had them, with the words its peoples spoke and fingerprints of every record and every page of text it made from them. */
import { createHash } from 'node:crypto';
import { guidesOf } from '../../../src/guide/arrive';
import type { SystemInput } from '../../../src/guide/layers/system';
import { universeGuide } from '../../../src/guide/layers/universe';
import type { Guide } from '../../../src/guide/record';
import { VOICES, writer, type VoiceId } from '../../../src/guide/text/maker';
import was from './before.json';

export const hash = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
export const voices = Object.keys(VOICES) as VoiceId[], text = (g: Guide, v: VoiceId) => { const w = writer(g, v); return g.pages.map(p => w.page(p.id)); };
/** The guides of each system again, and what they were. */
export const make = () => was.systems.map(s => {
  const words = s.words as unknown as Record<string, Record<number, string | null>>, guides = [...guidesOf(s.input as unknown as SystemInput, { people: w => ({ word: i => words[JSON.stringify(w.name)]?.[i] ?? null }) })];
  return { guides, was: { pages: s.pages, record: s.record, text: s.text }, is: { pages: guides.reduce((n, g) => n + g.pages.length, 0), record: hash(guides), text: hash(voices.map(v => guides.map(g => text(g, v)))) } };
});
export const universe = () => { const g = universeGuide(), w = writer(g); return { was: was.universe, is: { pages: g.pages.length, record: hash(g), text: hash(g.pages.map(p => w.page(p.id))) } }; };
