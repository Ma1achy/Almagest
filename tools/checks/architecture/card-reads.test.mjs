import { expect, it } from 'vitest';
import { cardReads } from './card-reads.mjs';

const giver = ['giver/plug', "export default { id: 'giver', gives: { stars: { open: async () => 1 }, tree: { open: async () => 1 }, light: { open: async () => 1 } } } satisfies Plug;"];
const resolved = (files, from, spec) => { const to = new URL(spec + '.ts', 'file:///' + from).pathname.slice(1); return files.has(to) ? to : undefined; };
const of = (...files) => cardReads(new Map([giver, ...files].map(([name, text]) => ['src/a/' + name + '.ts', text])), resolved).map(({ file, line, what }) => `${file}:${line} ${what}`);
const addressed = ['addressed', 'export async function atPlace(take, name, place) { return (await take(name)).value.of(place); }'];

it('finds a face that shared code asks for and one of two cards does not name', () => {
  const plan = ['plan', "import { atPlace } from './addressed';\nasync function starAt(take) { return atPlace(take, 'stars', {}); }\nexport async function plan(take, order) {\n  return starAt(take);\n}"];
  const route = ['route/plug', "export default { id: 'route', reads: ['stars'], verbs: [{ name: 'route', answer: async ask => (await import('../verb')).verb(ask) }] } satisfies Plug;"];
  const verb = ['verb', "import { plan } from './plan';\nexport async function verb({ take, args }) { return plan(take, args); }"];
  const map = ['map/plug', "export default { id: 'map', reads: ['stars', 'tree'], gives: { map: { from: ['tree'], open: async take => (await import('../face')).mapFace(take) } } } satisfies Plug;"];
  const face = ['face', "import { plan } from './plan';\nexport function mapFace(take) { return { of: async () => { const tree = await take('tree'); return { route: order => plan(take, order), tree }; } }; }"];
  expect(of(addressed, plan, route, verb, map, face)).toEqual(['src/a/plan.ts:2 is asked for stars by map for map, whose card does not name it']);
});

it('follows a hand, a host, a maker that keeps its take, and code that is loaded in either way', () => {
  const card = ['seas/plug', "export default { id: 'seas', reads: ['tree'], jobs: async takeFor => (await import('../work')).work(takeFor), world: { open: host => import('../world').then(({ open }) => open(host)) } } satisfies Plug;"];
  const work = ['work', "export const work = takeFor => ({ run: async ({ universe }) => { const take = takeFor(universe); return take('light'); } });"];
  const world = ['world', "class Maker {\n  constructor(take) { this.take = take; }\n  make() { return this.take('stars'); }\n}\nexport async function open(host) { await host.take('tree'); return new Maker(host.take); }"];
  expect(of(card, work, world)).toEqual(['src/a/work.ts:1 is asked for light by seas, whose card does not name it', 'src/a/world.ts:3 is asked for stars by seas, whose card does not name it']);
});

it('leaves a verb that reads all, a word that is no face, and a take of another card', () => {
  const card = ['all/plug', "export default { id: 'all', verbs: [{ name: 'all', readsAll: true, answer: ask => ask.take('stars') }, { name: 'one', answer: async ask => (await import('../other')).other(ask) }] } satisfies Plug;"];
  const other = ['other', "export function other({ take, universe }) { take('hands'); const theirs = facesOfCard('surface', universe); return theirs('light'); }"];
  expect(of(card, other)).toEqual([]);
});
