import { expect, it } from 'vitest';
import path from '../../../../../../../src/engine/render/light/lens/shaders/path.wgsl?raw';
import medium from '../../../../../../../src/engine/render/light/lens/shaders/medium.wgsl?raw';
import kerr from '../../../../../../../src/engine/render/light/lens/path/kerr.wgsl?raw';
import { mediumThrough, type Hole4 } from '../../../../../../../src/engine/simulate/light/lens/path/medium';
import type { Vector3 } from '../../../../../../../src/engine/simulate/light/lens/path/kerr';
import { able, runNative } from '../../../../../helpers/native';

const holes: readonly Hole4[] = [[-50, 0, 0, 1], [50, 0, 0, 1]];
const radius = 1024;
const centre: Vector3 = [0, 0, 0];

function start(impact: number): Vector3 {
  return [impact, -Math.sqrt(radius ** 2 - impact ** 2), 0];
}

// source: Majumdar (1947), Papapetrou (1947), static extremal charged binary. Its exact optical index is U², U = 1 + Σ M/r.
function exactBinary(from: Vector3, length: number): Vector3 {
  const derivative = ([x, y, z, dx, dy, dz]: number[]): number[] => {
    let potential = 1;
    const gradient = [0, 0, 0];
    for (const [cx, cy, cz, mass] of holes) {
      const offset = [x! - cx, y! - cy, z! - cz];
      const distance = Math.hypot(...offset);
      potential += mass / distance;
      for (let i = 0; i < 3; i++) gradient[i]! -= mass * offset[i]! / distance ** 3;
    }
    const tangent = [dx!, dy!, dz!];
    const along = gradient.reduce((sum, value, i) => sum + value * tangent[i]!, 0);
    return [...tangent, ...gradient.map((value, i) => 2 * (value - along * tangent[i]!) / potential)];
  };
  let state = [...from, 0, 1, 0];
  for (let step = 0; step < 10000; step++) {
    const [x, y, z, dx, dy, dz] = state;
    const along = x! * dx! + y! * dy! + z! * dz!;
    const toEdge = -along + Math.sqrt(along ** 2 + radius ** 2 - x! ** 2 - y! ** 2 - z! ** 2);
    if (toEdge < 1e-8) break;
    const h = Math.min(length, toEdge);
    const at = (rate: number[], dt: number) => state.map((value, i) => value + dt * rate[i]!);
    const first = derivative(state), second = derivative(at(first, h / 2));
    const third = derivative(at(second, h / 2)), fourth = derivative(at(third, h));
    state = state.map((value, i) => value + h / 6 * (first[i]! + 2 * second[i]! + 2 * third[i]! + fourth[i]!));
  }
  return [state[3]!, state[4]!, state[5]!];
}

it.skipIf(!able)('measures the shipping grouped index against an exact charged binary and leaves the singular group undecided', () => {
  const code = `${kerr}
${medium}
${path}
    var<private> path_count: vec4u;
    var<private> path_mass: array<PathMass, 2>;
    var<private> path_ball: array<PathBall, 1>;
    @group(0) @binding(0) var<storage, read> inputs: array<vec4f>;
    @group(0) @binding(1) var<storage, read_write> results: array<vec4f>;
    @compute @workgroup_size(1)
    fn probe(@builtin(global_invocation_id) id: vec3u) {
      path_count = vec4u(2u, 0u, 0u, 0u);
      let zero = vec3f(0.0);
      path_mass[0] = PathMass(vec3f(-50.0, 0.0, 0.0), 1.0, zero, 60.0, zero, 1024.0, 60.0, 1.0, 2.0, 0.0);
      path_mass[1] = PathMass(vec3f(50.0, 0.0, 0.0), 1.0, zero, 60.0, zero, 1024.0, 60.0, 1.0, 2.0, 0.0);
      var ray = PathRay(inputs[id.x].xyz, vec3f(0.0, 1.0, 0.0));
      let leaves = group_ray_in_picture(path_mass[0], &ray);
      results[id.x] = vec4f(ray.d, select(f32(path_hit.state), f32(PATH_SKY), leaves));
    }`;
  const cases = [start(-350), start(162), start(280), start(620)];
  const singular: Vector3 = [50.25, 0, 0];
  const all = [...cases, singular].flatMap(point => [...point, 0]);
  const answers = runNative(code, [Float32Array.from(all), new Float32Array(all.length)], all.length / 4);
  let mostAbsoluteRad = 0;
  let mostRelative = 0;
  for (const [i, from] of cases.entries()) {
    expect(answers[4 * i + 3]).toBe(1);
    const exact = exactBinary(from, 0.25);
    const coarser = exactBinary(from, 0.5);
    expect(Math.abs(exact[0] - coarser[0])).toBeLessThan(1e-9);
    const exactAngle = Math.atan2(exact[0], exact[1]);
    const approximateAngle = Math.atan2(answers[4 * i]!, answers[4 * i + 1]!);
    const cpu = mediumThrough(from, [0, 1, 0], holes, centre, radius, 0.08);
    expect(cpu.end).toBe('escaped');
    if (cpu.end !== 'escaped') continue;
    expect(approximateAngle - Math.atan2(cpu.d[0], cpu.d[1])).toBeCloseTo(0, 6);
    const difference = Math.abs(approximateAngle - exactAngle);
    mostAbsoluteRad = Math.max(mostAbsoluteRad, difference);
    mostRelative = Math.max(mostRelative, difference / Math.abs(exactAngle));
  }
  if (process.env.LENS_SURVEY === '1') console.log({ mostAbsoluteRad, mostRelative });
  expect(mostRelative).toBeLessThan(0.03);
  expect(answers.at(-1)).toBe(3);
  expect(mediumThrough(singular, [0, 1, 0], holes, centre, radius, 0.08)).toMatchObject({
    end: 'undecided', fault: { kind: 'outside-index-domain' },
  });
});
