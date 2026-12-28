import type { LaidMesh } from '../../../built/craft/laid/scene';

// source: cloud/rock-world (old/rock-world/core), vertex layout in rust/src/lib.rs
export const ROUGH = [0.22, 0.55, 0.86] as const, TONES = [0.12, 0.35] as const;
const HOT_K = 700;

const part = () => ({ p: [] as number[], n: [] as number[], t: [] as number[], c: [] as number[], f: [] as number[], m: [] as number[] });

export function rockMeshes(words: Uint32Array, values: Float32Array, start: number, triangles: number, count: number, melt: number): LaidMesh[] {
  const solid = part(), molten = part(), seen = new Map<number, number>();
  const family = words[triangles - 1]!;
  for (let at = triangles; at < triangles + count * 3; at += 3) {
    const a = start + 13 * words[at]!, b = start + 13 * words[at + 1]!, c = start + 13 * words[at + 2]!;
    const temperatureK = (values[a + 12]! + values[b + 12]! + values[c + 12]!) / 3;
    const hot = temperatureK > HOT_K;
    const top = Math.max(
      values[a + 6]!, values[a + 7]!, values[a + 8]!,
      values[b + 6]!, values[b + 7]!, values[b + 8]!,
      values[c + 6]!, values[c + 7]!, values[c + 8]!,
    );
    const tone = top > 1.95 * TONES[0] ? 1 : 0;
    const roughness = (values[a + 9]! + values[b + 9]! + values[c + 9]!) / 3;
    let rough = 0;
    for (let j = 1; j < ROUGH.length; j++) {
      if (Math.abs(ROUGH[j]! - roughness) < Math.abs(ROUGH[rough]! - roughness)) rough = j;
    }
    const mesh = hot ? molten : solid;
    mesh.m.push(hot ? melt : 6 * family + 3 * tone + rough);
    const metal = values[b + 10] === values[c + 10] ? values[b + 10]! : values[a + 10]!;
    for (let corner = at; corner < at + 3; corner++) {
      const vertex = words[corner]!, id = (vertex * 3 + (hot ? 2 : tone)) * 6 + metal;
      let index = seen.get(id);
      if (index === undefined) {
        const o = start + 13 * vertex, level = TONES[tone];
        index = mesh.p.length / 3;
        seen.set(id, index);
        mesh.p.push(values[o]!, values[o + 1]!, values[o + 2]!);
        mesh.n.push(values[o + 3]!, values[o + 4]!, values[o + 5]!);
        mesh.t.push(values[o + 12]! / 1000, (metal + 1) / 8, 1);
        if (hot) mesh.c.push(1, 1, 1);
        else mesh.c.push(values[o + 6]! / level, values[o + 7]! / level, values[o + 8]! / level);
      }
      mesh.f.push(index);
    }
  }
  return [solid, molten].filter(m => m.m.length).map(m => ({ corners: m.p.length / 3, triangles: m.m.length, ...m }));
}
