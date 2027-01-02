import { scheduler } from 'node:timers/promises';
import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { writePng } from '../../../../../tools/cli/png.mjs';
import { add, cross, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { bandFromUm } from '../../../../../src/core/physics/light/spectrum/bands';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import plug from '../../../../../src/kinds/land/planet/living/air/plug';
import { UniverseChanges } from '../../../../../src/names/change/updates';
import { FieldSource } from '../../../../../src/search/field/site';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { savingFor } from '../../../../../src/session/saving/registry';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { catalogueAddress } from '../../../../../src/universe/catalogue/address';
import { NONE } from '../../../../../src/universe/common';
import { steps, written } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';
import { picturePath } from '../../../helpers/picture-path';
import { expose } from './exposure';
import { checkLabel, stampLabel } from './label';
import { drawAirFrameWgsl } from './native-air';

interface Pick {
  readonly kind: string;
  readonly address: string;
  readonly pressurePa: number;
  readonly warmthK: number;
  readonly make: string;
  readonly gases: Record<string, number>;
  readonly starK: number;
  readonly sunElevationDeg: number;
}

function sunlitSpot(starDir: Vector3, elevationDeg: number): Vector3 {
  const ref: Vector3 = Math.abs(starDir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const tangent = unit(cross(ref, starDir));
  const e = elevationDeg * Math.PI / 180;
  return unit(add(starDir, tangent, Math.cos(e) / Math.max(Math.sin(e), 0.05)));
}

it('draws other generated air from the same seeded catalogue', async () => {
  if (!process.env.AIR_WORLDS) {
    expect(plug.gives.air.from).toEqual(['planet', 'weather', 'clouds', 'ground', 'waters', 'light']);
    return;
  }
  const universe = { seed: 11, how: NONE }, moment = steps(43200);
  const saving = savingFor(new UniverseChanges(universe), plugs).plug;
  const take = facesFor([...plugs, saving], universe)(plug);
  const sky = new FieldSource(universe.seed);
  const galaxy = '10/263/248/270/0', site = { galaxy: valueOf(catalogueAddress(galaxy)), ticks: written(moment) };
  const picked = new Map<string, Pick>();
  const band = valueOf(bandFromUm(0.5605, 0.5615, 'sky-561'));
  for (let n = 24222; n < 24600 && picked.size < 6; n++) {
    const star: [number, number, number, number, number] = [0, 0, 0, 0, n];
    const system = sky.host({ ...site, star }).system();
    if (!system) continue;
    const stars = system.bodies.filter(b => b.kind === 'star');
    for (const body of system.bodies) {
      if (body.kind !== 'planet' || picked.size >= 6) continue;
      const host = stars.find(s => s.id === body.about) ?? stars[0];
      const starK = host?.temperature ?? 5772;
      const gases = (body.mix?.gases ?? {}) as Record<string, number>;
      const isGiant = body.make === 'giant' || body.make === 'neptune';
      let kind: string | undefined, sunElevationDeg = 22;
      if (!picked.has('ocean') && body.make === 'sea' && body.air > 2e4) { kind = 'ocean'; sunElevationDeg = 28; }
      else if (!picked.has('thin-dust') && !isGiant && body.air > 0 && body.air <= 15000) { kind = 'thin-dust'; sunElevationDeg = 6; }
      else if (!picked.has('thick-co2') && !isGiant && body.air >= 1.5e5 && (gases.co2 ?? 0) > 0.5) { kind = 'thick-co2'; sunElevationDeg = 18; }
      else if (!picked.has('cold-haze') && !isGiant && body.air > 0 && body.warmth < 150) { kind = 'cold-haze'; sunElevationDeg = 24; }
      else if (!picked.has('giant') && isGiant) { kind = 'giant'; sunElevationDeg = 20; }
      else if (!picked.has('red-star') && !isGiant && body.air > 2e4 && starK < 3900) { kind = 'red-star'; sunElevationDeg = 16; }
      else if (!picked.has('airless') && n > 24350 && !isGiant && body.air === 0) { kind = 'airless'; sunElevationDeg = 18; }
      if (!kind) continue;
      picked.set(kind, {
        kind, address: placeKey({ galaxy, star, body: body.id }),
        pressurePa: body.air, warmthK: body.warmth, make: body.make, gases, starK, sunElevationDeg,
      });
    }
  }
  const report: object[] = [];
  let drawn = 0;
  for (const world of picked.values()) {
    await scheduler.yield();
    const { address, kind, pressurePa, warmthK, make, gases, starK, sunElevationDeg } = world;
    const info = { kind, address, seed: universe.seed, momentTicks: written(moment), make, gases, pressurePa, warmthK, starK };
    const light = await atPlace(take, 'light', { address, moment });
    let spotDir: Vector3 = [1, 0, 0];
    if (light.ok) {
      const src = light.value.sources(band, { direction: [1, 0, 0], cellM: 500 });
      const top = src.ok ? src.value.strong[0] : undefined;
      if (top) spotDir = sunlitSpot([...top.direction], sunElevationDeg);
    }
    const air = await atPlace(take, 'air', { address, moment });
    const column = air.ok ? air.value.at({ direction: spotDir, cellM: 500, heightM: 50 }) : air;
    if (!column.ok) {
      report.push({ ...info, error: column.error });
      continue;
    }
    const view = column.value.open();
    if (!view.ok) {
      report.push({ ...info, error: view.error });
      continue;
    }
    const lamp = view.value.lamps[0];
    if (!lamp || !view.value.pack) return expect.fail('Supply a lamp and solved tables for ' + address);
    const sunEnu = lamp.eastNorthUp;
    const horiz = Math.hypot(sunEnu[0], sunEnu[1]);
    const hx = horiz > 1e-4 ? sunEnu[0] / horiz : 0, hy = horiz > 1e-4 ? sunEnu[1] / horiz : 1;
    const pitch = 8 * Math.PI / 180;
    const forward: Vector3 = [hx * Math.cos(pitch), hy * Math.cos(pitch), Math.sin(pitch)];
    const right: Vector3 = [hy, -hx, 0];
    const width = 1088, height = 612, fov = 58;
    const focalPx = width / (2 * Math.tan(fov * Math.PI / 360));
    const packed = valueOf(view.value.pack());
    const picture = drawAirFrameWgsl(packed, [0, 0, 0.05], width, height, focalPx, forward, right, false, true, true);
    expect(picture.rgb.every(Number.isFinite)).toBe(true);
    const pixels = expose(picture.rgb, -0.2, { width, height, fov, wb: 5500, glare: 1 });
    const file = picturePath('CHECK-world-' + (++drawn) + '-' + kind + '.png');
    stampLabel(pixels, width, height, checkLabel(kind) + ' ' + Math.round(pressurePa) + ' PA ' + Math.round(starK) + ' K', 12, 12);
    if (file) writePng(file, width, height, pixels);
    report.push({ ...info, file, scaleM: column.value.scaleM, lamps: view.value.lamps.slice(0, 3), sky: view.value.sky, cells: view.value.cells });
    const reportFile = picturePath('skies.json');
    if (reportFile) writeFileSync(reportFile, JSON.stringify(report, null, 2));
  }
  expect(drawn, JSON.stringify(report)).toBe(6);
}, 3600000);
