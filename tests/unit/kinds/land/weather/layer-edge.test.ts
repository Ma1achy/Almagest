import { expect, it } from 'vitest';
import { airModules } from '../../../../../src/engine/render/volume/air/laws';
import { airMaterial, skyProfile } from '../../../../../src/engine/render/volume/air/profile';
import { starRadiance } from '../../../../../src/engine/render/volume/air/record';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { packAirTables } from '../../../../../src/kinds/land/weather/air-pack';
import { able, drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const COUNT = 20000, TOP_KM = 12;
const shader = [...airModules, `
@group(0) @binding(0) var<storage, read> volume_store: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn ask(@builtin(global_invocation_id) id: vec3u) {
  let heightKm = ${TOP_KM}.0 * (f32(id.x) + 0.5) / ${COUNT}.0;
  let p = vec3f(0.0, 0.0, heightKm);
  airSendsOf(0u);
  let asked = airAskedAt(0u, airHeights(0u), 0.0, p, p, normalize(vec3f(0.3, 0.0, -1.0)), 0.0);
  var most = 0.0;
  for (var z = 0u; z < airU32(AIR_H_SCAT_COUNT); z++) { most = max(most, airBmax(asked.direct[z])); }
  result[id.x] = vec4f(most, asked.direct[1].x, airMixAt(airHeights(0u), heightKm).much[airU32(AIR_H_SCAT_COUNT) - 1u], f32(airU32(AIR_H_SCAT_COUNT)));
}`].join('\n');

// source: measured, Earth from space on 2 January 2027 had single green pixels brighter than the glint of its Sun: the light of desert dust was divided by none of it, just over the height where its layer ends
it.runIf(able).each([['the dust of a desert', { dry: 0.5 }], ['a storm', { dust: { opticalDepth: 0.5, mixedDepthM: 1200 } }]] as const)('asks no more light of %s at the end of its layer than within it', async (_, more) => {
  const radiusRad = 0.00465, fluxWm2Um = [1, 1, 1, 1], world = WORLDS.wet;
  const opticalProfile = skyProfile(world, airMaterial(world)!, { ...more, inland: 1, radiusM: 6371000, radiusRad, fluxWm2Um, albedo: [0.1, 0.1, 0.1, 0.1], oxygenCdM2: 0 } as never);
  const pack = valueOf(await packAirTables({ opticalProfile, includeRain: false, includeIce: false, first: true, lamps: [{ id: 'sun', eastNorthUp: [0, 0.6, 0.8], radiusRad, fluxWm2Um, reflected: false }] }));
  for (const x of starRadiance(pack)) expect(x / (1 / (Math.PI * radiusRad ** 2)), 'the disc of its star').toBeCloseTo(1, 3);
  const rows = drawNative(shader, [pack, new Float32Array(COUNT * 4)], [COUNT, 1], 2), most = Array.from({ length: COUNT }, (_, i) => rows[4 * i]!), much = Array.from({ length: COUNT }, (_, i) => rows[4 * i + 2]!);
  expect(much[COUNT / 100], 'dust within its layer').toBeGreaterThan(0);
  expect(much.at(-1), 'dust over its layer').toBe(0);
  expect(Math.max(...most) / Math.max(...most.slice(0, COUNT / 100))).toBeLessThan(3);
}, 120000);
