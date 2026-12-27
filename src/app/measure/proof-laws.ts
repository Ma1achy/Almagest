import { perMicron, radiance } from '../../core/planck';
import { integrate } from '../../core/quadrature';
import { lightAtPoint } from '../../engine/body/light-at-point';
import type { BodyFrame } from '../../engine/body/body-frame';
import { gasScaleM } from '../../core/gas-scale';
import { outward } from '../../engine/body/system';
import type { BodyScene } from '../../engine/body/scene';
import { dot, len, sub, unit } from '../../engine/solid/vec';
import { orbitAxes, phaseOf } from '../../universe/systems/orbit';
import { STEFAN, type StarSystem } from '../../universe/systems/record';
import type { UniverseClock } from '../../universe/clock';
import { MILLENNIUM, type Readings } from './proof';
import { Missing } from './missing';

export function blackBody(temperatureK: number) {
  // source: Planck's law, exitance = pi times radiance. Integrate in log wavelength around Wien's peak (um K).
  const peakUm = 2897.77 / temperatureK;
  const sumWm2 = integrate(x => {
    const um = peakUm * Math.exp(x);
    return [Math.PI * um * radiance(temperatureK, um) / perMicron(um)];
  }, -6, 12)[0]!;
  return { temperatureK, sumWm2, lawWm2: STEFAN * temperatureK ** 4 };
}

export function starlight(f: BodyFrame, green: [number, number][]): Readings['light'] {
  const row = f.order.findIndex(s => s.air && s.gravity);
  const k = f.sourceRow.findIndex(i => f.order[i]!.albedo === undefined);
  if (row < 0 || k < 0) throw new Missing('Need air and a sun in the body pass');
  const world = f.order[row]!, sourceRow = f.sourceRow[k]!, star = f.order[sourceRow]!;
  const normal = unit(sub(f.eyeKm[sourceRow]!, f.eyeKm[row]!));
  const farM = len(sub(star.position, world.position));
  const emitted = green.reduce((sum, [um, w]) => sum + w * radiance(star.temperatureK, um), 0);
  const sample = (kind: string, heightM: number) => {
    const distanceM = farM - world.radiusM - heightM;
    const flux = lightAtPoint(f, row, normal, k, heightM).light[1];
    // source: engine/body/frame.ts, solid angle of the stellar disc at the receiving surface.
    return { kind, distanceM, flux, expected: Math.PI * emitted * (star.radiusM / distanceM) ** 2 };
  };
  return { source: star.id, samples: [sample('surface', 0), sample('volume', gasScaleM(world.air!, world.gravity!)),
    sample('point', world.radiusM)] };
}

export { bends } from './proof-lens';

export function orbitError(system: StarSystem, scene: BodyScene) {
  const rotate = outward(system);
  const positions = new Map(scene.spheres.map(s => [s.id, s.position]));
  const errors: number[] = [];
  for (const body of system.bodies) {
    const orbit = body.orbit, origin = body.about && positions.get(body.about), at = positions.get(body.id);
    if (!orbit || !origin || !at) continue;
    // source: Kepler's equation, solve for eccentric anomaly from the rendered position in the orbital plane.
    const [major, minor, pole] = orbitAxes(system, body.about, orbit).map(rotate);
    const delta = sub(at, origin);
    const cos = dot(delta, major!) / orbit.a + orbit.e;
    const sin = dot(delta, minor!) / (orbit.a * Math.sqrt(1 - orbit.e ** 2));
    const phase = phaseOf(system, body.id, orbit, scene.time);
    const error = Math.atan2(sin, cos) - orbit.e * sin - 2 * Math.PI * phase;
    errors.push(Math.max(Math.abs(dot(delta, pole!) / orbit.a), Math.abs(Math.hypot(cos, sin) - 1),
      Math.abs(Math.atan2(Math.sin(error), Math.cos(error)))));
  }
  return { orbits: errors.length, residual: Math.max(0, ...errors) };
}

export async function clockReading(clock: UniverseClock, system: StarSystem, frame: () => Promise<BodyScene>) {
  const start = clock.now, first = await frame(), before = orbitError(system, first);
  const snapshot = (s: BodyScene) => {
    const values: unknown[] = [];
    JSON.stringify(s.spheres, (key, x) => {
      if (typeof x === 'number' && !Number.isFinite(x)) throw Error('Non-finite body value ' + key + ' = ' + x);
      values.push(key, x && typeof x === 'object' ? Object.keys(x).length : x);
      return typeof x === 'bigint' ? String(x) : x;
    });
    return values;
  };
  const saved = snapshot(first);
  try {
    clock.now += MILLENNIUM;
    const ahead = await frame(), after = orbitError(system, ahead);
    const elapsed = ahead.time - first.time;
    let movedM = 0;
    for (const body of ahead.spheres) {
      const old = first.spheres.find(s => s.id === body.id);
      if (old) movedM = Math.max(movedM, len(sub(body.position, old.position)));
    }
    clock.now -= MILLENNIUM;
    const back = await frame(), returned = back.time - first.time, values = snapshot(back);
    let changed = Math.abs(values.length - saved.length);
    for (let i = 0; i < Math.min(values.length, saved.length); i++) if (!Object.is(saved[i], values[i])) changed++;
    return { elapsed, returned, bodies: first.spheres.length, movedM, changed, orbits: Math.min(before.orbits, after.orbits),
      residual: Math.max(before.residual, after.residual) };
  } finally { clock.now = start; }
}
