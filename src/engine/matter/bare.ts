import { NONE, type Matter, type MaterialRow, type V3 } from '../../core/matter-types';

/** The bare material, before its family says how its pieces lie: twin of matter_of in matter.wgsl. */
export const matterOf = (r: MaterialRow, n: V3): Matter => ({ sub: [...r.sub], share: [...r.share], n, rough: r.rough, kelvin: 0, shade: 1, open: 1, wet: 0,
  film: r.film, filmUm: r.filmUm, thickM: r.thickM, below: NONE, lamp: [0, 0] });

/**
 * Two matters side by side in one pixel, `top` on the share `w` of it: moss on bark, dust on stone, bare metal in worn paint. Twin of matter_over in matter.wgsl. What
 * they send back together is exact while they have no more than four substances between them; of more, the smallest shares go and the others take their place.
 */
export function matterOver(under: Matter, top: Matter, w: number): Matter {
  if (w <= 0) return under;
  if (w >= 1) return top;
  // Each side's grey factor goes with its shares, or the darker one would darken both.
  const a = (1 - w) * under.shade, b = w * top.shade, all: [number, number][] = under.sub.map((s, i) => [s, s === NONE ? 0 : a * under.share[i]!]);
  top.sub.forEach((s, i) => {
    const more = s === NONE ? 0 : b * top.share[i]!, had = all.slice(0, 4).find(x => x[0] === s && x[1] > 0);
    if (had) had[1] += more; else all.push([s, more]);
  });
  // The four largest are kept.
  all.sort((x, y) => y[1] - x[1]).splice(4);
  const sum = all.reduce((t, x) => t + x[1], 0) || 1, more = w > 0.5 ? top : under, mix = (x: number, y: number) => x + (y - x) * w, n = under.n.map((x, i) => mix(x, top.n[i]!)), l = Math.hypot(...n) || 1;
  const four = <T>(f: (i: number) => T) => [f(0), f(1), f(2), f(3)] as [T, T, T, T];
  return { sub: four(i => all[i]![1] > 0 ? all[i]![0] : NONE), share: four(i => all[i]![1] / sum), n: [n[0]! / l, n[1]! / l, n[2]! / l], rough: mix(under.rough, top.rough), kelvin: under.kelvin > 0 && top.kelvin > 0 ? mix(under.kelvin, top.kelvin) : more.kelvin,
    shade: a + b, open: mix(under.open, top.open), wet: mix(under.wet, top.wet), film: more.film, filmUm: more.filmUm, thickM: more.thickM, below: more.below, lamp: [w * top.lamp[1] > (1 - w) * under.lamp[1] ? top.lamp[0] : under.lamp[0], mix(under.lamp[1], top.lamp[1])] };
}
