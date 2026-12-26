/** What the makers of the alien seas say of each of their places, into src/makers/alien-seas/places.json: node with a loader of TypeScript, `tools/alien-seas/places.ts FILE`. */
import { readFileSync, writeFileSync } from 'node:fs';

const NAMES = ['shallows', 'stalks', 'rafts', 'twilight', 'cave', 'brine', 'vents', 'giant', 'dark', 'ice', 'soda', 'purple', 'gaze', 'hoops', 'window', 'climb', 'climb-dusk', 'climb-midnight', 'skin', 'skin-red', 'line', 'study-bodies', 'study-sheet', 'study-walk', 'study-grow'];
const ALL = ['eaves', 'keel', 'keel-night', 'alone', 'calm', 'dawn', 'rise', 'break', 'fall', 'quarry', 'drowned', 'roof', 'icefront', 'bench', 'rains', 'dusk', 'still'];
interface Core { memory: WebAssembly.Memory; room(n: number): number; at(): number; sea_facts(n: number): number; all_sea_facts(n: number): number }
const file = new URL('../../src/makers/alien-seas/alien-seas.wasm', import.meta.url), c = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(file))).exports as unknown as Core;
/** Seven figures: what 32 bits hold. */
const short = (v: unknown): unknown => typeof v === 'number' ? +v.toPrecision(7) : Array.isArray(v) ? v.map(short) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, short(x)])) : v;
export const factsOf = (name: string, all = false): unknown => { const b = new TextEncoder().encode(name), to = c.room(b.length); new Uint8Array(c.memory.buffer, to, b.length).set(b); const n = all ? c.all_sea_facts(b.length) : c.sea_facts(b.length); return short(JSON.parse(new TextDecoder().decode(new Uint8Array(c.memory.buffer, c.at(), n)))); };
const [out] = process.argv.slice(2); if (out?.endsWith('places.json')) writeFileSync(out, `{\n${[...NAMES.map(n => [n, factsOf(n)] as const), ...ALL.map(n => [`all-sea-${n}`, factsOf(n, true)] as const)].map(([n, f]) => `${JSON.stringify(n)}:${JSON.stringify(f)}`).join(',\n')}\n}\n`);
