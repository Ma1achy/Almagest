import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import type { Skin } from '../../../../../src/engine/render/matter/light';
import { run } from './probe';

type Light = readonly [number, number, number];
type Look = readonly [whole: number, grazing: number, mean: number];
const GOLDEN = (Math.sqrt(5) - 1) / 2;

export function albedo(at: readonly (readonly [cosine: number, alpha: number])[]): Look[] {
  const given = Float32Array.from(at.flatMap(([c, a]) => [c, a, 0, 0]));
  const out = run(new MatterTable().words(EYE), given, at.length, 3,
    'let g = gloss_look(given[i].x, given[i].y); out[o] = g.x; out[o + 1u] = g.y; out[o + 2u] = g.z;');
  return at.map((_, i) => [out[3 * i]!, out[3 * i + 1]!, out[3 * i + 2]!]);
}

// source: Heitz (2014) height-correlated Smith masking of GGX; Karis (2013) split of the Fresnel term, sampled by the half vector
export function mirrorShares(cosine: number, alpha: number, count = 16384): [whole: number, grazing: number] {
  const side = Math.sqrt(1 - cosine * cosine), a2 = alpha * alpha;
  const slant = (x: number) => Math.sqrt(x * x * (1 - a2) + a2);
  let whole = 0, grazing = 0;
  for (let i = 0; i < count; i++) {
    const u = (i + .5) / count, turn = 2 * Math.PI * (i * GOLDEN % 1);
    const nh = Math.sqrt((1 - u) / (1 + (a2 - 1) * u)), vh = side * Math.sqrt(1 - nh * nh) * Math.cos(turn) + cosine * nh, nl = 2 * vh * nh - cosine;
    if (nl <= 0 || vh <= 0) continue;
    const seen = 2 * nl * vh / (nh * (nl * slant(cosine) + cosine * slant(nl))), fresnel = (1 - vh) ** 5;
    whole += (1 - fresnel) * seen / count;
    grazing += fresnel * seen / count;
  }
  return [whole, grazing];
}

// source: Kulla and Conty (2017), the light that meets the facets more than once
function mirrored(front: number, [whole, grazing, mean]: Look): number {
  const f = front + (1 - front) / 21;
  return front * whole + grazing + (1 - whole - grazing) * f * f * mean / (1 - f * (1 - mean));
}

export function skyLight(s: Skin, look: Look, cosine: number, above: Light, behind: Light): number[] {
  const glass = s.clear > 1e-4 ? mirrored(s.front / s.clear, look) : 0, metal = 1 - s.clear;
  const past = 1 - (s.front + (s.clear - s.front) * (1 - cosine) ** 5) / Math.max(s.clear, 1e-3);
  return above.map((light, c) => {
    const back = s.sent[c]! * (1 - glass) + s.clear * glass + (metal > 1e-4 ? metal * mirrored(s.mirror[c]! / metal, look) : 0);
    return s.open / Math.PI * (light * back + behind[c]! * s.through[c]! * past);
  });
}
