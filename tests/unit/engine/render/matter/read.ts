import { broken } from '../../../../../src/core/result';
import { NONE, type MaterialRow } from '../../../../../src/core/physics/matter/types';
import { MATERIAL_WORDS } from '../../../../../src/engine/render/matter/row';
import { materialProbe } from './probe';

const read = materialProbe(39, `
  let r = unpack_material(0u);
  out[0] = f32(r.family);
  out[1] = f32(r.form);
  out[2] = f32(r.flags);
  out[3] = f32(r.seed & 65535u);
  out[4] = f32((r.seed >> 16u) & 65535u);
  for (var k = 0u; k < 4u; k++) {
    out[5u + k] = select(f32(r.sub[k]), -1.0, r.sub[k] == NO_ROW);
    out[9u + k] = r.share[k];
    out[17u + k] = r.piece[k];
    out[21u + k] = r.answers[k];
    if (k < 3u) { out[25u + k] = r.ages[k]; }
  }
  out[13] = select(f32(r.film), -1.0, r.film == NO_ROW);
  out[14] = r.film_um;
  out[15] = r.rough;
  out[16] = r.relief;
  out[28] = thin_m(r.ages.w);
  for (var k = 0u; k < 10u; k++) { out[29u + k] = r.own[k]; }`);

function exactShare(value: number) {
  const fraction = Math.round(value * 255) / 255;
  if (Math.fround(fraction) !== value) broken('Return the unorm8 share from unpack_material');
  return fraction;
}

export function readMaterial(words: Uint32Array): MaterialRow {
  const table = new Uint32Array(4 + MATERIAL_WORDS);
  table[1] = 1;
  table.set(words, 4);
  const r = read(table, new Float32Array(4), 1);
  const substance = (i: number) => r[i] === -1 ? NONE : r[i]!;
  return {
    family: r[0]!, form: r[1]!, flags: r[2]!, seed: r[3]! + r[4]! * 65536,
    sub: [substance(5), substance(6), substance(7), substance(8)],
    share: [exactShare(r[9]!), exactShare(r[10]!), exactShare(r[11]!), exactShare(r[12]!)],
    film: substance(13), filmUm: r[14]!, rough: r[15]!, reliefM: r[16]!,
    piece: { length: r[17]!, height: r[18]!, depth: r[19]!, joint: r[20]! },
    answers: { heat: r[21]!, water: r[22]!, wind: r[23]!, life: r[24]!, touch: r[25]!, time: r[26]!, radiation: r[27]! },
    thickM: r[28]!, own: [...r.subarray(29)],
  };
}
