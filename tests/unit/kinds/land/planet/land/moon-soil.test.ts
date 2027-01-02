import { expect, it } from 'vitest';
import { soilLight } from '../../../../../../src/core/physics/matter/hapke.twin';
import { matterCode } from '../../../../../../src/engine/render/matter/compose';
import { EYE } from '../../../../../../src/engine/render/matter/sheet.dev';
import { groundRows } from '../../../../../../src/engine/render/matter/surface/ground';
import { MatterTable } from '../../../../../../src/engine/render/matter/table';
import { groundPieces } from '../../../../../../src/kinds/land/ground-pieces/world';
import { able, runNative } from '../../../../helpers/native';

const SOILS = ['lunar plain', 'highland', 'old ice', 'fresh rock', 'blue ice'], BARE = { seed: 3, gravity: 1.6, ageGyr: 4, rainMm: 0, air: false };
const MUS = [1, .8, .6, .4, .2], PHASES = [0, 60, 90];

/** Light sent and the light a place sends back at each cosine and phase, the sun straight over the eye's way or aside along the same height. */
function asked(extras: boolean, share = 1, place: { air?: boolean; rainMm?: number } = {}) {
  const table = new MatterTable(), rows = groundRows(SOILS, { ...BARE, ...place }).slice(0, SOILS.length);
  rows.forEach(row => table.add(row!));
  const given: number[] = [], count = SOILS.length * MUS.length * PHASES.length;
  for (let soil = 0; soil < SOILS.length; soil++) for (const mu of MUS) for (const phase of PHASES) {
    // the sun on the other side of the upright when the eye stands aside
    const eye = Math.acos(mu), sun = eye - phase * Math.PI / 180;
    given.push(Math.sin(eye), 0, mu, soil, Math.sin(sun), 0, Math.cos(sun), share);
  }
  const out = runNative(matterCode(undefined, undefined, { extras }) + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let eye = given[2u * id.x];
  let sun = given[2u * id.x + 1u];
  let recipe = unpack_material(u32(eye.w));
  var skin = matter_skin(matter_of(recipe, vec3f(0.0, 0.0, 1.0)));
  skin.loose = recipe.loose * sun.w;
  out[2u * id.x] = vec4f(skin.sent, skin.loose);
  out[2u * id.x + 1u] = vec4f(matter_sun(skin, sun.xyz, 0.0093, eye.xyz), 0.0);
}`, [table.words(EYE), new Float32Array(given), new Float32Array(8 * count)], count);
  const at = (soil: string, mu: number, phase: number) => out.slice(8 * ((SOILS.indexOf(soil) * MUS.length + MUS.indexOf(mu)) * PHASES.length + PHASES.indexOf(phase))).slice(0, 8);
  return { at, out };
}

it.runIf(able)('lights the loose soil of an airless world by one law, in the shader of its ground and in that of its stones', () => {
  const ground = asked(false), stones = asked(true);
  for (const soil of ['lunar plain', 'highland', 'old ice']) for (const mu of MUS) for (const phase of PHASES) {
    const a = ground.at(soil, mu, phase), b = stones.at(soil, mu, phase), sun = Math.cos(Math.acos(mu) - phase * Math.PI / 180);
    expect(a[3], soil).toBe(1);
    for (let c = 0; c < 3; c++) {
      expect(a[4 + c]! * Math.PI, `${soil} ${mu} ${phase}`).toBeCloseTo(soilLight(a[c]!, sun, mu, phase * Math.PI / 180), 4);
      expect(b[4 + c]).toBeCloseTo(a[4 + c]!, 6);
    }
  }
});

it.runIf(able)('leaves the full disc of dark soil flat and darkens the edge of bright ice', () => {
  const { at } = asked(false), edge = (soil: string) => at(soil, .2, 0)[5]! / at(soil, 1, 0)[5]!;
  // source: Buratti and Veverka 1984, near full the Moon, Rhea and Dione show almost no darkening to the edge, Enceladus a strong one, none that of Lambert
  expect(edge('lunar plain')).toBeGreaterThan(.9);
  expect(edge('lunar plain')).toBeLessThanOrEqual(1);
  expect(edge('old ice')).toBeLessThan(.75);
  expect(edge('old ice')).toBeGreaterThan(.3);
});

it.runIf(able)('keeps the law of whole rock for whole rock and where rain falls, lights dry soil under air as loose grains, and passes from one to the other by the share of soil', () => {
  const bare = asked(false), rained = asked(false, 1, { air: true, rainMm: 300 }), dry = asked(false, 1, { air: true }), none = asked(false, 0), half = asked(false, .5);
  for (const soil of ['fresh rock', 'blue ice']) expect(bare.at(soil, 1, 0)[3], soil).toBe(0);
  for (const soil of SOILS) { expect(rained.at(soil, 1, 0)[3], soil).toBe(0); expect(dry.at(soil, 1, 0)[3], soil).toBe(bare.at(soil, 1, 0)[3]!); }
  for (const mu of MUS) for (const phase of PHASES) expect(half.at('highland', mu, phase)[5]).toBeCloseTo((bare.at('highland', mu, phase)[5]! + none.at('highland', mu, phase)[5]!) / 2, 5);
});

it('asks for the air of a stone\'s place and not for the name of its maker', () => {
  const stone = { maker: 'moon', size: 0, shape: -1, widthM: 1, reachM: 1, seenM: 1, dust: [0, 0, 0, 0] } as const;
  expect(groundPieces.fixed({ ...stone, bare: false })).toMatchObject({ bare: 0 });
  expect(groundPieces.fixed({ ...stone, maker: 'mars', bare: true })).toMatchObject({ bare: 1 });
});

// source: Velikodsky et al. 2011 and in ELS XII 2010, eq. 2, absolute photometry of Sinus Medii at 603 nm from Maidanak with Clementine and SMART-1, the light sent back where the sun and the eye stand equally aslant, 0.25 to 75 degrees apart
const measured = (phase: number) => .0244 * Math.exp(-30.1 * phase) + .0384 * Math.exp(-5.55 * phase) + .0842 * Math.exp(-.633 * phase);
// source: Akimov 1988, the same paper, eq. 1, how the light falls from the sunlit edge to the night side along the equator
const across = (phase: number, lon: number) => Math.cos(phase / 2) * Math.cos(Math.PI / (Math.PI - phase) * (lon - phase / 2)) / Math.cos(lon);
const SINUS_MEDII = .066;

it('sends back the light that was measured of the Moon, by phase and across its disc', () => {
  for (const degrees of [2, 5, 10, 20, 30, 45, 60, 73]) {
    const phase = degrees * Math.PI / 180, c = Math.cos(phase / 2);
    expect(Math.abs(soilLight(SINUS_MEDII, c, c, phase) / measured(phase) - 1)).toBeLessThan(.05);
  }
  for (const degrees of [30, 60, 73, 90]) {
    const phase = degrees * Math.PI / 180, middle = soilLight(SINUS_MEDII, Math.cos(phase / 2), Math.cos(phase / 2), phase);
    // source: the disc's law was held to telescope pictures away from the last degrees at the edge and at the night side
    for (let lon = phase - Math.PI / 2 + .1; lon < Math.PI / 2 - .2; lon += .1) {
      const ours = soilLight(SINUS_MEDII, Math.cos(lon - phase), Math.cos(lon), phase) / middle;
      expect(Math.abs(ours - across(phase, lon)), `phase ${degrees}, ${lon.toFixed(2)} along the equator`).toBeLessThan(.1);
    }
  }
});

// source: Mallama et al. 2017, Comprehensive wide-band magnitudes and albedos for the planets (arXiv 1609.05048), tables 7 and A-4.2, the geometric albedo of Mars in V and how its light falls with the phase
const marsV = (degrees: number) => .170 * 10 ** (-.4 * (.02267 * degrees - .0001302 * degrees ** 2));
it('sends back from the disc of Mars the light that was measured of it, by the law of loose grains alone', () => {
  // source: OURS, the mean of the soils of Mars at .55 um by the shares its pages have
  const sent = .1325, N = 60;
  for (const degrees of [10, 20, 40]) {
    const phase = degrees * Math.PI / 180;
    let sum = 0, count = 0;
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
      const x = -1 + (2 * a + 1) / N, y = -1 + (2 * b + 1) / N;
      if (x * x + y * y >= 1) continue;
      const up = Math.sqrt(1 - x * x - y * y), sun = up * Math.cos(phase) + x * Math.sin(phase);
      count++;
      if (sun > 0) sum += soilLight(sent, sun, up, phase);
    }
    expect(sum / count / marsV(degrees), `${degrees} degrees`).toBeGreaterThan(.8);
    expect(sum / count / marsV(degrees), `${degrees} degrees`).toBeLessThan(1.2);
  }
});
