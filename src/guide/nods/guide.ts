/** Pages of the field guide for the small finds. They hide: no empty page and no hint, until a picture was taken there. Then the page has its dry sentence and whom the find greets. */
import { VERSION, type Guide, type Page } from '../record';
import { nameOf } from '../designed';
import { PICTURES } from '../../makers/made/pictures';
import { credited } from './credits';
import { all } from './rule';

const LITTLE: readonly (readonly [id: string, name: string, text: string])[] = [
  ['little', 'The little system', 'Seven worlds and nine moons, all within reach of people who cannot say how they reached them.'],
  ['green', 'The engineers', 'Small, green and sure of themselves. The plan was upside down.'],
];
const pageOf = (id: string, kind: string, name: string, text: string, size?: number): Page => ({ id: `nods/${id}`, layer: 'people', kind, group: 'Small finds', name, truth: 'made', facts: [], lines: [{ text, source: credited(id) }], rule: { across: 0, proof: ['plain'] }, hides: true, ...size && { size }, seed: nameOf(`nods/${id}`) });
/** Which find a made picture shows, by its name in src/makers/made/pictures.ts. */
export function findOf(picture: string): string | null { const line = PICTURES.find(p => p[0] === picture)?.[1].split(' '); return !line ? null : line[0] === 'finds' ? line[1]! : line[0] === 'little' || line[0] === 'green' ? line[0] : null; }
let made: Guide | null = null;
export function nodsGuide(): Guide {
  if (made) return made;
  const drawn = new Set(PICTURES.map(p => findOf(p[0])));
  return made = { id: 'nods', layer: 'people', title: 'Small finds', version: VERSION, seed: nameOf('nods'), pages: [...all().filter(n => drawn.has(n.id)).map(n => pageOf(n.id, 'find', n.name, n.guide, n.size_m)), ...LITTLE.map(([id, name, text]) => pageOf(id, 'people', name, text))] };
}
