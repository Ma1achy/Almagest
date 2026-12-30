import { able, runNative } from '../../../helpers/native';
import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';
import { surfaceCode } from '../../../../../src/engine/render/matter/surface/shader';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { HEADER, SOIL_WORDS } from '../../../../../src/engine/render/matter/surface/soil';
import { packSunlight } from '../../../../../src/engine/render/matter/surface/sunlight';
import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import type { WithDaylight } from '../../../../../src/makers/shared/light/sources/daylight';
import { expect, it } from 'vitest';
import { readNumber } from '../../../../../src/names/number';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { openCatalogue, keyOf } from '../../../../../src/universe/catalogue';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';
import { FrameLight } from '../../../../../src/engine/render/debug-picture/light';
import { surfacePass } from '../../../../../src/engine/render/debug-picture/surface-pass.gpu';
import { makeDefaultObs } from '../../../../../src/engine/render/camera/defaults';

import { FarStars } from '../../../../../src/search/distance/far';
import { sceneOrbits } from '../../../../../src/session/star-systems/placement';
import { turnOf } from '../../../../../src/universe/systems/orbits/orbit';
import { bandAroundUm } from '../../../../../src/core/physics/light/spectrum/bands';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { BareTravel } from '../../../../../src/session/flight/travel';
import { dot, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';

it('keeps the seed 1 walk in polar night at the epoch and follows one rotation in spring', async () => {
  const where = readNumber('UnS 4P6B EHH4-KV-A1-Y');
  if ('wrong' in where) return expect.fail(where.wrong);
  const address = placeKey({ galaxy: keyOf(where.galaxy), star: where.star, body: where.body });
  const take = facesFor(plugs, { seed: 1, how: NONE })(plugs.find(p => p.id === 'surface')!);
  const dated = valueOf(await valueOf(await take('ages')).of({ address, moment: 0n }));
  const body = dated.body!;
  const light = valueOf(await take('light'));
  const meter = new FrameLight();
  meter.observe(makeDefaultObs());
  await meter.ready;
  const star = new FarStars(openCatalogue({ seed: 1 }), 1).star(where.galaxy, where.star!)!;
  const { system } = dated.system!;
  const orbit = sceneOrbits(system, 0n);
  const berth = valueOf(BareTravel.prototype.berth.call({ camera: defaultCamera(900,560), stars: { system } } as unknown as BareTravel, '', star.at));
  const to = unit(sub(berth.at, orbit.positionM(body.id)));
  const direction = orbit.basisInScene(turnOf(system, body, 0n)).map(axis => dot(axis,to)) as Vector3;
  const band = valueOf(bandAroundUm(.55));
  const sample = async (timeS: number) => {
    const sky = valueOf(await light.of({ address, moment: steps(timeS) }));
    const spot = { direction, cellM: 1 };
    const beam = valueOf(sky.incident(spot, meter.bands));
    const sine = dot(beam.sun, direction);
    return { sky, spot, beam, sine };
  };
  for (const time of [0, 40000, 60000]) {
    const { sine, beam } = await sample(time);
    expect(sine).toBeLessThan(-beam.angularRadiusRad);
    expect(beam.shadow).toBe(1);
    expect(beam.skyNmgy).toEqual([0,0,0]);
  }
  // source: season scan at the arrival bearing, first northern spring after the epoch.
  const day = [];
  for (let i = 0; i <= 16; i++) day.push(await sample(Math.round(1700000 + body.day * i / 16)));
  const noon = day.reduce((a, b) => a.sine > b.sine ? a : b);
  const sunlit = day.filter(({ beam }) => !beam.shadow);
  expect(day[0]!.beam.shadow).toBe(1);
  expect(day.at(-1)!.beam.shadow).toBe(1);
  for (const edge of [sunlit[0]!, sunlit.at(-1)!]) {
    expect(edge.sine).toBeGreaterThan(0);
    expect(edge.sine).toBeLessThan(noon.sine);
    expect(edge.beam.directNmgy[0]).toBeLessThan(noon.beam.directNmgy[0]);
  }
  expect(noon.beam.skyNmgy.every(n => n > 0)).toBe(true);
  expect(noon.beam.directNmgy.every(n => n > 0)).toBe(true);
  const lightField: typeof noon.sky & WithDaylight = noon.sky;
  const table = valueOf(lightField.daylight!(meter.bands));
  expect(valueOf(lightField.daylight!(meter.bands))).toBe(table);
  expect(table.radiusM).toBe(body.radius);
  expect(table.scaleM).toBeGreaterThan(0);
  const lamp = table.lamps[0]!;
  expect(dot(unit(lamp.disc.positionM), noon.beam.sun)).toBeCloseTo(1, 5);
  expect(lamp.air[0]).toBeLessThan(lamp.air[8 * (table.angles - 1)]!);
  expect(lamp.air.every(Number.isFinite)).toBe(true);
  const airEnd = 8 * table.angles;
  expect(lamp.air[airEnd]).toBeGreaterThan(lamp.air[airEnd - 4]!);
  expect(lamp.air[airEnd]! + lamp.air[airEnd - 8]!).toBeLessThanOrEqual(1.000001);
  expect(lightField.daylight!({ channels: [], z: 0 }).ok).toBe(false);
  const sources = valueOf(noon.sky.sources(band, noon.spot));
  const starLight = sources.strong.find(source => source.id === body.about);
  expect(starLight).toBeDefined();
  expect(dot(starLight!.direction, noon.beam.sun)).toBeCloseTo(1, 5);
  if (!able) return;
  const full = surfaceCode(materialFrame());
  const code = full.slice(full.indexOf('const REC709_LUMA'), full.indexOf('fn apartM')) +
    full.slice(full.indexOf('fn groundReturn'), full.indexOf('@fragment fn surfacePixel')) + `
@group(0) @binding(10) var<storage, read_write> readings: array<f32>;
@compute @workgroup_size(1) fn main() {
  var p: SurfaceVertex;
  let body = atmosphere(0u);
  p.triangle = u32(readings[1]);
  let face = pages[0].facets[p.triangle];
  let pointM = vec3f(face.cell) * GROUND_CELL + face.restM;
  let up = normalize(pointM);
  p.toEyeM = up * 1.65 + vec3f(readings[0], 0, 0);
  let node = soilNode(0u, p.triangle, 0u);
  p.low = node.low;
  p.high = node.high;
  p.fields = node.fields;
  let s = sampleGround(p, 1.0, DIRECT_LIGHT);
  readings[0] = rec709_luma(exposed(s, throughAir * (s.direct + s.scattered) + fromAir));
  readings[1] = rec709_luma(skyColour(body, pointM + p.toEyeM, up).rgb);
  readings[2] = rec709_luma(exposed(s, s.direct));
  readings[3] = s.incident.shadow;
}`;
  const picture = valueOf(await valueOf(await take('picture')).of({ address, moment: 0n }));
  const spot = valueOf(picture.surface(noon.spot));
  const page = spot.page!;
  const palette = valueOf(picture.palette!(page.names));
  const material = new MatterTable();
  const add = Object.assign((row: Parameters<MatterTable['add']>[0]) => material.add(row), { inspect() {} });
  const batch = { address, frame: 0, names: page.names, firstPage: 0, pages: 1, vertices: 96, ranges: [] };
  const soil = new Uint32Array(SOIL_WORDS).fill(0xffffffff);
  soil[2] = 0;
  soil.set(page.rows!, HEADER);
  const other = new Uint32Array(1);
  const pass = surfacePass(meter, {} as GPUBuffer, () => {}, () => {}, {} as FlatView);
  for (const [i, answer] of [day[0]!, sunlit[0]!, noon, sunlit.at(-1)!].entries()) {
    const sky = valueOf(answer.sky.daylight!(meter.bands));
    const light = packSunlight([{ batch, sky, index: 0, ...palette }], 1, pass, add);
    const values = runNative(code, [material.words(meter.bands), other, other, other, other, other, other, other, soil, light, new Float32Array([i / 4, spot.triangle!, 0, 0])], 1);
    expect(values.every(Number.isFinite)).toBe(true);
    if (!i) expect([...values]).toEqual([0,0,0,1]);
    else {
      expect(values[0]).toBeGreaterThan(0);
      expect(values[1]).toBeGreaterThan(0);
      if (answer === noon) expect(values[2]).toBeGreaterThan(0);
    }
  }
}, 120000);
