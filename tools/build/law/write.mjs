// Writes the chip's side of the ground laws that are written in src/makers/land/terrain/patterns: the TypeScript is the one source.
//   node tools/build/law/write.mjs ID…     writes the law of each land named, or of all in LANDS
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tagging } from './tag.mjs';
import { Law, Unwritable, Writer, chip, isKnown, known } from './translate.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
export const OUT = 'src/makers/land/terrain/patterns/chip/';
export const LANDS = ['spring-pool', 'spring-ground', 'spring-air', 'spring-mats', 'star-dunes', 'w-europa-ridges'];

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
export { LANDS } from './src/makers/land/terrain/patterns/scenes.ts';
export { blank, wetted } from './src/makers/land/terrain/patterns/tiles.ts';
export { finest, LIFT_M } from './src/makers/land/terrain/patterns/place.ts';`, resolveDir: root },
    bundle: true, write: false, format: 'esm', platform: 'node', plugins: seen === 'laws' ? [tagging, sight] : [tagging], logLevel: 'error', keepNames: true, loader: { '.wgsl': 'text' },
    banner: { js: 'const __law = (law, id, scope) => { globalThis.__laws.set(law, { id, scope }); return law; };' },
  });
  return { ...await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')), laws };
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

export const written = (modules, id) => `// Written by tools/build/law/write.mjs from patterns/lands; change it there.\n${HELP}\nstruct LawMatter { sent: vec3f, heightM: f32, rough: f32, f0: f32, wet: f32, soft: f32, open: f32, lost: f32 }\n${chipLaw(modules, id)}\n`;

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
    w.say(`const LAW_FINEST_M = ${modules.finest(land)};`);
    w.say(`const LAW_LIFT_M = ${land.water ? modules.LIFT_M.toFixed(1) : '0.0'};`);
    const base = own.call(land.base, [chip('x', 'f'), chip('y', 'f'), chip('fp', 'f')]);
    w.say(`fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return ${base.call}; }`);
    return w.lines.join('\n');
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const modules = await opened(), asked = process.argv.slice(2), ids = asked[0] === '--all' ? Object.keys(modules.LANDS) : asked.length ? asked : LANDS;
  mkdirSync(root + OUT, { recursive: true });
  for (const id of ids) {
    try {
      const text = written(modules, id);
      if (asked[0] !== '--all') writeFileSync(root + OUT + id + '.wgsl', text);
      console.log(id.padEnd(22), 'written', text.split('\n').length, 'lines');
    } catch (why) {
      if (!(why instanceof Unwritable) && asked[0] !== '--all') throw why;
      console.log(id.padEnd(22), why.message.slice(0, 190), (why.trail ?? []).join(' < ').slice(0, 90));
    }
  }
}
