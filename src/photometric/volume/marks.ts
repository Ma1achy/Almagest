/**
 * Named places in the march, the sampler, the star map and the pass that places single stars, where an optional part may stand (carried gas, uneven discs). Each is a comment line in
 * the shader, so a scene without the part compiles the plain text. No part may look for a place by other text.
 *
 *   // #wraps NAME       the function on the next line gets the name INNER, and the part's module gives the one that everybody calls
 *   // #place NAME       a line where the part puts statements
 *   // #instead NAME     the next line is the part's own
 */
export const MARKS = {
  gas: ['wraps', 'the gas of a galaxy at a place, with its heights (sample/gas.wgsl)'],
  sheet_step: ['wraps', 'how far a ray may go in the sheets (march/state.wgsl)'],
  dust_point: ['wraps', 'the place in the noise that belongs to a place in the disc (dust-field.wgsl)'],
  light_position: ['wraps', 'where the dust reads the starlight table (march/light.wgsl)'],
  star_bound: ['wraps', 'half sizes of the box that holds a galaxy\'s smooth stars (march/stars.wgsl)'],
  star_local: ['wraps', 'smooth starlight at a place (march/stars.wgsl)'],
  level_w: ['wraps', 'texel of the star clipmap at a place (march/stars.wgsl)'],
  node_bound: ['place', 'in vt_next, after the bounds of a node: span, n0, lw (sample/cursor.wgsl)'],
  ray_class: ['place', 'in ks_classify, before a ray\'s class is written: cls, n_hit (march/classify.wgsl)'],
  noise_fade: ['place', 'at the beginning of ks_fade: may return how far the noise shows (march/tiles.wgsl)'],
  prims_begin: ['place', 'in vt_prims_march, before the prims of a span: s, ray, hits (sample/glow.wgsl)'],
  prim_glow: ['place', 'in vt_prims_march, for each prim: q, kind, sys, dl, ray, lw (sample/glow.wgsl)'],
  prim_near: ['place', 'in ks_node_hits_prim, for each prim: q, kind, ol, dl, t0, t1, fp0, fp_rate, lw (march/tiles.wgsl)'],
  neb_light: ['place', 'at the end of m_glow: j, the light of glowing gas between the last call and t1 (march/state.wgsl)'],
  star_map_disc: ['instead', 'in star_map: `disc`, the older stars\' surface at p; gid.z is the galaxy (stellar-source.wgsl)'],
  star_second: ['place', 'whether this record is the second image of a star: its weight w_lod may be read and changed before a weight of 0 or less is skipped (tile-cull-count.wgsl)'],
  star_seen: ['place', 'where a single star is seen: mu_v on the view\'s axes and emitted, its light, may be changed before it is put in a tile (tile-cull-count.wgsl)'],
} as const satisfies Record<string, readonly ['wraps' | 'place' | 'instead', string]>;
export type Mark = keyof typeof MARKS;

export interface MarkedPart {
  id: string;
  /** Functions and bindings, behind the shader. */
  module: string;
  /** For `wraps` the name that the shader's own function gets, else the lines to stand there. */
  at: Partial<Record<Mark, string>>;
}

const LINE = /^([ \t]*)\/\/ #(wraps|place|instead) (\w+)\n(.*)\n/gm;
/** The shader with a part in it. It refuses a mark that nobody knows, one that stands twice, and a part whose place is not there. */
export function withPart(source: string, part: MarkedPart): string {
  const found = new Set<string>(), out = source.replace(LINE, (all, indent: string, kind: string, name: string, next: string) => {
    if (!(name in MARKS) || MARKS[name as Mark][0] !== kind) throw new Error(`The shader names a place "#${kind} ${name}" that nobody knows`);
    if (found.has(name)) throw new Error(`The shader has the place "${name}" twice`);
    found.add(name);
    const mine = part.at[name as Mark];
    if (mine === undefined) return all;
    if (kind === 'place') return `${indent}${mine.split('\n').join(`\n${indent}`)}\n${next}\n`;
    if (kind === 'instead') return `${indent}${mine}\n`;
    if (!/^fn \w+\(/.test(next)) throw new Error(`The place "${name}" does not stand before a function`);
    return `${next.replace(/^fn \w+/, `fn ${mine}`)}\n`;
  });
  const marks = source.match(/^[ \t]*\/\/ #(wraps|place|instead) /gm)?.length ?? 0;
  if (marks !== found.size) throw new Error(`The shader has ${marks} places and ${found.size} of them can be read: none may stand right before another`);
  for (const name of Object.keys(part.at)) if (!found.has(name)) throw new Error(`The shader lost the place "${name}" of ${part.id}`);
  return `${out}\n${part.module}`;
}
