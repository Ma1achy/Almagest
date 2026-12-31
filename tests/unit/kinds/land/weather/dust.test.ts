import { expect, it } from 'vitest';
import { airModules } from '../../../../../src/engine/render/volume/air/laws';
import { airMaterial, skyProfile } from '../../../../../src/engine/render/volume/air/profile';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { packAirTables } from '../../../../../src/kinds/land/weather/air-pack';
import { drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const shader = [...airModules, `
@group(0) @binding(0) var<storage, read> volume_store: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn integrate(@builtin(global_invocation_id) id: vec3u) {
  airOpen(0u);
  let node = airNodeAt(0u, 0.0);
  let dust = airU32(AIR_H_OFF_PHASES) + AIR_PHASE_WORDS;
  let mu = (f32(id.x) + 0.5) / 2048.0 - 1.0;
  let source = node.sca1 * airScatterPhase(0u, dust, mu, vec4f(5.0));
  result[id.x * 2u] = source;
  result[id.x * 2u + 1u] = source * (1.0 - mu);
  if (id.x == 0u) {
    result[8192] = node.ext - node.sca0 - node.sca1;
    result[8193] = node.sca1;
    result[8195] = airV4(dust + 8u);
    result[8194] = airLocalExtPerKm(0u, 0.0) - node.sca0;
  }
}`].join('\n');

it.each(['haze', 'storm'])('retains %s absorption and transport after removing the thick forward peak', async source => {
  const radiusRad = 0.00465, fluxWm2Um = [1, 1, 1, 1];
  const measure = async (haze: number) => {
    const world = { ...WORLDS.dry, haze: source === 'storm' ? 0 : haze };
    const opticalProfile = skyProfile(world, airMaterial(world)!, {
      ...source === 'storm' && { dust: { opticalDepth: haze, mixedDepthM: 1200 } },
      radiusM: 3390000, radiusRad, fluxWm2Um, albedo: [0.1, 0.1, 0.1, 0.1], oxygenCdM2: 0,
    });
    const pack = valueOf(await packAirTables({ opticalProfile, includeRain: false, includeIce: false,
      lamps: [{ id: 'sun', eastNorthUp: [0, 0, 1], radiusRad, fluxWm2Um, reflected: false }] }));
    return drawNative(shader, [pack, new Float32Array(8196 * 4)], [4096, 1], 2);
  };
  const thin = await measure(0.25), thick = await measure(2);
  for (let b = 0; b < 4; b++) {
    let scattered = 0, transport = 0;
    for (let i = b; i < 4096 * 8; i += 8) {
      scattered += thick[i]! / 4096;
      transport += thick[i + 4]! / 4096;
    }
    const end = 8192 * 4 + b;
    expect(thick[end + 4]!).toBeLessThan(8 * thin[end + 4]!);
    expect(thick[end]! / thin[end]!).toBeCloseTo(8, 3);
    expect(scattered / thick[end + 4]!).toBeCloseTo(1, 3);
    expect((scattered + thick[end]!) / thick[end + 8]!).toBeCloseTo(1, 3);
    expect(transport / (8 * thin[end + 4]! * (1 - thin[end + 12]!))).toBeCloseTo(1, 3);
  }
}, 120000);
