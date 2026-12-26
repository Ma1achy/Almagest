/**
 * What the host's shaders have more for kinds that ask for it (GpuPart). A kind without either has their plain text.
 * `sky`: the share of the sky that a corner sees goes with its normal through the picture of samples, and dims what sky and ground give it. Suns and lamps are not touched.
 * `panes`: a pane is drawn into one of a pixel's four samples alone, so that what is behind it is drawn too. In the light it stands for the whole pixel: what it mirrors counts four
 * times, and the light of the same kind from behind it is dimmed to what the glass lets through of it, tint and all. What is of another kind behind it, a tree or the sky, keeps the
 * three quarters that its samples have: clear glass lets through about as much. Films (see-film.wgsl) stand for a whole pixel already and take samples away: a pane stands for `solid` of them. In the sun's own picture panes are left out, so that the sun comes in. What a pane mirrors is an even
 * sky at first; the way of its ray is noted behind the strip's light, and mirror.wgsl puts in what is there, as it does for still water.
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
const HOLLOW = 0.45, SKY = '  let even = sky * tilt + thrown * (1.0 - tilt) * dip * dip;\n';
const MIRRORS = '  sum += matter_sky(skin, ';
export const itemWith = (k: GpuPart, text: string): string => { const t = skyWith(k, text); return k.panes ? `var<private> pane_sky: vec3f = vec3f(0.0);\n${swaps(t, [[MIRRORS, '  pane_sky = sum;\n' + MIRRORS], ['\n  if (any(skin.through > vec3f(0.0)))', '\n  pane_sky = sum - pane_sky;\n  if (any(skin.through > vec3f(0.0)))']])}` : t; };
const skyWith = (k: GpuPart, text: string): string => k.sky ? swaps(text, [[SKY, `  let hidden = 1.0 - corner_sky;
  let even = corner_sky * (sky * tilt + thrown * (1.0 - tilt) * dip * dip) + hidden * ${HOLLOW} * corner_sky / (1.0 - ${HOLLOW} * hidden) * select(ground + sky, ground, above > 0.0);
`], ['matter_sky_behind(skin, sky', 'matter_sky_behind(skin, corner_sky * sky']]) : text;

const MATTER = '    let m = K_matter(it, hit,', FAR = '    let t = along * len / 1000.0;\n';
const LIGHT_SKY: readonly Swap[] = [
  ['    normal[s] = unfolded(unpack2x16snorm(form[s].x | (form[s].y << 16u)));\n', '    normal[s] = short_way(form[s].x | (form[s].y << 16u));\n'],
  [MATTER, '    corner_sky = f32(form[s].y >> 8u) / 255.0;\n    let m = K_matter(it, hit,'],
];
const LIGHT_PANES: readonly Swap[] = [
  ['  var sum = vec3f(0.0);\n', '  var sum = vec3f(0.0);\n  var each: array<vec3f, 4>;\n  var away: array<f32, 4>;\n  var glass = vec4f(0.0);   // what the nearest pane lets through, and how far it is\n  var sent = vec3f(0.0);\n  var sent_share = 0.0;\n  var sent_sky = vec3f(0.0);\n'],
  ['    let off = p - it.at;\n', '    let off = p - it.at;\n    pane_through = vec3f(0.0);\n    var nearest = false;\n'],
  [FAR, `${FAR}    if (any(pane_through > vec3f(0.0))) {
      // Aslant more is mirrored, and less goes through.
      let q = 1.0 - clamp(abs(dot(it.x * m.n.x + it.y * m.n.y + it.z * m.n.z, d)), 0.0, 1.0);
      weight *= max(solid, 1.0);
      if (glass.w == 0.0 || t < glass.w) {
        let grow = q * q * q * q * q;
        glass = vec4f(pane_through * (1.0 - grow) * max(solid, 1.0) / max(solid - 1.0, 1.0), t);
        let n = normalize(it.x * m.n.x + it.y * m.n.y + it.z * m.n.z);
        let first = dot(maker_mirror, vec3f(1.0 / 3.0));
        sent = d - 2.0 * dot(d, n) * n;
        sent_share = min(weight, 1.0) * it.shown * (first + (1.0 - first) * grow);
        nearest = true;
      }
    }
`],
  ['light *= passes + u.lets * under_leaves(view.sea.rgb, (t - far) * 1000.0, u); }\n', 'let lets = passes + u.lets * under_leaves(view.sea.rgb, (t - far) * 1000.0, u); light *= lets; pane_sky *= lets; }\n'],
  ['      light = light * water.left + water.light;\n', '      light = light * water.left + water.light;\n      pane_sky *= water.left;\n'],
  ['      light = light * haze.soft + haze.light;\n', '      light = light * haze.soft + haze.light;\n      pane_sky *= haze.soft;\n'],
  ['    sum += weight * it.shown * light;\n  }\n', '    if (nearest) { sent_sky = weight * it.shown * pane_sky; }\n    each[s] = weight * it.shown * light;\n    away[s] = t;\n  }\n  for (var s = 0; s < 4; s++) { if (what[s].x != 0u) { sum += each[s] * select(vec3f(1.0), glass.rgb, glass.w > 0.0 && away[s] > glass.w) * select(1.0, max(solid - 1.0, 1.0) / max(solid, 1.0), film[s] > 0.0 && glass.w > 0.0 && away[s] > glass.w); } }\n'],
  // The way in 12 bits each way and the root of the share in 8, as world.wgsl notes the water's (mirrored_word).
  ['  sum *= view.omega / (len * len * len);\n', `  sum *= view.omega / (len * len * len);
  if (sent_share > 0.0) {
    let o = 3u * part.all + word;
    let e = vec2u(clamp(folded(sent) * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)) * 4095.0 + 0.5);
    strip_light[o] = e.x | (e.y << 12u) | (u32(sqrt(clamp(sent_share, 0.0, 1.0)) * 255.0 + 0.5) << 24u);
    strip_light[o + 1u] = pack_light(sent_sky * view.omega / (len * len * len));
    strip_light[5u * part.all + word / 2u] = pack_share(vec3f(sent_share));
  }
`],
];
const LIT_THERE = 'it.rise_km + dot(own, it.up) / 1000.0, d);\n';
/** `gloss`: what a smooth face mirrors is noted as a pane's is, where the pixel has no pane: of its samples the one that mirrors most. */
const LIGHT_GLOSS: readonly Swap[] = [
  ['  var sum = vec3f(0.0);\n', '  var sum = vec3f(0.0);\n  var gloss = vec3f(0.0);\n  var gloss_sky = vec3f(0.0);\n  var gloss_way = vec3f(0.0);\n'],
  [LIT_THERE, `${LIT_THERE}    let shines = (far <= 0.0 || t < far) && !item_wet(it.body, -0.001 * deep_eye_m(balls[it.body])) && dot(weight * it.shown * gloss_share, vec3f(1.0)) > max(dot(gloss, vec3f(1.0)), 0.03);
    if (shines) { gloss = weight * it.shown * gloss_share; gloss_sky = weight * it.shown * gloss_even; gloss_way = d - 2.0 * dot(d, gloss_n) * gloss_n; }
`],
  ['      light = light * haze.soft + haze.light;\n', '      light = light * haze.soft + haze.light;\n      if (shines) { gloss *= haze.soft; gloss_sky *= haze.soft; }\n'],
  ['  sum *= view.omega / (len * len * len);\n', `  sum *= view.omega / (len * len * len);
  if (any(gloss > vec3f(0.0))) {
    let o = 3u * part.all + word;
    let e = vec2u(clamp(folded(gloss_way) * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)) * 4095.0 + 0.5);
    strip_light[o] = e.x | (e.y << 12u) | (u32(sqrt(clamp(max(gloss.x, max(gloss.y, gloss.z)), 0.0, 1.0)) * 255.0 + 0.5) << 24u);
    strip_light[o + 1u] = pack_light(gloss_sky * view.omega / (len * len * len));
    strip_light[5u * part.all + word / 2u] = pack_share(gloss);
  }
`],
];
const VEIL: readonly Swap[] = [[LIT_THERE, `${LIT_THERE}    light = K_veil(it, m, light, p, d, along * len);\n`]];
export const lightWith = (k: GpuPart, text: string): string => swaps(text, [...k.sky ? LIGHT_SKY : [], ...k.panes ? LIGHT_PANES : [], ...k.veil ? VEIL : [], ...k.gloss ? LIGHT_GLOSS : []]);
/** The mirror's text where panes are noted too (panes.wgsl): they are things, so they may stand before water, and what they show may be mirrored in another. */
export const mirrorWith = (text: string): string => swaps(text, [
  ['    if (textureLoad(water_mirror, vec2u(q), 0).x != 0u) { continue; }', '    let there = textureLoad(water_mirror, vec2u(q), 0).x;\n    if (there != 0u && (there & 0x1000000u) == 0u) { continue; }'],
  ['far > own * 0.9999)', '((water.x & 0x1000000u) != 0u || far > own * 0.9999))'],
  ['@group(1) @binding(5) var body_dist', '@group(1) @binding(6) var mirror_tint: texture_2d<u32>;   // of a thing that mirrors, its share in each band\n@group(1) @binding(5) var body_dist'],
  ['    var shares = vec3f(share);\n', '    var shares = vec3f(share);\n    let tint = textureLoad(mirror_tint, id, 0).x;\n    if (tint != 0u) { shares = unpack_share(tint); }\n'],
  // Past the picture and the list a thing mirrors the sky, or the world under it, as they stand there.
  ['    if (hidden > 0.0) {', '    if (tint != 0u && hidden < 1.0) { light += (1.0 - hidden) * mirror_open(p, way, d, unpack_light(water.y) / unit_, shares) * unit_; hidden = 1.0; }\n    if (hidden > 0.0) {'],
]);
