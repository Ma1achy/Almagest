import { broken } from '../../../core/result';
import { facesOf } from '../solid/geometry/bodies';
import type { Made } from '../../../makers/shared/records/things';
import { CORNER } from '../../../makers/life/flora/pack';
import { unfolded } from './ball';
import { cross, unit, type Vector3 } from '../solid/geometry/vec';
import { appearance, compareViews, identical, projection, sideFor, worst, type Surface } from './measure';

function unfold(word: number): Vector3 {
  return unfolded((word << 16 >> 16) / 32767, (word >> 16) / 32767);
}

function shoots({ words }: Made, herb: boolean) {
  const values = new Float32Array(words.buffer, words.byteOffset, words.length);
  const count = words[0]!, lists = words[2]!, start = words[3]!, puts = words[4]!;
  return Array.from({ length: count ? (start - lists) / count : 0 }, (_, i) => {
    const list = lists + count * i, ids = new Map<number, number>(), index: number[] = [];
    for (let j = list; j < list + count; j += 3) {
      if (words[j] === words[j + 1]) continue;
      for (let k = j; k < j + 3; k++) {
        const v = start + CORNER * words[k]!;
        if (!ids.has(v)) ids.set(v, ids.size);
        index.push(ids.get(v)!);
      }
    }
    const p = new Float32Array(3 * ids.size), light = new Float32Array(ids.size), twig = new Float32Array(ids.size), tip = new Uint8Array(ids.size);
    for (const [o, v] of ids) {
      p[3 * v] = values[o]!; p[3 * v + 1] = values[o + 1]!; p[3 * v + 2] = values[o + 2]!;
      twig[v] = Number((words[o + 4]! & 255) > 127); tip[v] = Number((words[o + 4]! & 255) > 25 && !twig[v]);
      light[v] = herb ? .35 + .65 * (words[o + 4]! >>> 24) / 255 : 1;
    }
    let largest = 0;
    for (let o = puts; o < words.length; o += 6) if ((words[o + 5]! >>> 16 & 255) === i)
      largest = Math.max(largest, (words[o + 5]! & 65535) * 4 / 65535);
    return { p, f: Uint32Array.from(index), light, twig, tip, largest };
  });
}

export function compareShoots(near: Made, other: Made, herb = false, partM = Infinity) {
  const full = shoots(near, herb), cut = shoots(other, herb);
  if (full.length !== cut.length) broken('Keep a matching set of plant forms at each level');
  return worst(full.map((a, i) => {
    const scale = a.largest;
    if (!scale) return;
    // source: MEASURED on a daisy (31 December 2026), the distance of each point to the nearest leaf took three quarters of the making and measuredM reads none of it for what stands in crowds
    const seen = appearance(a, cut[i]!, partM / scale), projectedM = seen.projectedM * scale;
    return { ...identical, ...seen, projectedM, appearanceM: seen.appearanceM * scale, lengthM: projectedM };
  }).filter(e => e !== undefined));
}

export function drawBunches(m: Made, draw: (s: Surface & { twig: Float32Array; tip: Uint8Array }) => void) {
  const forms = shoots(m, false), words = m.words, values = new Float32Array(words.buffer, words.byteOffset, words.length);
  const meshes = forms.map(({ p, f, light, twig, tip }) => ({ p: new Float32Array(p.length), f, light, twig, tip }));
  for (let o = words[4]!; o < words.length; o += 6) {
    const last = words[o + 5]!, size = (last & 65535) * 4 / 65535, variant = last >>> 16 & 255;
    if (!size) continue;
    const x = unfold(words[o + 4]!), z = unfold(words[o + 3]!), y = cross(z, x);
    const { p: local } = forms[variant]!, mesh = meshes[variant]!;
    for (let i = 0; i < local.length; i += 3) for (let k = 0; k < 3; k++)
      mesh.p[i + k] = values[o + k]! + size * (x[k]! * local[i]! + y[k]! * local[i + 1]! + z[k]! * local[i + 2]!);
    mesh.light.fill(.25 + .75 * (last >>> 28) / 15);
    draw(mesh);
  }
}
export function placesOn(m: Made, count: number, blades = false): { readonly places: { readonly at: Vector3; readonly axis: Vector3; readonly faces: Vector3; readonly open: number; readonly tip: boolean }[]; readonly areaM2: number } {
  const forms = shoots(m, false).map(({ p, f, twig, tip }) => {
    const until: number[] = [], middles: number[] = [], normals: number[] = [], ways: number[] = [], tips: boolean[] = [];
    let all = 0;
    for (let t = 0; t < f.length; t += 3) {
      const [a, b, c] = [f[t]!, f[t + 1]!, f[t + 2]!], side = (v: number) => [0, 1, 2].map(k => p[3 * v + k]! - p[3 * a + k]!) as Vector3;
      const n = cross(side(b), side(c)), long = Math.hypot(...n);
      if (!twig[a]) all += long / 2;
      normals.push(...n.map(v => v / (long || 1)));
      const edges = [side(b), side(c), [0, 1, 2].map(k => p[3 * c + k]! - p[3 * b + k]!) as Vector3], longest = edges.reduce((x, y) => Math.hypot(...y) > Math.hypot(...x) ? y : x);
      ways.push(...unit(longest)); tips.push(!!tip[a]);
      until.push(all); middles.push(...[0, 1, 2].map(k => (p[3 * a + k]! + p[3 * b + k]! + p[3 * c + k]!) / 3));
    }
    return { until, middles, normals, ways, tips, all };
  }), { words } = m, values = new Float32Array(words.buffer, words.byteOffset, words.length), puts: number[] = [], until: number[] = [];
  let all = 0;
  for (let o = words[4]!; o < words.length; o += 6) { const last = words[o + 5]!, size = (last & 65535) * 4 / 65535; if (!size) continue; all += size ** 2 * forms[last >>> 16 & 255]!.all; puts.push(o); until.push(all); }
  const find = (sums: readonly number[], want: number) => { let low = 0, high = sums.length - 1; while (low < high) { const mid = low + high >> 1; if (sums[mid]! < want) low = mid + 1; else high = mid; } return low; };
  // source: Roberts (2018), the sequence of the golden ratio, whose first few are spread as evenly as all of them
  return { areaM2: all, places: all ? Array.from({ length: count }, (_, i) => {
    const o = puts[find(until, (0.5 + 0.6180339887 * i) % 1 * all)]!, last = words[o + 5]!, size = (last & 65535) * 4 / 65535, form = forms[last >>> 16 & 255]!, t = find(form.until, (0.5 + 0.7548776662 * i) % 1 * form.all), x = unfold(words[o + 4]!), z = unfold(words[o + 3]!), y = cross(z, x), turned = (of: readonly number[]) => [0, 1, 2].map(k => x[k]! * of[3 * t]! + y[k]! * of[3 * t + 1]! + z[k]! * of[3 * t + 2]!) as Vector3, middle = turned(form.middles);
    return { at: [0, 1, 2].map(k => values[o + k]! + size * middle[k]!) as Vector3, axis: blades ? turned(form.ways) : z, faces: turned(form.normals), open: (last >>> 28) / 15, tip: form.tips[t]! };
  }) : [] };
}

type Layers = ReturnType<typeof projection>[];
const layers = new WeakMap<Made, Layers>();
function visible(m: Made, wood: Made, reachM: number, side: number, reuse = false): ReturnType<Layers[number]['sum']>[] {
  const views = [0, 1, 2].map(axis => projection(side, [0, 0, reachM / 2], 2 * reachM, axis)), saved = layers.get(m);
  if (saved) views.forEach((v, i) => { v.depth.set(saved[i]!.depth); v.light.set(saved[i]!.light); });
  else {
    drawBunches(m, s => { for (const v of views) v.draw(s); });
    if (reuse) { layers.set(m, views); return visible(m, wood, reachM, side); }
  }
  const trunk = facesOf(wood, CORNER);
  return views.map(view => { view.draw(trunk); return view.sum(); });
}
const crowns = new WeakMap<Made, WeakMap<Made, ReturnType<typeof visible>>>();
export function compareCrowns(near: Made, other: Made, nearWood: Made, otherWood: Made, reachM: number, partM: number) {
  const side = sideFor(2 * reachM, partM);
  const known = crowns.get(near) ?? new WeakMap<Made, ReturnType<typeof visible>>(), full = known.get(nearWood) ?? visible(near, nearWood, reachM, side, true);
  crowns.set(near, known.set(nearWood, full));
  const far = visible(other, otherWood, reachM, side), views = compareViews(full.map((v, i) => [v, far[i]!]), 2 * reachM / side);
  // source: MEASURED on six trees (1 January 2027), the distance of each point to the nearest leaf took half the making and measuredM reads none of it for what stands in crowds
  return { ...identical, ...views, lengthM: views.projectedM };
}
