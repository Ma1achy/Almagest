import { expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';
import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';
import { surfaceCode } from '../../../../../src/engine/render/matter/surface/shader';
import { HEADER, SOIL_WORDS } from '../../../../../src/engine/render/matter/surface/soil';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { packSunlight } from '../../../../../src/engine/render/matter/surface/sunlight';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';
import { each } from '../../../../../src/core/math/geometry/components';
import type { WithDaylight } from '../../../../../src/makers/shared/light/sources/daylight';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { surface } from '../../../../../src/engine/render/picture/surface';
import { Picture } from '../../../../../src/engine/render/picture/target';
import { record, neutral } from '../../../../../src/engine/render/picture/camera';

it.runIf(able)('reads the real ground shader before exposure at the seed one walk at dusk', async () => {
  const address = '10/273/448/247/0>11/0/0/0/39>A1';
  const asked = { address, moment: steps(1748739) };
  const take = facesFor(plugs, { seed: 1, how: NONE })(plugs.find(p => p.id === 'surface')!);
  const ground = valueOf(await atPlace(take, 'picture', asked));
  const light: WithDaylight = valueOf(await atPlace(take, 'light', asked));
  const sky = valueOf(light.daylight!(visibleBands));
  const here = valueOf(ground.surface({ direction: [-0.131944557565111, 0.243903639879515, 0.960781790097248], cellM: 1 }));
  const page = here.page!, palette = valueOf(ground.palette!(page.names));
  const material = new MatterTable();
  const add = Object.assign((row: Parameters<MatterTable['add']>[0]) => material.add(row), { inspect() {} });
  const batch = { address, frame: 0, names: page.names, firstPage: 0, pages: 1, vertices: page.pointsM.length, ranges: [] };
  const soil = new Uint32Array(SOIL_WORDS).fill(0xffffffff);
  soil[2] = 0;
  soil.set(page.rows!, HEADER);
  const sunlight = packSunlight([{ batch, sky, index: 0, ...palette }], 1, {
    bands: visibleBands, vertices: {} as GPUBuffer, exposure: 1, covered() {}, wake() {},
  }, add);
  const full = surfaceCode(materialFrame());
  const code = full.slice(full.indexOf('const REC709_LUMA'), full.indexOf('fn apartM')) +
    full.slice(full.indexOf('fn groundReturn'), full.indexOf('@fragment fn surfacePixel')) + `
@group(0) @binding(10) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var p: SurfaceVertex;
  p.triangle = u32(result[4u * id.x].x);
  let face = pages[0].facets[p.triangle];
  let up = normalize(vec3f(face.cell) * GROUND_CELL + face.restM);
  p.toEyeM = up * 1.65;
  let node = soilNode(0u, p.triangle, 0u);
  p.low = node.low;
  p.high = node.high;
  p.fields = node.fields;
  let s = sampleGround(p, 1.0, DIRECT_LIGHT);
  result[4u * id.x] = vec4f(s.direct + s.scattered + s.glow, transmission);
  result[4u * id.x + 1u] = vec4f(throughAir, rec709_luma(s.incident.sky));
  result[4u * id.x + 2u] = vec4f(fromAir, rec709_luma(s.incident.direct));
  result[4u * id.x + 3u] = vec4f(throughAir * (s.direct + s.scattered + s.glow) + fromAir, 1.0);
}`;
  const inputs = new Float32Array(16);
  inputs[0] = here.triangle!;
  const data = runNative(code, [material.words(visibleBands), ...Array<Uint32Array>(7).fill(new Uint32Array(1)), soil, sunlight, inputs], 1);
  const channels = valueOf(channelsOf(visibleBands));
  const picture = new Picture({ width: 1, height: 1, focalPx: 1 }, visibleBands);
  picture.add(ray => surface(ray, channels, { address, distanceM: 1.65, leavingNmgySr: each(i => data[i]!),
    transmission: each(() => data[3]!), path: { transmission: each(i => data[4 + i]!), scatteredNmgySr: each(i => data[8 + i]!) } }));
  const scene = picture.advance(Infinity)!;
  expect(data[7]).toBeGreaterThan(0);
  expect(data[11]).toBeGreaterThan(0);
  for (let c = 0; c < 3; c++) expect(scene.radianceWm2Sr[c]! / (data[12 + c]! * channels.wm2PerNmgy[c]!)).toBeCloseTo(1, 5);
  expect(valueOf(record(scene, neutral, { gain: 1 })).rgba[0]).toBeGreaterThan(0);
}, 120000);
