// Writes the processor's side of a shader's law that the running page needs on both sides: the WGSL is the one source.
//   node tools/build/twin.mjs           writes every .twin file of TWINS
//   node tools/build/twin.mjs --could   which of the laws written twice this could take
//   node tools/build/twin.mjs --list    each law written twice: needed by a page or by tests alone, and which way fits it
// Takes scalars and vectors of f32, u32, i32 and bool, arrays of them, constants and calls between the named functions.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WgslParser } from '../../node_modules/wgsl_reflect/wgsl_reflect.module.js';
import { resolveWgslImports } from '../../src/engine/render/gpu/wgsl-imports.mjs';

import { scalarLaw } from './twin-scalar.mjs';
import { rustNoise } from './twin-noise.mjs';
import { hillsTwins } from './law/hills.mjs';
import { rustWords } from './twin-words.mjs';
/** A law told for three colours at once, for one of them. */
const channelLaw = (text, ...rest) => scalarLaw(text.replace(/\bvec3f\(/g, '(').replace(/\bvec3f\b/g, 'f32').replace(/\bclamp\((\w+), ([-\d.]+), ([-\d.]+)\)/g, 'min(max($1, $2), $3)'), ...rest);

const lattice = 'src/core/random/lattice.wgsl';
const gradient = 'src/core/random/gradient.wgsl';
const early = 'src/kinds/cosmos/primordial/shaders/early-noise.wgsl';
const slopes = ['noise_fade', 'noise_slope'];
export const TWINS = {
  ...hillsTwins,
  'src/kinds/cosmos/primordial/rust/src/noise.twin.rs': {
    from: early, common: gradient, functions: [...slopes, 'early_hash', 'early_sample', 'early_layers'], emit: rustNoise,
  },
  'src/kinds/cosmos/birth-disc/rust/src/noise.twin.rs': {
    from: 'src/kinds/cosmos/birth-disc/noise.wgsl', common: gradient,
    functions: [...slopes, 'hsh', 'disc_weight', 'disc_value', 'disc_sample', 'disc_layers'], emit: rustNoise,
  },
  'src/kinds/cosmos/primordial/gas/young/noise.twin.ts': {
    from: early, common: gradient, functions: [...slopes, 'early_hash', 'early_layers'], wide: true,
    samples: { early_layers: 'early_sample' },
  },
  'src/makers/cosmos/magnetism/star/noise.twin.ts': {
    from: 'src/engine/render/shaders/star-noise.wgsl',
    functions: ['sn_noise', 'sn_noise3', 'sn_cell_at', 'sn_cells_at'],
    uses: { lattice_star: 'src/core/random/lattice.twin.ts' },
    wide: true,
  },
  'src/core/random/lattice.twin.ts': { from: lattice, functions: ['lattice_xor', 'lattice_sum', 'lattice_finish', 'lattice_terrain_word', 'lattice_terrain', 'lattice_material', 'lattice_bark', 'lattice_star', 'lattice_weather', 'lattice_water', 'lattice_flight', 'lattice_page', 'lattice_skin', 'lattice_mix', 'lattice_debris', 'lattice_ring', 'lattice_gas'] },
  'src/makers/land/terrain/rock-look/solid.twin.ts': {
    from: 'src/makers/land/terrain/rock-look/solid.wgsl', resolveImports: true,
    functions: [
      'rock_noise2', 'rock_noise3', 'rock_strat_height_m', 'rock_solid_eval',
      'rock_solid_normal', 'rock_boulders_eval', 'rock_golombek_cover', 'rock_subpixel_stone_cover',
      'rock_subpixel_roughness',
    ],
    uses: { lattice_terrain: 'src/core/random/lattice.twin.ts', lattice_weather: 'src/core/random/lattice.twin.ts' },
  },
  'src/makers/land/waters/shore/noise.twin.ts': {
    from: 'src/engine/render/waters/surface/shore/noise.wgsl', resolveImports: true,
    functions: ['shore_hash', 'shore_bit', 'shore_bell', 'shore_grad', 'shore_noise', 'shore_size', 'shore_late'],
    uses: { lattice_weather: 'src/core/random/lattice.twin.ts' },
  },
  'src/core/random/lattice.twin.rs': { from: lattice, functions: ['lattice_star', 'lattice_weather', 'lattice_water', 'lattice_skin', 'lattice_flight'], emit: rustWords },
  'src/engine/simulate/surface/skin.twin.ts': { from: 'src/kinds/life/herb/skin.wgsl', functions: ['herb_even'], wide: true },
  'src/engine/simulate/life/tree/spray.twin.ts': { from: 'src/kinds/life/tree/spray.wgsl', common: 'src/engine/render/shaders/flora.wgsl', functions: ['LIMB_SIDES', 'tree_limb_corner', 'tree_strewn', 'tree_spray_basis', 'tree_spray_vertex', 'tree_spray_corner'], wide: true, exact: true },
  'src/core/physics/matter/hapke.twin.ts': {
    from: 'src/core/physics/matter/hapke.wgsl', functions: ['hapke', 'hapkeW', 'isotropicShare', 'slopesHide', 'soilGrain', 'soilLight'], emit: channelLaw,
  },
  'src/engine/run/level/share.twin.ts': {
    from: 'src/engine/run/level/share.wgsl', functions: ['coarser_share'], emit: scalarLaw,
  },
  'src/engine/render/shaders/spread.twin.ts': {
    from: 'src/engine/render/shaders/spread.wgsl', functions: ['spread_reach', 'spread_place', 'spread_halvings'],
  },
  'src/engine/render/crowds/passing.twin.ts': {
    from: 'src/engine/render/crowds/passing.wgsl', functions: ['passing_most', 'passing_step', 'passing_within', 'passing_word'],
  },
  'src/engine/render/crowds/thin.twin.ts': {
    from: 'src/engine/render/crowds/thin.wgsl', functions: ['thinned'], emit: scalarLaw,
  },
  'src/engine/render/camera/lens/eye/pigment.twin.ts': {
    from: 'src/engine/render/camera/shaders/eye/pigment.wgsl', functions: ['cone_gone', 'rod_gone'], emit: scalarLaw,
  },
  'src/core/math/geometry/crowded.twin.ts': {
    from: 'src/core/math/geometry/crowded.wgsl', functions: ['crowded_row'], emit: scalarLaw,
  },
  'src/core/physics/light/fresnel.twin.ts': {
    from: 'src/core/physics/light/fresnel.wgsl', functions: ['fresnel'], emit: scalarLaw,
  },
  'src/core/physics/light/front.twin.ts': {
    from: 'src/core/physics/light/front.wgsl', functions: ['normalShare', 'absorbingShare'], emit: scalarLaw,
  },
  'src/engine/simulate/matter/light/front.twin.ts': {
    from: 'src/core/physics/light/front.wgsl', functions: ['normalShare'],
  },
  'src/core/math/integration/erf.twin.ts': {
    from: 'src/core/math/integration/erf.wgsl', functions: ['erf', 'erfc'], emit: scalarLaw,
  },
  'src/makers/cosmos/galaxy/physics/remnant/front.twin.ts': {
    from: 'src/engine/render/volume/nebulae/shaders/sheet-build.wgsl', exact: true,
    functions: ['rb_around', 'rb_blast', 'rb_steps_r', 'rb_layer', 'rb_density', 'rb_target', 'rb_weight', 'rb_blend', 'rb_column', 'rb_lines'],
    inputs: { rb_lines: 'RB_SPEEDS: u32, RB_DONES: u32, RB_SPEED: array<f32>, RB_DONE: array<f32>, RB_LINES: array<vec4f>' },
  },
  'src/makers/cosmos/galaxy/physics/gas/flow/profile.twin.ts': {
    from: 'src/makers/cosmos/galaxy/physics/dust/gas/grid/maps.wgsl', exact: true,
    functions: ['hash', 'gaussian', 'barWeight', 'measured_share'],
    buffers: { barWeight: ['data'] },
    uses: { lattice_debris: 'src/core/random/lattice.twin.ts' },
  },
  'src/core/physics/light/phase.twin.ts': {
    from: 'src/engine/render/shaders/phase.wgsl',
    functions: ['INV_FOUR_PI', 'THREE_OVER_EIGHT_PI', 'phase_span', 'phase_hg', 'phase_hg3', 'phase_cs'],
  },
  'src/makers/cosmos/galaxy/physics/stellar/bar.twin.ts': {
    from: 'src/makers/cosmos/galaxy/physics/stellar/bar.wgsl', wide: true, exact: true,
    functions: ['BAR_N', 'BAR_C', 'BAR_Q', 'BAR_K', 'LENS_SHARE', 'LENS_LENGTH', 'LENS_C', 'BAR_THIN', 'lens_axis', 'bar_part', 'bar_shape'],
  },
  'src/engine/render/matter/feature.twin.ts': { from: 'src/engine/render/matter/feature.wgsl', functions: ['largest_feature'] },
  'src/engine/render/volume/clouds/voxels.twin.ts': { from: 'src/engine/render/volume/clouds/voxels.wgsl', functions: ['vox_slot'] },
  'src/engine/render/volume/clouds/puffs.twin.ts': { from: 'src/engine/render/volume/clouds/puffs.wgsl', functions: ['PUFF_ROUND', 'PUFF_SEEN', 'CLOCK_TURN_S', 'puff_radius', 'puff_thick', 'puff_shown'] },
  'src/core/physics/light/srgb.twin.ts': {
    from: 'src/engine/render/shaders/srgb.wgsl', exact: true,
    functions: ['REC709_LUMA', 'rec709_luma', 'linear_to_srgb_scalar', 'linear_to_srgb', 'srgb_to_linear_scalar', 'srgb_to_linear'],
  },
  'src/engine/simulate/surface/ball.twin.ts': { from: 'src/engine/render/shaders/kind.wgsl', functions: ['ball_corner', 'unfolded'] },
  'src/makers/shared/motion/law.twin.ts': {
    from: 'src/makers/shared/motion/law.wgsl',
    functions: [
      'froude_gait', 'leg_phase_lag', 'stance_push', 'swim_wave', 'wing_beat_hz',
      'hinge_reach', 'hinged_limb', 'oscillator_response', 'tree_sway_hz', 'vogel_wind_push',
      'pose_limb_joints', 'pose_sway_joint',
    ],
  },
  'src/engine/simulate/light/lens/path/medium.twin.ts': { from: 'src/engine/render/light/lens/shaders/medium.wgsl', functions: ['group_sample', 'group_advance', 'group_distances'], wide: true },
  'src/engine/simulate/light/lens/path/horizon.twin.ts': { from: 'src/engine/render/light/lens/path/kerr.wgsl', functions: ['kerr_horizon_u'], wide: true },
  'src/engine/simulate/particles/law.twin.ts': { from: 'src/engine/simulate/particles/law.wgsl', common: 'src/engine/simulate/particles/thermal.wgsl', functions: ['particle_slot_timing', 'particle_wind_at', 'particle_tint', 'particle_evaluate'] },
};

/** The text of one top-level `fn` or `const`, with no more of the file around it. */
export function declaration(text, name) {
  const start = new RegExp(`^(fn|const)\\s+${name}\\b`, 'm').exec(text);
  if (!start) return null;
  let depth = 0, open = false;
  for (let i = start.index; i < text.length; i++) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') { i = text.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '(' || c === '{') { depth++; open ||= c === '{'; } else if (c === ')' || c === '}') depth--;
    if (start[1] === 'const' ? c === ';' && !depth : open && c === '}' && !depth) return text.slice(start.index, i + 1);
  }
  throw Error(`${name}: no end found`);
}

export const camel = name => /^[A-Z0-9_]+$/.test(name) ? name : name.replace(/_(\w)/g, (_, c) => c.toUpperCase());
const SHORT = { f: 'f32', u: 'u32', i: 'i32' };
function typeOf(node) {
  const name = node.name, vec = /^vec([234])([fui])?$/.exec(name);
  if (vec) return { kind: 'vec', n: +vec[1], of: vec[2] ? SHORT[vec[2]] : node.format?.name ?? 'f32' };
  if (name === 'array') return { kind: 'array', of: typeOf(node.format), n: node.count };
  if (['f32', 'u32', 'i32', 'bool'].includes(name)) return { kind: name };
  throw Error(`type ${name}`);
}
const scalar = t => t.kind === 'vec' ? t.of : t.kind;
const tsType = t => t.kind === 'vec' ? `readonly ${t.of === 'bool' ? 'boolean' : 'number'}[]` : t.kind === 'array' ? `readonly (${tsType(t.of)})[]` : t.kind === 'bool' ? 'boolean' : 'number';

/** One operation on numbers of one type. */
function op(o, t, a, b) {
  if (['==', '!=', '<', '>', '<=', '>=', '&&', '||'].includes(o)) return `(${a} ${o === '==' ? '===' : o === '!=' ? '!==' : o} ${b})`;
  if (t === 'bool') throw Error(`${o} of booleans`);
  if (t === 'f32') { if (!'+-*/%'.includes(o)) throw Error(`${o} of f32`); return `Math.fround(${a} ${o} ${b})`; }
  const wrap = x => t === 'u32' ? `(${x} >>> 0)` : `(${x} | 0)`;
  if (o === '*') return wrap(`Math.imul(${a}, ${b})`);
  // By zero a whole number is left as it is.
  if (o === '/') return wrap(`Math.trunc(${a} / ${/^[1-9]\d*$/.test(b) ? b : `(${b} || 1)`})`);
  if (o === '>>') return wrap(`${a} ${t === 'u32' ? '>>>' : '>>'} ${b}`);
  return wrap(`(${a} ${o} ${b})`);
}

export function translate(source, functions, buffers = {}, inputs = {}, uses = {}, wide = false, samples = {}, exact = false) {
  const transcendental = exact ? 'det' : 'Math';
  const decimals = new Map();
  if (wide) {
    source = source.replace(/\* \((\d+\.\d+) \/ (\d+\.\d+)\)/g, '* $1 / $2')
      .replace(/\b\d+\.\d+(?:e[+-]?\d+)?\b/gi, code => {
        const name = 'wide_value_' + decimals.size;
        decimals.set(name, { type: { kind: 'f32' }, code });
        return name;
      });
  }
  const sampled = new Set(Object.values(samples));
  const out = [], constants = new Map(), made = new Map(), wanted = new Set(functions);
  const parse = name => {
    const text = declaration(source, name);
    if (!text) throw Error(`${name} is not at the top of the source`);
    return text;
  };
  // Constants that a text names, and those that they name, as one text the parser can take.
  const needs = text => [...new Set(text.replace(/\/\/.*$/gm, '').match(/\b[A-Za-z_]\w*\b/g))].filter(n => declaration(source, n)?.startsWith('const'));
  const together = name => {
    const all = [], seen = new Set();
    const add = n => { if (seen.has(n)) return; seen.add(n); const text = parse(n); for (const m of needs(text)) if (m !== n) add(m); all.push([n, text]); };
    add(name);
    return all;
  };
  function constant(name) {
    if (constants.has(name)) return constants.get(name);
    // The array and number constants are read from the text: the parser folds them into bytes.
    const text = parse(name).replace(/\/\/.*$/gm, ''), m = /^const\s+\w+\s*(?::\s*[\w<>, ]+?)?\s*=\s*([\s\S]+);$/.exec(text);
    if (!m) throw Error(`constant ${name}`);
    const probe = new WgslParser().parse(`${together(name).filter(([n]) => n !== name).map(([, t]) => t).join('\n')}\nfn probe_() { var v_ = ${m[1]}; }`);
    const found = expression(probe.at(-1).body[0].value, new Map());
    constants.set(name, { type: found.type, code: camel(name) });
    out.push(`${wanted.has(name) ? 'export ' : ''}const ${camel(name)}: ${tsType(found.type)} = ${found.code};`);
    return constants.get(name);
  }
  function number(value, kind) { return kind === 'f32' ? `${Math.fround(value)}` : kind === 'bool' ? `${!!value}` : `${value}`; }
  function convert(x, to) {
    if (x.type.kind === to) return x.code;
    if (to === 'f32') return `Math.fround(${x.code})`;
    if (to === 'u32') return x.type.kind === 'f32' ? `Math.trunc(Math.min(Math.max(${x.code}, 0), 4294967295))` : `(${x.code} >>> 0)`;
    if (to === 'i32') return x.type.kind === 'f32' ? `Math.trunc(${x.code})` : `(${x.code} | 0)`;
    throw Error(`to ${to}`);
  }
  /** Work done on each part of vectors and scalars, each worked out once. */
  function each(parts, type, work) {
    if (type.kind !== 'vec') return { type, code: work(...parts.map(p => p.code)) };
    const names = parts.map((_, k) => `p${k}`);
    const items = Array.from({ length: type.n }, (_, i) => work(...parts.map((p, k) => p.type.kind === 'vec' ? `${names[k]}[${i}]!` : names[k])));
    return { type, code: `((${names.map((n, k) => `${n}: ${tsType(parts[k].type)}`).join(', ')}) => [${items.join(', ')}])(${parts.map(p => p.code).join(', ')})` };
  }
  function postfix(x, node, scope) {
    for (let p = node.postfix; p; p = p.postfix) {
      if (p.astNodeType === 'stringExpr') {
        const at = [...p.value].map(c => 'xyzw'.includes(c) ? 'xyzw'.indexOf(c) : 'rgba'.indexOf(c));
        if (x.type.kind !== 'vec' || at.includes(-1)) throw Error(`member ${p.value}`);
        x = at.length === 1 ? { type: { kind: x.type.of }, code: `${x.code}[${at[0]}]!` }
          : { type: { kind: 'vec', n: at.length, of: x.type.of }, code: `((v: readonly number[]) => [${at.map(i => `v[${i}]!`).join(', ')}])(${x.code})` };
      } else if (p.index) {
        const i = expression(p.index, scope);
        x = { type: x.type.kind === 'array' ? x.type.of : { kind: x.type.of }, code: `${x.code}[${i.code}]!` };
        if (p.postfix) x = postfix(x, p, scope);
        break;
      } else throw Error(`postfix ${p.astNodeType}`);
    }
    return x;
  }
  function call(name, args, typeArg, scope) {
    const a = args.map(x => expression(x, scope));
    if (sampled.has(name)) return { type: { kind: 'f32' }, code: camel(name) + '(' + a.map(x => x.code).join(', ') + ')' };
    if (Object.hasOwn(uses, name)) return { type: { kind: 'u32' }, code: camel(name) + '(' + a.map(x => x.code).join(', ') + ')' };
    const conversion = { f32: 'f32', u32: 'u32', i32: 'i32' }[name];
    if (conversion) return { type: { kind: conversion }, code: convert(a[0], conversion) };
    if (/^vec[234]/.test(name)) {
      const t = typeOf(typeArg ?? { name });
      const parts = a.flatMap(x => x.type.kind === 'vec' ? Array.from({ length: x.type.n }, (_, i) => `${x.code}[${i}]!`) : [convert(x, t.of)]);
      return { type: t, code: parts.length === 1 ? `Array<number>(${t.n}).fill(${parts[0]})` : `[${parts.join(', ')}]` };
    }
    if (name === 'array') return { type: { kind: 'array', of: a[0].type, n: a.length }, code: `[${a.map(x => x.code).join(', ')}]` };
    const widest = a.find(x => x.type.kind === 'vec')?.type ?? a[0]?.type, f = widest && scalar(widest);
    const one = { kind: f }, dot = (x, y) => `[${Array.from({ length: x.type.n }, (_, i) => op('*', f, `p[${i}]!`, `q[${i}]!`)).reduce((s, v) => op('+', f, s, v))}]`;
    if (name === 'abs') return each(a, widest, x => `Math.abs(${x})`);
    if (name === 'atan2' || name === 'pow') return each(a, widest, (x, y) => `Math.fround(${transcendental}.${name}(${x}, ${y}))`);
    if (name === 'mix') return each(a, widest, (x, y, t) =>
      `((a: number, b: number, t: number) => Math.fround(a + Math.fround(Math.fround(b - a) * t)))(${x}, ${y}, ${t})`);
    if (name === 'smoothstep') return each(a, widest, (lo, hi, x) =>
      `((t: number) => Math.fround(Math.fround(t * t) * Math.fround(3 - Math.fround(2 * t))))(Math.min(1, Math.max(0, Math.fround(Math.fround(${x} - ${lo}) / Math.fround(${hi} - ${lo})))))`);
    if (['sin', 'cos', 'cosh', 'exp', 'log', 'log2'].includes(name)) return each(a, widest, x => `Math.fround(${transcendental}.${name}(${x}))`);
    if (name === 'fract') return each(a, widest, x => `Math.fround(${x} - Math.floor(${x}))`);
    if (name === 'sqrt') return each(a, widest, x => `Math.fround(Math.sqrt(${x}))`);
    if (name === 'ceil') return each(a, widest, x => 'Math.ceil(' + x + ')');
    if (name === 'floor') return each(a, widest, x => `Math.floor(${x})`);
    if (name === 'min' || name === 'max') return each(a, widest, (x, y) => `Math.${name}(${x}, ${y})`);
    if (name === 'clamp') return each(a, widest, (x, lo, hi) => `Math.min(Math.max(${x}, ${lo}), ${hi})`);
    if (name === 'select') { const t = a[1].type.kind === 'vec' ? a[1].type : a[0].type; return each(a, t, (no, yes, c) => `(${c} ? ${yes} : ${no})`); }
    if (name === 'dot') return { type: one, code: `((p: readonly number[], q: readonly number[]) => ${dot(a[0], a[1])}[0]!)(${a[0].code}, ${a[1].code})` };
    if (name === 'cross') { const part = (i, j) => `Math.fround(Math.fround(p[${i}]! * q[${j}]!) - Math.fround(p[${j}]! * q[${i}]!))`; return { type: a[0].type, code: `((p: readonly number[], q: readonly number[]) => [${part(1, 2)}, ${part(2, 0)}, ${part(0, 1)}])(${a[0].code}, ${a[1].code})` }; }
    if (wide && name === 'length') return { type: one, code: transcendental + '.hypot(...' + a[0].code + ')' };
    if (name === 'length' || name === 'normalize') {
      const sum = dot(a[0], a[0]).slice(1, -1), length = `Math.fround(Math.sqrt(${sum}))`;
      return name === 'length' ? { type: one, code: `((p: readonly number[], q = p) => ${length})(${a[0].code})` }
        : { type: a[0].type, code: `((p: readonly number[], q = p, l = ${length}) => p.map(x => Math.fround(x / l)))(${a[0].code})` };
    }
    if (made.has(name) || wanted.has(name) || declaration(source, name)?.startsWith('fn')) {
      const g = fn(name);
      const values = [...a.map(x => x.code), ...(buffers[name] ?? []).map(camel)];
      return { type: g.type, code: `${camel(name)}(${values.join(', ')})` };
    }
    throw Error(`the builtin ${name}`);
  }
  function expression(node, scope) {
    let x;
    switch (node.astNodeType) {
      case 'literalExpr': {
        const t = typeOf(node.type?.name && !/^x/.test(node.type.name) ? node.type : { name: 'i32' });
        x = { type: t, code: number(node.value.data[0], t.kind), literal: true };
        if (/^x/.test(node.type?.name ?? '')) x.abstract = true;
        break;
      }
      case 'varExpr': case 'constExpr': {
        const local = scope.get(node.name) ?? decimals.get(node.name);
        x = local ?? constant(node.name);
        break;
      }
      case 'binaryOp': {
        let l = expression(node.left, scope), r = expression(node.right, scope);
        if (l.abstract && !r.abstract) l = { ...l, type: { kind: scalar(r.type) } };
        if (r.abstract && !l.abstract) r = { ...r, type: { kind: scalar(l.type) } };
        const o = node.operator, shape = l.type.kind === 'vec' ? l.type : r.type.kind === 'vec' ? r.type : l.type;
        const compare = ['==', '!=', '<', '>', '<=', '>='].includes(o);
        const type = compare ? shape.kind === 'vec' ? { kind: 'vec', n: shape.n, of: 'bool' } : { kind: 'bool' } : shape;
        const done = each([l, r], shape, (p, q) => op(o, scalar(l.type), p, q));
        x = { type, code: done.code };
        if (compare && shape.kind === 'vec') x.code = x.code.replace(/=> \[/, '=> [').replace(`p0: ${tsType(l.type)}`, `p0: ${tsType(l.type)}`);
        break;
      }
      case 'unaryOp': {
        const r = expression(node.right, scope);
        x = node.operator === '!' ? each([r], r.type, v => `!${v}`) : each([r], r.type, v => `(-${v})`);
        x.abstract = r.abstract;
        break;
      }
      case 'callExpr': x = call(node.name, node.args, undefined, scope); break;
      case 'createExpr': x = call(node.type.name, node.args ?? [], node.type, scope); break;
      default: throw Error(`expression ${node.astNodeType}`);
    }
    return postfix(x, node, scope);
  }
  function statements(list, scope, indent) {
    const lines = [], inner = new Map(scope), pad = '  '.repeat(indent);
    const one = s => {
      switch (s.astNodeType) {
        case 'let': case 'var': {
          let v = s.value ? expression(s.value, inner) : null;
          const type = s.type && !/^x/.test(s.type.name) ? typeOf(s.type) : v.type;
          if (v?.abstract) v = { ...v, type };
          inner.set(s.name, { type, code: camel(s.name) });
          return `${s.astNodeType === 'var' ? 'let' : 'const'} ${camel(s.name)}: ${wide && s.astNodeType === 'var' ? tsType(type).replace(/^readonly /, '') : tsType(type)} = ${v?.code ?? '0'};`;
        }
        case 'assign': case 'increment': {
          const target = expression(s.variable, inner);
          if (s.variable.postfix) {
            if (!wide || !s.variable.postfix.index || s.operator !== '=') throw Error('a write into a part');
            const v = expression(s.value, inner);
            return target.code.slice(0, -1) + ' = ' + v.code + ';';
          }
          if (s.astNodeType === 'increment') return `${target.code} = ${op(s.operator[0], target.type.kind, target.code, '1')};`;
          let v = expression(s.value, inner);
          if (v.abstract) v = { ...v, type: { kind: scalar(target.type) } };
          return `${target.code} = ${s.operator === '=' ? v.code : each([target, v], target.type, (a, b) => op(s.operator.slice(0, -1), scalar(target.type), a, b)).code};`;
        }
        case 'return': return `return ${expression(s.value, inner).code};`;
        case 'break': return 'break;';
        case 'continue': return 'continue;';
        case 'if': {
          const block = b => `{\n${statements(b, inner, indent + 1)}\n${pad}}`;
          let text = `if (${expression(s.condition, inner).code}) ${block(s.body)}`;
          for (const e of s.elseif ?? []) text += ` else if (${expression(e.condition, inner).code}) ${block(e.body)}`;
          return s.else ? `${text} else ${block(s.else)}` : text;
        }
        case 'for': {
          const init = one(s.init).slice(0, -1), condition = expression(s.condition, inner).code, step = one(s.increment).slice(0, -1);
          return `for (${init}; ${condition}; ${step}) {\n${statements(s.body, inner, indent + 1)}\n${pad}}`;
        }
        default: throw Error(`statement ${s.astNodeType}`);
      }
    };
    for (const s of list) lines.push(pad + one(s));
    return lines.join('\n');
  }
  function fn(name) {
    if (made.has(name)) return made.get(name);
    const consts = needs(parse(name)).flatMap(together).map(([, t]) => t);
    const node = new WgslParser().parse([...new Set(consts), parse(name)].join('\n')).at(-1);
    const args = [...node.args];
    if (inputs[name]) args.push(...new WgslParser().parse(`fn inputs_(${inputs[name]}) {}`)[0].args);
    for (const id of buffers[name] ?? []) {
      const storage = new RegExp(`var<storage,\\s*read>\\s+${id}:\\s*array<\\w+>;`).exec(source);
      if (!storage) throw Error(`Give ${name} a read-only storage array named ${id}`);
      args.push(new WgslParser().parse(storage[0])[0]);
    }
    const type = typeOf(node.returnType), scope = new Map(args.map(a => [a.name, { type: typeOf(a.type), code: camel(a.name) }]));
    const made_ = { type };
    made.set(name, made_);
    const body = statements(node.body, scope, 1);
    const sample = samples[name];
    const callback = sample ? ', ' + camel(sample) + ': (x: number, y: number, z: number, seed: number) => number' : '';
    out.push(`${wanted.has(name) ? 'export ' : ''}function ${camel(name)}(${args.map(a => `${camel(a.name)}: ${tsType(typeOf(a.type))}`).join(', ')}${callback}): ${tsType(type)} {\n${body}\n}`);
    return made_;
  }
  for (const name of functions) if (declaration(source, name)?.startsWith('const')) constant(name); else fn(name);
  const code = out.join('\n');
  return wide ? code.replaceAll('Math.fround(', '(') : code;
}

export function write(root, path) {
  const { from, functions, emit, buffers, inputs, uses = {}, wide, common, samples, resolveImports, exact } = TWINS[path];
  const readSource = file => readFileSync(join(root, file), 'utf8');
  const source = (Array.isArray(common) ? common.map(readSource).join('\n') : common ? readSource(common) : '') + (resolveImports ? resolveWgslImports(from, readSource) : readSource(from));
  const imports = Object.entries(uses).map(([fn, file]) => {
    if (!TWINS[file].functions.includes(fn)) throw Error('Export ' + fn + ' from ' + file);
    const location = posix.relative(posix.dirname(path), file).replace(/\.ts$/, '');
    return "import { " + camel(fn) + " } from '" + (location.startsWith('.') ? '' : './') + location + "';\n";
  }).join('');
  const body = emit ? emit(source, functions, camel, declaration, path) : translate(source, functions, buffers, inputs, uses, wide, samples, exact);
  const detImport = exact ? `import * as det from '${posix.relative(posix.dirname(path), 'src/core/math/det')}';\n` : '';
  return `// Generated by tools/build/twin.mjs from ${from} (${functions.join(', ')}). Do not edit.\n${imports}${detImport}${body}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  if (process.argv.includes('--list')) await list(root);
  else if (!process.argv.includes('--could')) for (const path of Object.keys(TWINS)) writeFileSync(join(root, path), write(root, path));
  else {
    // Of every function written in both languages: does this tool take it as it stands?
    const list = JSON.parse(readFileSync(join(root, 'tools/checks/rules.json'), 'utf8')), { read } = await import('../checks/rules.mjs');
    const files = read(root), why = new Map();
    let all = 0, taken = 0;
    for (const { rule, key } of list) {
      const m = rule === 'twice' && /: (\w+) also in (\S+)$/.exec(key);
      if (!m) continue;
      const plain = s => s.replace(/_/g, '').toLowerCase();
      for (const [file, text] of files) {
        if (!file.endsWith(posix.normalize(m[2])) || !file.endsWith('.wgsl')) continue;
        const name = [...text.matchAll(/^fn\s+(\w+)/gm)].map(x => x[1]).find(n => plain(n) === plain(m[1]));
        if (!name) continue;
        all++;
        try { translate(text, [name]); taken++; console.log(`takes ${file} ${name}`); } catch (e) { const k = String(e.message).slice(0, 60); why.set(k, (why.get(k) ?? 0) + 1); }
        break;
      }
    }
    console.log(`${taken} of ${all} functions written twice can be written by this tool.`);
    for (const [k, n] of [...why].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`  ${n}: ${k}`);
  }
}

/** The list of tools/checks/rules.json, sorted by who needs each entry. Printed, not kept: it follows from the code. */
async function list(root) {
  const [{ read }, { pageReach, resolvedIn: resolved }, { default: ts }] = await Promise.all([import('../checks/rules.mjs'), import('../checks/architecture/suffixes.mjs'), import('typescript')]);
  const files = read(root), trees = new Map([...files].filter(([f]) => f.endsWith('.ts')).map(([f, t]) => [f, ts.createSourceFile(f, t, ts.ScriptTarget.Latest, true)]));
  const page = pageReach(files, resolved, trees), rows = new Map(), near = f => f.split('/').slice(-2).join('/');
  for (const { rule, key } of JSON.parse(readFileSync(join(root, 'tools/checks/rules.json'), 'utf8'))) {
    if (rule !== 'twice' && rule !== 'twin') continue;
    const [where, what] = [key.slice(0, key.indexOf(': ')), key.slice(key.indexOf(': ') + 2)];
    const file = [...files.keys()].find(f => near(f) === where);
    const named = /^(\w+) also in (\S+)$/.exec(what);
    let way = 'read it: a note or a whole file';
    if (named) {
      const [, name, other] = named, plain = x => x.replace(/_/g, '').toLowerCase();
      const found = [...files].find(([f, t]) => f.endsWith(other) && f.endsWith('.wgsl') && [...t.matchAll(/^(?:fn|const)\s+(\w+)/gm)].some(m => plain(m[1]) === plain(name)));
      const [kind, real] = found ? [...found[1].matchAll(/^(fn|const)\s+(\w+)/gm)].find(m => plain(m[2]) === plain(name)).slice(1) : [];
      if (kind === 'const') way = 'number: one tool-written .gen for both sides';
      else if (kind === 'fn') try { translate(found[1], [real]); way = 'function: .twin from the WGSL today'; } catch { way = 'function: hand the answer over, or teach the tool'; }
    }
    const who = page.has(file) ? 'page' : 'tests';
    const row = `${who}\t${who === 'tests' ? 'goes when the test runs the real shader' : way}`;
    rows.set(row, [...rows.get(row) ?? [], key]);
  }
  for (const [row, keys] of [...rows].sort()) console.log(`\n${row}\t${keys.length}\n  ${keys.join('\n  ')}`);
}
