import { broken } from '../../../core/result';
import { facesOf } from '../solid/geometry/bodies';
import type { Made } from '../../../makers/shared/records/things';
import { CORNER } from '../../../makers/life/flora/pack';
import { unfolded } from './ball';
import { cross, type Vector3 } from '../solid/geometry/vec';
import { appearance, compareViews, identical, measure, projection, worst, type Surface } from './measure';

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
    const p = new Float32Array(3 * ids.size), light = new Float32Array(ids.size), twig = new Float32Array(ids.size);
    for (const [o, v] of ids) {
      p[3 * v] = values[o]!; p[3 * v + 1] = values[o + 1]!; p[3 * v + 2] = values[o + 2]!;
      twig[v] = Number((words[o + 4]! & 255) > 127);
      light[v] = herb ? .35 + .65 * (words[o + 4]! >>> 24) / 255 : 1;
    }
    let largest = 0;
    for (let o = puts; o < words.length; o += 6) if ((words[o + 5]! >>> 16 & 255) === i)
      largest = Math.max(largest, (words[o + 5]! & 65535) * 4 / 65535);
    return { p, f: Uint32Array.from(index), light, twig, largest };
  });
}

export function compareShoots(near: Made, other: Made, herb = false) {
  const full = shoots(near, herb), cut = shoots(other, herb);
  if (full.length !== cut.length) broken('Keep a matching set of plant forms at each level');
  return worst(full.map((a, i) => {
    const scale = a.largest;
    if (!scale) return;
    // source: MEASURED on a daisy (31 December 2026), the distance of each point to the nearest leaf took three quarters of the making and measuredM reads none of it for what stands in crowds
    const seen = appearance(a, cut[i]!), projectedM = seen.projectedM * scale;
    return { ...identical, ...seen, projectedM, appearanceM: seen.appearanceM * scale, lengthM: projectedM };
  }).filter(e => e !== undefined));
}

export function drawBunches(m: Made, draw: (s: Surface & { twig: Float32Array }) => void) {
  const forms = shoots(m, false), words = m.words, values = new Float32Array(words.buffer, words.byteOffset, words.length);
  const meshes = forms.map(({ p, f, light, twig }) => ({ p: new Float32Array(p.length), f, light, twig }));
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

const layers = new WeakMap<Made, ReturnType<typeof projection>[]>();
function visible(m: Made, wood: Made, reachM: number, reuse = false): { surface: Surface; views: ReturnType<ReturnType<typeof projection>['sum']>[] } {
  const views = [0, 1, 2].map(axis => projection(96, [0, 0, reachM / 2], 2 * reachM, axis, true));
  const saved = layers.get(m);
  if (saved) views.forEach((v, i) => {
    v.depth.set(saved[i]!.depth);
    v.light.set(saved[i]!.light);
    v.visible!.set(saved[i]!.visible!);
  });
  else {
    drawBunches(m, s => { for (const v of views) v.draw(s); });
    if (reuse) {
      layers.set(m, views);
      return visible(m, wood, reachM);
    }
  }
  const trunk = facesOf(wood, CORNER);
  for (const view of views) view.draw(trunk);
  const p: number[] = [];
  for (const { visible, depth } of views) for (let i = 0; i < depth.length; i++) if (depth[i]! > -Infinity)
    for (let k = 0; k < 9; k++) p.push(visible![9 * i + k]!);
  return { surface: { p: Float32Array.from(p), f: Uint32Array.from({ length: p.length / 3 }, (_, i) => i) }, views: views.map(v => v.sum()) };
}
const crowns = new WeakMap<Made, ReturnType<typeof visible>>();
export function compareCrowns(near: Made, other: Made, nearWood: Made, otherWood: Made, reachM: number) {
  const full = crowns.get(near) ?? visible(near, nearWood, reachM, true);
  crowns.set(near, full);
  const far = visible(other, otherWood, reachM);
  const views = compareViews(full.views.map((v, i) => [v, far.views[i]!]), 2 * reachM / 96);
  return measure(full.surface, far.surface, 2048, views);
}
