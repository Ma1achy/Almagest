import { expect, it } from 'vitest';
import { lightLawPlaces } from './light-laws.mjs';

const faults = (file, source) => lightLawPlaces(new Map([[file, source]]));

it('rejects inline sRGB transfer and Rec.709 luma outside their one home', () => {
  expect(faults('src/engine/render/tone.ts', 'const f = (x: number) => x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;'))
    .toEqual([expect.objectContaining({ rule: 'srgb', line: 1, what: 'inline sRGB transfer' })]);
  expect(faults('src/engine/render/tone.ts', 'const g = (x: number) => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;'))
    .toEqual([expect.objectContaining({ rule: 'srgb', line: 1, what: 'inline sRGB transfer' })]);
  expect(faults('src/kinds/sky/pass.wgsl', 'let y = dot(c, vec3f(0.2126, 0.7152, 0.0722));'))
    .toEqual([expect.objectContaining({ rule: 'srgb', line: 1, what: 'inline Rec.709 luma' })]);
  expect(faults('src/kinds/sky/pass.wgsl', 'let y = dot(c, vec3f(0.212639006, 0.715168679, 0.072192315));'))
    .toEqual([expect.objectContaining({ rule: 'srgb', line: 1, what: 'inline Rec.709 luma' })]);
});

it('leaves the canonical homes and comments alone', () => {
  expect(faults('src/engine/render/shaders/srgb.wgsl', 'const REC709_LUMA = vec3f(0.212639006, 0.715168679, 0.072192315);\nlet t = 0.0031308;')).toEqual([]);
  expect(faults('src/core/physics/light/srgb.twin.ts', 'const a = 0.0031308;')).toEqual([]);
  expect(faults('src/engine/render/volume/dark/matter-scene.ts', '// source: arXiv 1910.04045')).toEqual([]);
  expect(faults('src/engine/render/shaders/phase.wgsl', 'let d = 1.0 + g * g - 2.0 * g * mu;')).toEqual([]);
  expect(faults('src/core/physics/light/phase.twin.ts', 'const d = 1 + g * g - 2 * g * mu;')).toEqual([]);
});

it('rejects inline HG/Cornette-Shanks phase functions in TS/WGSL and rounded constants in Rust', () => {
  expect(faults('src/kinds/sky/march.wgsl', 'fn hg(mu: f32, g: f32) -> f32 { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5); }'))
    .toEqual([expect.objectContaining({ rule: 'phase', line: 1, what: 'inline Henyey-Greenstein phase function' })]);
  expect(faults('src/makers/land/air.ts', 'const p = (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * mu) ** 1.5);'))
    .toEqual([expect.objectContaining({ rule: 'phase', line: 1, what: 'inline Henyey-Greenstein phase function' })]);
  expect(faults('src/makers/built/made/rust/src/base/world/far.rs', 'let pm = 0.0796 * (1.0 - g * g) / (1.0 + g * g - 2.0 * g * c).powf(1.5);'))
    .toEqual([expect.objectContaining({ rule: 'phase', line: 1, what: 'rounded phase normalisation constant' })]);
  expect(faults('src/makers/built/made/rust/src/little/orb.rs', 'let pm = 0.1194 * (1.0 - g * g) / (2.0 + g * g) * (1.0 + c * c) / (1.0 + g * g - 2.0 * g * c).powf(1.5);'))
    .toEqual([expect.objectContaining({ rule: 'phase', line: 1, what: 'rounded phase normalisation constant' })]);
});

it('rejects light over a squared distance in metres, folded or written out', () => {
  for (const law of ['let i = w / (4.0 * PI * distM * distM);', 'let i = (w / (4.0 * PI * distM)) / distM;', 'let i = w / dist / dist;', 'flux = light.xyz / (4.0 * PI * distanceSquared);', 'let e = ((w * k) / (c * radM)) / radM / radM;'])
    expect(faults('src/kinds/sky/lamp.wgsl', law), law).toEqual([expect.objectContaining({ rule: 'falloff', line: 1 })]);
});

it('leaves divisions kept apart, other units and lengths over lengths alone', () => {
  for (const law of ['let i = max(w / (4.0 * PI * distM), vec3f(0.0)) / distM;', 'let i = point_irradiance(w, distM);', 'let s = p / (r * r);', 'let t = rayM / distM;', 'let u = (aM - bM) / stepM;'])
    expect(faults('src/kinds/sky/lamp.wgsl', law), law).toEqual([]);
  expect(faults('src/core/physics/light/falloff.wgsl', 'return x / distM / distM;')).toEqual([]);
});
