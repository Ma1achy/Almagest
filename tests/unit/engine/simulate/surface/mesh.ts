import type { Tree } from '../../../../../src/engine/simulate/life/tree/record';
import { limbSurface, spraySurface } from '../../../../../src/engine/simulate/life/tree/drawn';
import { SPRAY_STEPS, spraySizes } from '../../../../../src/engine/simulate/life/tree/sprays';
import { strokesReachM } from '../../../../../tools/measure/herbs/reach';
import { expect } from 'vitest';
import type { Entry } from '../../../../../src/engine/run/things/items';
import { spray, STANDS } from '../../../../../src/engine/simulate/life/tree/form';
import type { Made } from '../../../../../src/makers/shared/records/things';
import { CORNER, HEAD_WORDS } from '../../../../../src/makers/life/flora/pack';
import { cross, dot, unit, type Vector3 } from '../../../../../src/ui/flight/travel';

function axis(word: number): Vector3 {
  // source: kind.wgsl unfolded(unpack2x16snorm(word)).
  const x = (word << 16 >> 16) / 32767, y = (word >> 16) / 32767;
  const z = 1 - Math.abs(x) - Math.abs(y), fold = Math.max(0, -z);
  return unit([x + (x >= 0 ? -fold : fold), y + (y >= 0 ? -fold : fold), z]);
}

function axes(words: Uint32Array, at: number) {
  const z = axis(words[at + 3]!), x = axis(words[at + 4]!);
  const skew = Math.abs(dot(x, z));
  // source: two octahedral axes, two rounded signed 16-bit coordinates each, unfolded before normalisation.
  if (!(skew < 8 / 32767)) throw new Error(`Skew ${skew} at word ${at}`);
  return { x, y: cross(z, x), z, stretch: Math.sqrt(1 + skew) };
}

function checkFaces(points: Float32Array, list: Uint32Array) {
  const count = points.length / CORNER;
  expect(Number.isInteger(count)).toBe(true);
  expect(list.length % 3).toBe(0);
  let radiusM = 0;
  for (let i = 0; i < points.length; i += CORNER)
    radiusM = Math.max(radiusM, Math.hypot(points[i]!, points[i + 1]!, points[i + 2]!));
  expect(Number.isFinite(radiusM)).toBe(true);
  const longest = new Float64Array(count), next = new Float64Array(count);
  const sides = new Float64Array(list.length / 3);
  const edge = (a: number, b: number) => {
    const i = a * CORNER, j = b * CORNER;
    return (points[i]! - points[j]!) ** 2 + (points[i + 1]! - points[j + 1]!) ** 2 + (points[i + 2]! - points[j + 2]!) ** 2;
  };
  for (let i = 0; i < list.length; i += 3) {
    const a = list[i]!, b = list[i + 1]!, c = list[i + 2]!;
    if (Math.max(a, b, c) >= count) throw new Error(`Triangle ${i / 3} outside ${count} corners`);
    const side = sides[i / 3] = Math.max(edge(a, b), edge(b, c), edge(c, a));
    for (let j = i; j < i + 3; j++) {
      const v = list[j]!;
      next[v] = Math.max(next[v]!, Math.min(side, longest[v]!));
      longest[v] = Math.max(longest[v]!, side);
    }
  }
  let ratio = 1;
  for (let i = 0; i < list.length; i += 3) {
    const side = sides[i / 3]!;
    let neighbour = 0;
    for (let j = i; j < i + 3; j++) {
      const v = list[j]!;
      neighbour = Math.max(neighbour, longest[v] === side ? next[v]! : longest[v]!);
    }
    if (neighbour) ratio = Math.max(ratio, Math.sqrt(side / neighbour));
  }
  return { radiusM, ratio };
}

function bunchBounds(made: Made, entry: Entry, mesh: number) {
  const { words, index } = made, f = new Float32Array(words.buffer, words.byteOffset, words.length);
  const most = words[0]!, each = words[1]!, lists = words[2]!, corners = words[3]!, puts = words[4]!, count = words[5]!;
  expect(lists).toBe(HEAD_WORDS);
  expect(puts + 6 * count).toBe(words.length);
  expect(index.length).toBe(each * most);
  expect(index.every((v, i) => v === i)).toBe(true);
  const faces = checkFaces(f.subarray(corners, puts), words.subarray(lists, corners));
  const groups = entry.item.groups!.filter(g => g.mesh === mesh);
  const radiiM: number[] = [];
  for (let i = 0; i < count; i++) {
    const at = puts + 6 * i, last = words[at + 5]!, variant = last >>> 16 & 255;
    const size = (last & 65535) * 4 / 65535;
    const place: Vector3 = [f[at]!, f[at + 1]!, f[at + 2]!];
    const group = groups[Math.floor(i / each)];
    const origin = group?.at ?? [0, 0, 0];
    const distanceM = Math.hypot(...place.map((v, k) => v - origin[k]!));
    const first = lists + variant * most;
    if (first + most > corners) throw new Error(`Missing variant ${variant}`);
    let reachM = distanceM;
    if (size) {
      const { x, y, z, stretch } = axes(words, at);
      const boundM = distanceM + size * stretch * faces.radiusM;
      if (group && boundM <= group.reachM) reachM = boundM;
      else for (let j = first; j < first + most; j++) {
        const o = corners + CORNER * words[j]!;
        const p = place.map((v, k) => v - origin[k]! + size * (x[k]! * f[o]! + y[k]! * f[o + 1]! + z[k]! * f[o + 2]!));
        reachM = Math.max(reachM, Math.hypot(...p));
      }
    }
    if (!Number.isFinite(reachM) || group && reachM > group.reachM)
      throw new Error(`${entry.key} put ${i} reaches ${reachM} of ${group?.reachM} m`);
    radiiM.push(reachM);
  }
  if (mesh) {
    expect(count).toBe(groups.length * each);
    for (const group of groups) {
      const radiusM = Math.hypot(...group.at) + group.reachM;
      expect(radiusM).toBeLessThanOrEqual(entry.reachM / entry.item.size! * (1 + 4 * Number.EPSILON));
    }
  }
  return { ratio: faces.ratio, radiiM };
}

function checkFarWood({ words, index }: Made, entries: Entry[], pixelM: (e: Entry) => number) {
  const f = new Float32Array(words.buffer, words.byteOffset, words.length);
  const blades = words[0]!, forms = words[1]!, bodies = words[2]!, start = words[3]!;
  expect(start).toBe(bodies + 8 * forms);
  expect(words.length).toBe(start + 6 * forms * blades);
  expect(index.length).toBe(12 + 6 * blades);
  expect(index.every((v, i) => v === i)).toBe(true);
  for (const spec of entries[0]!.kind.levels.slice(1)) {
    expect(spec.corners).toBeLessThanOrEqual(index.length);
    expect(spec.corners! % 3).toBe(0);
  }
  const offsetsM = Array.from({ length: forms }, (_, form) => {
    const at = bodies + 8 * form;
    expect(f.subarray(at, at + 5).every(Number.isFinite)).toBe(true);
    return Array.from({ length: blades }, (_, i) => {
      const o = start + 6 * (form * blades + i), { x, y, z } = axes(words, o);
      // source: far-wood/wood.wgsl. Side decreases with count, and increases while the last blade unfolds.
      const count = Math.max(24, i + 1);
      const thin = 1 - .29 * Math.min(1.3, Math.max(0, Math.log2(200 / count) / 2.32));
      const sideM = Math.sqrt(thin * f[at + 4]! / count);
      const variant = (words[o + 5]! >>> 16) & 3;
      const corner = (a: number, b: number, c: number) =>
        x.map((v, k) => sideM * (a * v + b * y[k]! + c * z[k]!)) as Vector3;
      return Array.from({ length: 6 }, (_, at) => corner(...spray(at, variant) as [number, number, number]));
    });
  });
  for (const e of entries) {
    let n = 0, reachM = 0;
    for (const group of e.item.groups!) {
      let extentM = 0;
      for (let j = 0; j < group.count; j++) {
        const p = e.item.pieces![n++], size = p.size, form = p.far;
        if (!(size > 0 && Number.isFinite(size + p.turn) && form >= 0 && form < forms)) throw new Error(e.key);
        const c = Math.cos(p.turn), s = Math.sin(p.turn);
        const x = p.at[0] - group.at[0], y = p.at[1] - group.at[1], z = p.at[2] - group.at[2];
        const at = bodies + 8 * form;
        const more = Math.round(p.more * 31) / 31, scale = size * Math.sqrt(more * (1 - e.item.data.bare));
        const widthM = Math.max(size * f[at + 3]!, .4 * pixelM(e));
        const trunkM = Math.hypot(size * (.45 * f[at]! + .55 * f[at + 1]!), widthM * 1.15);
        extentM = Math.max(extentM, Math.hypot(x, y, z) + trunkM);
        reachM = Math.max(reachM, Math.hypot(...p.at) + trunkM);
        for (let i = 0; i < blades; i++) {
          const o = start + 6 * (form * blades + i);
          const dx = x + size * (c * f[o]! - s * f[o + 1]!);
          const dy = y + size * (s * f[o]! + c * f[o + 1]!);
          const dz = z + size * f[o + 2]!;
          for (const corner of offsetsM[form]![i]!) {
            const u = dx + scale * (c * corner[0] - s * corner[1]);
            const v = dy + scale * (s * corner[0] + c * corner[1]);
            const w = dz + scale * corner[2];
            extentM = Math.max(extentM, Math.hypot(u, v, w));
            reachM = Math.max(reachM, Math.hypot(u + group.at[0], v + group.at[1], w + group.at[2]));
          }
        }
      }
      expect(extentM, e.key).toBeLessThanOrEqual(group.reachM);
    }
    expect(reachM, e.key).toBeLessThanOrEqual(e.reachM);
  }
}

export function checkMesh(name: string, made: Made, entries: Entry[], pixelM: (e: Entry) => number) {
  const first = entries[0]!;
  if (name === 'forms') {
    checkFarWood(made, entries, pixelM);
    return 1;
  }
  if (name.startsWith('wood')) {
    const faces = checkFaces(new Float32Array(made.words.buffer), made.index);
    for (const e of entries) expect(faces.radiusM * e.item.size!, e.key).toBeLessThanOrEqual(e.reachM);
    return faces.ratio;
  }
  if (name === 'strokes') {
    const radiusM = Math.max(...strokesReachM(made));
    expect(radiusM).toBeGreaterThan(0);
    for (const e of entries) for (const p of e.item.pieces!)
      expect(Math.hypot(...p.at) + radiusM * p.size * (p.wide ?? 1), e.key + ' its strokes').toBeLessThanOrEqual(e.reachM);
    return 1;
  }
  if (name === 'boughs' || name === 'sprays') {
    const { form, crown } = first.item.data as Tree, sizes = spraySizes(form.species, form.as?.age ?? STANDS[form.stand]!.age), far = ({ p }: { p: Float32Array }) => { let most = 0; for (let i = 0; i < p.length; i += 3) most = Math.max(most, Math.hypot(p[i]!, p[i + 1]!, p[i + 2]!)); return most; };
    const reachM = Math.max(far(limbSurface(made)), ...SPRAY_STEPS.map((n, i) => form.log ? 0 : far(spraySurface(made, crown, n).held(Math.max(...sizes[i]!)))));
    for (const e of entries) expect(reachM * e.item.size!, e.key + ' its sprays').toBeLessThanOrEqual(e.reachM);
    return 1;
  }
  const mesh = name.startsWith('leaves') ? 1 : 0;
  const { ratio, radiiM } = bunchBounds(made, first, mesh);
  if (!mesh) for (const e of entries) {
    let reachM = 0, piece = 0;
    for (const group of e.item.groups!) {
      let extentM = 0;
      for (let j = 0; j < group.count; j++) {
        const p = e.item.pieces![piece++], size = p.size;
        if (!(size > 0 && Number.isFinite(size))) throw new Error(e.key);
        if (!(Math.abs(Math.hypot(...p.turn) - 1) < 1e-6)) throw new Error(e.key);
        const radiusM = size * radiiM[p.form]!;
        const distanceM = Math.hypot(p.at[0] - group.at[0], p.at[1] - group.at[1], p.at[2] - group.at[2]);
        extentM = Math.max(extentM, distanceM + radiusM);
        reachM = Math.max(reachM, Math.hypot(...p.at) + radiusM);
      }
      expect(extentM, e.key).toBeLessThanOrEqual(group.reachM);
    }
    expect(reachM, e.key + ' ' + name).toBeLessThanOrEqual(e.reachM);
  }
  return ratio;
}

export function checkCoarse(entry: Entry, pixelM: number) {
  const { kind, item, reachM } = entry;
  const data = item.data;
  let radiusM = 0;
  if (kind.id === 'tree') {
    // source: tree.wgsl level zero.
    const [r, base, top] = data.crown, half = (top - base) / 2;
    radiusM = Math.hypot(1.2 * data.thickM, .75 * top);
    // source: flora.wgsl flora_crown and flora_spray, a spray at the crown's edge with its longest corner outward.
    const sprayM = Math.sqrt(4 * Math.PI / 96) * r * 1.2;
    for (let i = 0; i <= 90; i++) {
      const a = i / 90 * Math.PI;
      radiusM = Math.max(radiusM, Math.hypot(.85 * r * Math.sin(a), base + half * (1 + .85 * Math.cos(a))) + sprayM);
    }
    radiusM *= item.size!;
  } else {
    const row = kind.fixed(data) as { tip: number; high: number };
    for (const p of item.pieces!) {
      // source: herb/draw.wgsl herb_clump, the head of its longest blade; far-wood/wood.wgsl level zero, its trunk, its crown and a spray of the least count.
      const extentM = kind.id === 'herb' ? p.size * Math.hypot((p.wide ?? 1) * row.tip, row.high) : Math.hypot(.7525 * p.tallM, .46 * pixelM);
      radiusM = Math.max(radiusM, Math.hypot(...p.at) + extentM);
    }
  }
  expect(radiusM, entry.key).toBeLessThanOrEqual(reachM);
}
