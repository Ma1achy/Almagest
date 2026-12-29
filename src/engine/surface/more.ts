/**
 * What the host's shaders have more for kinds that ask for it (GpuPart). A kind without either has their plain text.
 * `sky`: the share of the sky that a corner sees goes with its normal through the picture of samples, and dims what sky and ground give it. Suns and lamps are not touched.
 * `panes`: a pane is drawn into one of a pixel's four samples alone, so that what is behind it is drawn too. In the light it stands for the whole pixel: what it mirrors counts four
 * times, and the light of the same kind from behind it is dimmed to what the glass lets through of it, tint and all. What is of another kind behind it, a tree or the sky, keeps the
 * three quarters that its samples have: clear glass lets through about as much. In the sun's own picture panes are left out, so that the sun comes in.
 */
import type { GpuPart } from '../kind';

type Swap = readonly [from: string, to: string];
const swaps = (text: string, all: readonly Swap[]): string => all.reduce((t, [from, to]) => { if (t.split(from).length !== 2) throw new Error(`The text has no single "${from}"`); return t.replace(from, () => to); }, text);

const OWN = '  @location(4) @interpolate(flat) own: f32,\n', PASS = '  o.own = c.own;\n', LAST = 'uv & 0xffffu, uv >> 16u));';
const SEE_SKY: readonly Swap[] = [
  [OWN, `${OWN}  @location(5) @interpolate(perspective, centroid) sky: f32,\n`],
  [PASS, `${PASS}  o.sky = corner_sky;\n`],
  ['  let n = pack2x16snorm(folded(c.n + vec3f(0.0, 0.0, 1e-20)));\n', '  let n = short_word(c.n + vec3f(0.0, 0.0, 1e-20), c.sky);\n'],
];
const SEE_PANES: readonly Swap[] = [
  [OWN, `${OWN}  @location(6) @interpolate(flat) pane: u32,\n`],
  [PASS, `${PASS}  o.pane = u32(corner_pane);\n`],
  ['struct Seen { @location(0) what: vec4u, @location(1) form: vec4u }', 'struct Seen { @location(0) what: vec4u, @location(1) form: vec4u, @builtin(sample_mask) mask: u32 }'],
  ['  let uv = pack2x16float(c.uv);\n', '  let uv = pack2x16float(c.uv);\n  let at = vec2u(c.at.xy);\n'],
  [LAST, 'uv & 0xffffu, uv >> 16u), select(15u, 1u << ((at.x + 2u * at.y) & 3u), c.pane == 1u));'],
];
export const seeWith = (k: GpuPart, text: string): string => swaps(text, [...k.sky ? SEE_SKY : [], ...k.panes ? SEE_PANES : []]);
export const shadeWith = (k: GpuPart, text: string): string => k.panes ? swaps(text, [['  let p = it.at + it.x', '  if (corner_pane) { return vec4f(0.0, 0.0, -1.0, 1.0); }\n  let p = it.at + it.x']]) : text;

/**
 * What stands round a corner hides the rest of the sky, and sends on some of the light that it has itself. How much that is follows from the same number, as in a hollow whose mouth is the
 * share of the sky: sun and sky come in by the mouth and go about in it, each wall giving back HOLLOW of them.
 */
const HOLLOW = 0.45, SKY = '  sum += matter_sky(skin, sky * tilt + thrown * (1.0 - tilt) * dip * dip, out);\n';
export const itemWith = (k: GpuPart, text: string): string => k.sky ? swaps(text, [[SKY, `  let hidden = 1.0 - corner_sky;
  sum += matter_sky(skin, corner_sky * (sky * tilt + thrown * (1.0 - tilt) * dip * dip) + hidden * ${HOLLOW} * corner_sky / (1.0 - ${HOLLOW} * hidden) * select(ground + sky, ground, above > 0.0), out);
`], ['matter_sky_behind(skin, sky', 'matter_sky_behind(skin, corner_sky * sky']]) : text;

const MATTER = '    let m = K_matter(it, hit,', FAR = '    let t = along * len / 1000.0;\n';
const LIGHT_SKY: readonly Swap[] = [
  ['    normal[s] = unfolded(unpack2x16snorm(form[s].x | (form[s].y << 16u)));\n', '    normal[s] = short_way(form[s].x | (form[s].y << 16u));\n'],
  [MATTER, '    corner_sky = f32(form[s].y >> 8u) / 255.0;\n    let m = K_matter(it, hit,'],
];
const LIGHT_PANES: readonly Swap[] = [
  ['  var sum = vec3f(0.0);\n', '  var sum = vec3f(0.0);\n  var each: array<vec3f, 4>;\n  var away: array<f32, 4>;\n  var glass = vec4f(0.0);   // what the nearest pane lets through, and how far it is\n'],
  ['    let off = p - it.at;\n', '    let off = p - it.at;\n    pane_through = vec3f(0.0);\n'],
  [FAR, `${FAR}    if (any(pane_through > vec3f(0.0))) {
      // Aslant more is mirrored, and less goes through.
      let q = 1.0 - clamp(abs(dot(it.x * m.n.x + it.y * m.n.y + it.z * m.n.z, d)), 0.0, 1.0);
      weight *= 4.0;
      if (glass.w == 0.0 || t < glass.w) { glass = vec4f(pane_through * (1.0 - q * q * q * q * q) / 0.75, t); }
    }
`],
  ['    sum += weight * it.shown * light;\n  }\n', '    each[s] = weight * it.shown * light;\n    away[s] = t;\n  }\n  for (var s = 0; s < 4; s++) { if (what[s].x != 0u) { sum += each[s] * select(vec3f(1.0), glass.rgb, glass.w > 0.0 && away[s] > glass.w); } }\n'],
];
export const lightWith = (k: GpuPart, text: string): string => swaps(text, [...k.sky ? LIGHT_SKY : [], ...k.panes ? LIGHT_PANES : []]);
