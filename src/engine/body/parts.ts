import type { Bands, BodyFrame } from './frame';
import type { CameraState, FlightFrames } from '../../core/camera';
import tablesWgsl from './shaders/tables.wgsl?raw';
import type { V3 } from '../../core/sunlight';
import type { TableRoom } from './tables';
import type { BodyScene } from './scene';
import type { SkyReader } from '../../kinds/black-hole/layer';
import type { RayTable } from '../light/lens/table';
import type { SkyStars } from '../light/lens/view';

/**
 * Optional parts of the body trace (rings, star surfaces, living worlds, dust between planets). The trace and its light name fixed places, each a line `// #place NAME`; a part
 * says what stands there. Without parts those lines are taken out and the text is what it was before there were any. No part may replace other text of the trace.
 *
 * What is drawn first along a ray, from the eye outward, for each ball from the nearest on:
 *   0. `begin`    the sheet of a small thing before the eye, a leaf or a drop
 *   1. `ball`     what lies in front of the ball and belongs to no ball's own outline: rings. Then a black hole with its disc, whole; it ends with `continue`
 *   2. `surface`  a ball drawn whole by a part, its air and clouds with it: a living world. It ends with `continue`
 *   3. `over`     what lies over a plain ball and past its edge, after the trace's own air: a corona
 *   4. `leaving`  light of a plain ball's surface: a star's
 * then `end`: what lies past the last ball, still rings, then the light of dust between the planets, all along the ray, and last the sky through bent space, behind it all. `begin` is once a ray, before the first ball.
 * Light of the suns: `light_at` changes a sun's light before anything reads it (the shade of rings); `beam` may dim the direct light on ground, and only that:
 * the sky's light is added apart. There the shadows of things go in (thingsun.ts), for ground; for the air at `haze_sun`, for mist at `mist_sun`, for a living world at the places of INNER. A star's surface gives light off and takes neither.
 */
export const PLACES = {
  way: 'before the first ball: p, len, d, pixel and ahead, the ray of this pixel, may be changed (an eye that moves)',
  begin: 'd, p, len, pixel; d, light, through, dist may be changed',
  ball: 'as begin, and b, i, id; may continue',
  surface: 'as ball, and id, cos_t, sin_t, r_px, narrow, inside; may continue',
  over: 'as surface, and airy, eye',
  leaving: 'in leaving(b, normal, mu): may return the radiance',
  end: 'as begin',
  light_at: 'in light_at(p, src): l, the light so far, may be changed',
  beam: 'in land_light(hit, body, d), for source k: beam may be dimmed',
  ground_more: 'in land_light(hit, body, d), after the suns: lit, the light on a dull face with normal n_view, may be added to',
  ball_sun: 'in leaving(b, normal, mu), for source k: l, its light on a ball without ground, may be dimmed',
  ball_more: 'in leaving, after the suns: sum, the light on the face, may be added to',
  haze: 'in air_on(b, eye, d, start, end), before the first step: o.light may be added to; t1 is where the ray ends, inside: the eye is in the air',
  haze_sun: 'in air_on, for a step at p, dt long, and source k: l, its light there, may be dimmed',
  mist_suns: 'in mist_walk, before the first step: beams, the light of the suns in the body',
  mist_sun: 'in mist_walk, for a step at eye + d * t, m from the eye: beams may be dimmed',
  lamp_on: 'in lamps_on(p, n), for lamp i: lit, its light on the face, may be dimmed',
  lamp_air: 'in lamps_air, for lamp i at from_ + d * t, m from the eye: lit, the share it sends there, may be dimmed',
  lamp_mist: 'in mist_walk, for lamp j at the place at, m from the eye: lit, its light there, may be dimmed',
  lie: 'at the end of land_lie(off, level): o, what lies there, may be changed',
  about_sent: 'at the end of land_colour(off, level): o, the share the land sends back; second, how much of it is the second soil',
  sun_next: 'in land_light, for source k, before its own light is added to lit or made',
  sun_done: 'the same, after it',
  ground_seen: 'where ground of the trace\'s own is seen: light has it, by through and hit.cover',
  sun_part: 'at the end of a ray: part, the share of light that is the first sun\'s straight on what is seen, may be said',
  about_sun: 'in about_lit(body, k, off, h, sun, wide), whether sun k reaches land about the place that is lit: may return the share',
} as const;
/** Places in the texts of other parts: they are there when that part is. A living world lights its own ground, water and air. */
export const INNER = {
  life_ground: 'in life, before the light on ground is asked: hit, d',
  life_round: 'in life, before the light on other ground is asked: round it, for what that sends on, or mirrored in its water',
  life_sea: 'in life, before the light on its sea is asked: d, far',
  life_lit: 'in life_land, after its light: f, n_view, rough',
  life_sent: 'in life_land, when sent, what the ground sends back, is known',
  life_drowned: 'in life_land, where a share of it is water',
  life_seen: 'in life, where part i is seen past w and haze',
  life_old_seen: 'the same under the old weather, past w and left',
  life_sun: 'in falls, for source k: o.beams[k], its direct light on a face with normal n, may be dimmed',
  lamp_sea: 'in deep_lamps_on(p, n), as lamp_on',
  lamp_sea_air: 'in deep_lamps_way, for lamp i at d * t, m from the eye, as lamp_air',
  life_haze: 'in life_air, for a step from last to t, km, and source k: lit, the share of its light there, may be dimmed',
} as const;
export type Place = keyof typeof PLACES | keyof typeof INNER;

/** A hole that bends the light of single stars: from the eye on the view's axes (right, down, back), km; `least`, cosine of the angle from it past which nothing moves by a pixel;
 * `past`, how far beyond the picture's edge a star can stand that is seen inside it, radians. */
export interface StarBend { holeKm: readonly number[]; rays: RayTable; least: number; past: number }
export interface TracePart {
  id: string;
  /** Functions and bindings, behind the trace. Names begin with the part's own word. Bindings of group 0: rings 17 and 18, stars 19, holes 20 to 22, the ground close by 23, dust between the planets 24, the water's mirror of living worlds 25, views from the suns 26 and 27, the sky through bent space 28 and the holes' 21, the small world 29 and 30, discs in which planets form 31. The shadows of things (trees, pieces) are `thingsun`, 32 and 33; `sunview` holds those of land and clouds in the air. Those have groups 2 and 3 too. */
  module: string;
  /** Texts it needs that other parts may need too: each stands in the trace once. */
  shares?: readonly string[];
  /** Layers it takes among the shared tables (tables.ts). A part has no sampled texture of its own for a table. */
  tables?: number;
  /** Its run is the last of them, which its shader finds by the number of layers: for a part with no buffer that could say where it begins. One part at most. */
  last?: true;
  /** Lines for a place. Where two parts stand in one place, they do so in the order of ORDER. */
  at: Partial<Record<Place, string>>;
}
/** The tables of the air in the picture (air.ts, airOver), what they were made from, and the ground's colour in them. */
export interface AirNow { tables: Float32Array; key: string; ground: V3 }
/** A part's own buffers and textures. */
export interface PartLayer {
  readonly part: TracePart;
  wanted(scene: BodyScene): boolean;
  /** Before each picture that draws it. True: its entries are others than before and must be bound again. */
  write(f: BodyFrame, bands: Bands, scene: BodyScene, from: { camera: CameraState; frames: FlightFrames; /** Since the last picture, endless after a cut. */ seconds?: number }, air: AirNow, room?: TableRoom): boolean | void;
  entries(): GPUBindGroupEntry[];
  /** Passes of its own before the trace; `between` lets the work sent so far go. */
  encode?(enc: GPUCommandEncoder, between?: () => void): void;
  /** Bind groups 2 and on, for a trace that holds it; one part at most has them. */
  groups?(pipe: GPUComputePipeline): GPUBindGroup[];
  /** Strips the picture is cut into while it is drawn, where the usual ones would be too much work each. */
  readonly cutInto?: number;
  /** Something it draws with is still being made. */
  readonly waits?: boolean;
  readonly holding?: boolean;
  readonly count?: number;
  readonly drawnIds?: readonly string[];
  readonly omitted?: number;
  /** What moves the stars of this picture (engine/light/lens/shaders/stars.wgsl); null: nothing by a pixel. */
  readonly starBend?: StarBend | null;
  /** A sky to read by direction, for a part that bends rays. */
  sky?: SkyReader | null;
  /** All stars round the eye and how light slides, for a part that bends rays. */
  stars?: SkyStars | null;
  /** It is given back as soon as no scene in the picture wants it, and made again for the next one that does. */
  readonly brief?: true;
  destroy(): void;
}
/** The one order of parts, whatever the order they are asked in. */
export const ORDER = ['small', 'birth', 'mirage', 'living', 'corona', 'novashell', 'sun', 'giant', 'star', 'gassy', 'rings', 'feeding', 'neutron', 'hole', 'close', 'sunview', 'towns', 'thingsun', 'thrown', 'aurora', 'zodiac', 'bent', 'gas', 'tilted', 'ringforms', 'mist', 'fume'] as const;
const rank = (p: TracePart) => { const i = (ORDER as readonly string[]).indexOf(p.id); if (i < 0) throw new Error(`The body trace knows no part "${p.id}"`); return i; };
/** The name of a set of parts. */
export const partsKey = (parts: readonly TracePart[]) => [...parts].sort((a, b) => rank(a) - rank(b)).map(p => p.id).join('+');

/** Of two such parts both are drawn or neither: without the second the first would leave out what the scene is about. */
const TOGETHER = [['living', 'gas'], ['rings', 'ringforms'], ['rings', 'tilted']] as const;
function* subsets(wanted: readonly TracePart[]) {
  for (let m = 1; m < 1 << wanted.length; m++) yield partsKey(wanted.filter((_, i) => m >> i & 1));
}

export function readyFor(wanted: readonly TracePart[], ready: (key: string) => boolean, keys: Iterable<string> = subsets(wanted), before: readonly TracePart[] = []): TracePart[] {
  if (ready(partsKey(wanted))) return [...wanted];
  let best: TracePart[] = [], score = -1, kept = -1;
  const has = (list: readonly TracePart[], id: string) => list.some(p => p.id === id);
  for (const key of keys) {
    const ids = key.split('+'), set = wanted.filter(p => ids.includes(p.id));
    if (set.length !== ids.length || !ready(key)) continue;
    if (TOGETHER.some(([a, b]) => has(wanted, b) && has(set, a) !== has(set, b))) continue;
    const same = set.filter(p => has(before, p.id)).length;
    const worth = set.reduce((a, x) => a + ORDER.length - rank(x), 0);
    if (same > kept || same === kept && (worth > score || worth === score && key < partsKey(best))) {
      best = set; score = worth; kept = same;
    }
  }
  return best;
}

const MARK = /^([ \t]*)\/\/ #place (\w+)\n/gm;
/** The trace with these parts in it. */
export function withParts(marked: string, parts: readonly TracePart[] = []): string {
  parts.forEach(rank);
  const sorted = [...parts].sort((a, b) => rank(a) - rank(b)), found = [...marked.matchAll(MARK)].map(m => m[2]!);
  if (new Set(sorted.map(p => p.id)).size !== sorted.length) throw new Error('A part stands in the body trace twice');
  for (const p of Object.keys(PLACES)) if (found.filter(f => f === p).length !== 1) throw new Error(`The body trace has ${found.filter(f => f === p).length} places "${p}"`);
  for (const f of found) if (!(f in PLACES)) throw new Error(`The body trace names a place "${f}" that nobody knows`);
  for (const p of sorted) for (const place of Object.keys(p.at)) if (!(place in PLACES || place in INNER)) throw new Error(`"${p.id}" asks for a place "${place}"`);
  const lines = (place: Place, indent: string) => sorted.flatMap(p => p.at[place]?.split('\n') ?? []).map(l => `${indent}${l}\n`).join('');
  let shaded = '';
  // The function after the place `light_at` gives a sun's light by itself; the one that all others call puts the parts on it.
  const out = marked.replace(MARK, (_, indent: string, place: Place) => {
    if (place !== 'light_at') return lines(place, indent);
    return (shaded = lines(place, '  ')) && '// #bare\n';
  }).replace(/\/\/ #bare\nfn light_at\(/, 'fn light_bare(');
  if (shaded && !out.includes('fn light_bare(')) throw new Error('The place "light_at" does not stand before that function');
  const inside = (text: string) => text.replace(MARK, (_, indent: string, place: string) => { if (!(place in INNER)) throw new Error(`A part names a place "${place}" that nobody knows`); return lines(place as Place, indent); });
  const all = [...shaded ? [`fn light_at(p: BodyPoint, src: u32) -> Lit {\n  var l = light_bare(p, src);\n${shaded}  return l;\n}`] : [], ...sorted.some(p => p.tables) ? [tablesWgsl] : [], ...[...new Set(sorted.flatMap(p => [...p.shares ?? [], p.module]))].map(inside)];
  // Two parts that never stand in one scene may share a binding: they declare it by the same line, which is kept once.
  const had = new Set<string>(), whole = all.join('\n').replace(/^@group\(0\) @binding\(\d+\) var[^;]*;\n/gm, l => had.has(l) ? '' : (had.add(l), l));
  return all.length ? `${out}\n${whole}` : out;
}
