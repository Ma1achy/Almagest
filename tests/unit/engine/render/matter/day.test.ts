import { able, runNative } from '../../../helpers/native';
import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';
import { surfaceSamplingCode } from '../../../../../src/engine/render/matter/surface/shader';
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
import { ageRefusal } from '../../../../../src/universe/ages/addressed';
import { stateAt, type AgeState } from '../../../../../src/universe/ages/face';
import type { Face } from '../../../../../src/universe/address/faces';
import { steps } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';
import { FrameLight } from '../../../../../src/engine/render/debug-picture/light';
import { surfacePass } from '../../../../../src/engine/render/debug-picture/surface/pass.gpu';
import { makeDefaultObs } from '../../../../../src/engine/render/camera/defaults';

import { FarStars } from '../../../../../src/search/distance/far';
import { sceneOrbits } from '../../../../../src/session/star-systems/placement';
import { turnOf } from '../../../../../src/universe/systems/orbits/orbit';
import { bandAroundUm } from '../../../../../src/core/physics/light/spectrum/bands';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import type { BareSession } from '../../../../../src/session/index';
import { BareTravel } from '../../../../../src/session/flight/travel';
import { add as addVector, dot, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';

it('checks the seed 1 arrival and follows the original polar site through winter night and one spring rotation', async () => {
  const where = readNumber('UnS 4P6B EHH4-KV-A1-Y');
  if ('wrong' in where) return expect.fail(where.wrong);
  const address = placeKey({ galaxy: keyOf(where.galaxy), star: where.star, body: where.body });
  const universe = { seed: 1, how: NONE };
  const surface = plugs.find(p => p.id === 'surface')!;
  const take = facesFor(plugs, universe)(surface);
  const dated = valueOf(await valueOf(await take('ages')).of({ address, moment: 0n }));
  const body = dated.body!;
  const light = valueOf(await take('light'));
  const meter = new FrameLight();
  meter.observe(makeDefaultObs());
  await meter.ready;
  const star = new FarStars(openCatalogue({ seed: 1 }), 1).star(where.galaxy, where.star!)!;
  const { system } = dated.system!;
  const ages = plugs.find(plug => plug.gives?.ages)!;
  const of: Face<AgeState>['of'] = async asked => {
    expect(asked.address).toBe(address);
    const age = stateAt({ spec: system.spec, body: body.id }, asked.moment);
    return age.ok ? age : ageRefusal(age.error, asked.address);
  };
  const local = { ...ages, gives: { ages: { open: async () => ({ of }) } } };
  const localTake = facesFor(plugs.map(plug => plug === ages ? local : plug), universe)(surface);
  const localLight = valueOf(await localTake('light'));
  const orbit = sceneOrbits(system, 0n);
  const travel = new BareTravel({ camera: defaultCamera(900, 560) } as BareSession, universe.seed, flightFrames(1));
  travel.stars.system = system;
  const berth = valueOf(travel.berth('', star.at));
  const to = unit(sub(berth.at, orbit.positionM(body.id)));
  const arrival = orbit.basisInScene(turnOf(system, body, 0n)).map(axis => dot(axis, to)) as Vector3;
  const atArrival = valueOf(await localLight.of({ address, moment: 0n }));
  const arriving = valueOf(atArrival.incident({ direction: arrival, cellM: 1 }, meter.bands));
  const observerM = addVector(orbit.positionM(body.id), to, body.radius);
  const toStar = unit(sub(orbit.positionM(body.about!), observerM));
  expect(dot(arriving.sun, arrival)).toBeCloseTo(dot(toStar, to), 5);
  expect(arriving.shadow).toBe(0);
  // source: seed 1 epoch berth at UnS 4P6B EHH4-KV-A1-Y before the orbital reflection was removed, in maker coordinates.
  const direction: Vector3 = [-0.13194455756511098, -0.24390363987951474, 0.9607817900972475];
  const band = valueOf(bandAroundUm(.55));
  // source: season scan at the polar site, first northern spring after the epoch.
  const springS = 1700000;
  const sample = async (timeS: number) => {
    const asked = { address, moment: steps(timeS) };
    const sky = valueOf(await localLight.of(asked));
    const spot = { direction, cellM: 1 };
    const beam = valueOf(sky.incident(spot, meter.bands));
    if (timeS === 0 || timeS === springS) {
      const fromCatalogue = valueOf(await light.of(asked));
      expect(beam).toEqual(valueOf(fromCatalogue.incident(spot, meter.bands)));
    }
    const sine = dot(beam.sun, direction);
    return { sky, spot, beam, sine };
  };
  for (const time of [0, 40000, 60000]) {
    const { sine, beam, sky } = await sample(time);
    expect(sine).toBeLessThan(-beam.angularRadiusRad);
    expect(beam.shadow).toBe(1);
    // source: planet-surfaces air.ts, the light of dusk fades from a hundredth of the beam on the horizon
    const { fluxNmgy } = valueOf((sky as typeof sky & WithDaylight).daylight!(meter.bands)).lamps[0]!;
    beam.skyNmgy.forEach((n, i) => expect(n).toBeLessThan(0.03 * fluxNmgy[i]!));
  }
  const day = [];
  for (let i = 0; i <= 16; i++) day.push(await sample(Math.round(springS + body.day * i / 16)));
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
  const code = surfaceSamplingCode(materialFrame()) + `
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
  if (picture.mapSoon) valueOf(await picture.mapSoon());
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
    if (!i) {
      expect(values[0]).toBeLessThan(0.02);
      expect([values[2], values[3]]).toEqual([0, 1]);
    }
    else {
      expect(values[0]).toBeGreaterThan(0);
      expect(values[1]).toBeGreaterThan(0);
      if (answer === noon) expect(values[2]).toBeGreaterThan(0);
    }
  }
}, 120000);
