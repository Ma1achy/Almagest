// Writes the chip's side of the ground laws that are written in src/makers/land/terrain/patterns: the TypeScript is the one source.
//   node tools/build/law/write.mjs ID…     writes the law of each land named, or of all in LANDS
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tagging } from './tag.mjs';
import { Law, Unwritable, Writer, chip, isKnown, known } from './translate.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
export const OUT = 'src/makers/land/terrain/patterns/chip/';
export const INDEX = 'index.gen.json';
// the lands without standing rock and without soils of their own, whose sheets the chip can make: the numbers of patterns/place.ts, and the lines of the law in the colours of a screen, which are those of a sheet
export const SHEETS = 'sheet.gen.json';
// each land with a law of its own, and after it those that only another camera or another sun sets apart; inselbergs, kettle-moraine and tepui stay painted: the laws of the first two are longer than stages.test.ts lets a shader be, that of the last takes as long to compile as chrome.mjs allows
export const FAMILIES = {
  'spring-pool': [], 'spring-ground': ['spring-air', 'spring-mats'], 'star-dunes': [], 'w-europa-ridges': [],
  'stone-circles': [], 'terraces-white': ['terraces-close'], 'terraces-hot': [], 'slot-canyon': ['rock-slot-canyon'], tafoni: [], 'fairy-circles': [], 'salt-flat': [], 'desert-pavement': [], 'gypsum-dunes': [],
  'limestone-pavement': [], 'mud-volcanoes': [], 'column-coast': ['rock-causeway', 'rock-causeway-near', 'rock-causeway-over', 'rock-causeway-high'], 'chalk-coast': ['rock-sea-cliff'],
  'rock-granite': ['rock-granite-over', 'rock-granite-high', 'rock-granite-two-suns'], 'rock-sandstone': ['rock-sandstone-over'], 'rock-scree': [], 'rock-wet-dry': [],
  ...Object.fromEntries(['granite', 'basalt', 'sandstone', 'limestone', 'slate', 'chalk', 'red-soil', 'clay', 'salt', 'gravel', 'dune-sand', 'glacier-ice', 'snow', 'old-snow'].map(name => [`m-${name}-low`, [`m-${name}-high`]])),
};
export const LANDS = Object.keys(FAMILIES);
const siteOf = id => id.startsWith('rock-') ? id : 'kind-' + id;
export const indexed = () => JSON.stringify(Object.fromEntries(LANDS.flatMap(id => [id, ...FAMILIES[id]].map(one => [siteOf(one), id])).sort(([a], [b]) => a < b ? -1 : 1)), null, 1) + '\n';

const sight = {
  name: 'sight',
  setup(b) { b.onResolve({ filter: /light\/filters\/visible$/ }, ({ importer }) => importer.endsWith('law/sight.ts') ? undefined : { path: root + 'tools/build/law/sight.ts' }); },
};

/** The laws' own modules, running, with the source of each function they hold; their colours at the laws' three wavelengths, or as a screen shows them. */
const had = new Map();
export function opened(seen = 'laws') {
  if (!had.has(seen)) had.set(seen, open(seen));
  return had.get(seen);
}
async function open(seen) {
  const laws = globalThis.__laws = new Map();
  const { outputFiles } = await build({
    stdin: { contents: `
export * as lib from './src/makers/land/terrain/patterns/lib.ts';
export * as rocks from './src/makers/land/terrain/rock-look/blocks.ts';
export { LANDS as KINDS } from './src/makers/land/terrain/patterns/scenes.ts';
export { LANDS as ROCKS } from './src/makers/land/terrain/rock-look/scenes.ts';
export { blank, wetted } from './src/makers/land/terrain/patterns/tiles.ts';
export { finest, LIFT_M } from './src/makers/land/terrain/patterns/place.ts';`, resolveDir: root },
    bundle: true, write: false, format: 'esm', platform: 'node', plugins: seen === 'laws' ? [tagging, sight] : [tagging], logLevel: 'error', keepNames: true, loader: { '.wgsl': 'text' },
    banner: { js: 'const __laws = globalThis.__laws, __law = (law, id, scope) => { __laws.set(law, { id, scope }); return law; };' },
  });
  const modules = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
  return { ...modules, LANDS: { ...modules.KINDS, ...Object.fromEntries(Object.entries(modules.ROCKS).map(([id, land]) => ['rock-' + id, land])) }, laws };
}

export function sheets(laws, screen) {
  const out = {};
  for (const id of LANDS) {
    const lands = [id, ...FAMILIES[id]].map(one => [one, screen.LANDS[one].make()]);
    if (lands.some(([, land]) => land.solid || land.soils)) continue;
    const law = written(laws, id).split('\n'), seen = written(screen, id).split('\n');
    if (law.length !== seen.length) throw Error('The colours of ' + id + ' change more than its lines');
    out[id] = { liftM: lands[0][1].water ? screen.LIFT_M : 0, lines: Object.fromEntries(seen.flatMap((line, n) => line === law[n] ? [] : [[n, line]])),
      sites: Object.fromEntries(lands.map(([one, land]) => [siteOf(one), { finestM: screen.finest(land), steep: land.steep ?? 5, ...land.R && { radiusM: land.R } }])) };
  }
  return JSON.stringify(out, null, 1) + '\n';
}

const f = (w, args) => args.map(a => w.as(a, 'f')), i = (w, args) => args.map(a => w.as(a, 'i'));
// source: rock-look/solid/noise.wgsl, the same lattice, gradients and weights as patterns/lib.ts
const chips = {
  noise2D: (w, [x, y, s]) => chip(`rock_noise2(${f(w, [x, y])}, u32(${i(w, [s])}))`, 'f'),
  noise3D: (w, [x, y, z, s]) => chip(`rock_noise3(${f(w, [x, y, z])}, u32(${i(w, [s])}))`, 'f'),
  hash: (w, args) => { const [x, y, s] = i(w, args); return chip(`law_hash(${x}, ${y}, 0, ${s})`, 'i'); },
  hash3: (w, args) => chip(`law_hash(${i(w, args)})`, 'i'),
  bit: (w, [h, k]) => chip(`rock_bit(bitcast<u32>(${w.as(h, 'i')}), u32(${w.as(k, 'i')}))`, 'f'),
  sat: (w, [x]) => chip(`clamp(${f(w, [x])}, 0.0, 1.0)`, 'f'),
  mix: (w, args) => chip(`mix(${f(w, args).join(', ')})`, 'f'),
  smoothstep01: (w, args) => chip(`law_smooth(${f(w, args).join(', ')})`, 'f'),
  // the few ridges near a place are kept by the block it lies in; the chip goes through them all
  ridgesNear: (w, _, law) => known(w.law.laws.get(law).scope.EUR()),
  // shares of soils belong to the sheets alone
  cover: () => known(undefined),
  hollow: (w, args) => chip(`lawHollow(${f(w, args)})`, 'f'),
  rise: (w, args) => chip(`lawRise(${f(w, args)})`, 'f'),
};
const HELP = `fn law_hash(x: i32, y: i32, z: i32, s: i32) -> i32 { return bitcast<i32>(lattice_terrain(bitcast<u32>(x), bitcast<u32>(y), bitcast<u32>(z), bitcast<u32>(s))); }
fn law_smooth(from_: f32, to_: f32, x: f32) -> f32 { let t = clamp((x - from_) / (to_ - from_), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }`;

export const written = (modules, id) => `// Generated by tools/build/law/write.mjs from patterns/lands. Do not edit.\n${HELP}\nstruct LawMatter { sent: vec3f, heightM: f32, rough: f32, f0: f32, wet: f32, soft: f32, open: f32, lost: f32 }\n${chipLaw(modules, id)}\n`;

function chipLaw(modules, id) {
  const land = modules.LANDS[id].make(), { lib, rocks } = modules;
  const site = { x: 0, y: 0, z: 0, slope: 0, gx: 0, gy: 0, k: 1, fp: 1, at: 0, z0: 0, cut: 0, solid: false, up: 1, nx: 0, ny: 0, nz: 1, hollow() {}, rise() {} }, out = modules.blank();
  const samples = [lib.CELL_SAMPLE, lib.WAVE_SAMPLE, lib.STONE_SAMPLE, lib.PACK_SAMPLE, lib.BED_SAMPLE, rocks.CELL].filter(Boolean);
  const law = new Law(modules.laws, { chips, dropped: new Set([lib.COST]), writers: new Set(['cell2D', 'cell3D', 'hex', 'wave', 'stone', 'pack', 'bed', 'jointed', 'reset', 'fresh', 'mats']) });
  return law.write(own => {
    samples.forEach(sample => own.record(sample, 'sample'));
    // what a law keeps from one step to the next in an object of its module
    for (const { scope } of modules.laws.values()) for (const read of Object.values(scope)) {
      let held;
      try { held = read(); } catch (why) { if (!(why instanceof ReferenceError)) throw why; }
      if (held && typeof held === 'object' && 'part' in held) own.record(held, 'kept');
      else if (held && typeof held === 'object' && 'all' in held && 'w' in held) own.record(held, 'mats');
    }
    const Q = own.record(site, 'site', { solid: false }), S = own.record(out, 'made'), w = new Writer(own, {}, 'entry ' + id);
    const field = (record, key) => own.field(record, key, own.typed(`${record.name}_${key}`, 'f')).name;
    w.say(`fn lawMatter(at: vec3f, slope: vec2f, fp: f32) -> LawMatter {`);
    w.depth = 1;
    w.say('let steep = length(slope);');
    w.say('let k = sqrt(1.0 + steep * steep);');
    const given = { x: 'at.x', y: 'at.y', z: 'at.z', at: 'at.z', z0: 'at.z', cut: '0.0', gx: 'slope.x', gy: 'slope.y', slope: 'steep', k: 'k', up: '1.0 / k', nx: '-slope.x / k', ny: '-slope.y / k', nz: '1.0 / k', fp: 'fp * min(k, 4.0)' };
    for (const [key, text] of Object.entries(given)) w.say(`${field(Q, key)} = ${text};`);
    for (const [key, v] of Object.entries(out)) if (typeof v === 'number') w.put(known(v), S, key);
    w.say(own.call(land.matter, [known(site), known(out)]).call + ';');
    const o = key => field(S, key);
    w.say(`let sent = vec3f(${['r', 'g', 'b'].map(c => own.call(modules.wetted, [chip(o(c), 'f'), chip(o('wet'), 'f')]).call).join(', ')});`);
    w.say(`return LawMatter(sent, ${o('h')}, ${o('a')}, ${o('f0')}, ${o('wet')}, ${o('soft')}, ${o('open')}, ${o('lost')});`);
    w.depth = 0;
    w.say('}');
    w.say(`const LAW_FINEST_M = ${Math.min(...[id, ...FAMILIES[id] ?? []].map(one => modules.finest(modules.LANDS[one].make())))};`);
    w.say(`const LAW_LIFT_M = ${land.water ? modules.LIFT_M.toFixed(1) : '0.0'};`);
    const base = own.call(land.base, [chip('x', 'f'), chip('y', 'f'), chip('fp', 'f')]);
    w.say(`fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return ${base.call}; }`);
    return w.lines.join('\n');
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const modules = await opened(), asked = process.argv.slice(2), ids = asked[0] === '--all' ? Object.keys(modules.LANDS) : asked.length ? asked : LANDS;
  mkdirSync(root + OUT, { recursive: true });
  if (asked[0] !== '--all') writeFileSync(root + OUT + INDEX, indexed());
  if (asked[0] !== '--all') writeFileSync(root + OUT + SHEETS, sheets(modules, await opened('screen')));
  for (const id of ids) {
    try {
      const text = written(modules, id);
      if (asked[0] !== '--all') writeFileSync(root + OUT + id + '.gen.wgsl', text);
      console.log(id.padEnd(22), 'written', text.split('\n').length, 'lines');
    } catch (why) {
      if (!(why instanceof Unwritable) && asked[0] !== '--all') throw why;
      console.log(id.padEnd(22), why.message.slice(0, 190), (why.trail ?? []).join(' < ').slice(0, 90));
    }
  }
}
