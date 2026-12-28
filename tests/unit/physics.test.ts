import { expect, it } from 'vitest';
import { places, SAYS, type Rule } from '../../tools/checks/rules.mjs';

const check = (file: string, source: string) => places(new Map([
  ['src/core/physics/orbits/conic.ts', 'export type State = number;'],
  ['src/core/math/vec.ts', 'export type Vector3 = number[];'],
  ['src/engine/render/camera/flight/state.ts', 'export type CameraState = number;'],
  [file, source],
])).map(p => p.rule);

it.each<[Rule, string, string]>([
  ['core-physics', 'src/core/math/bad.ts', "import type { State } from '../physics/orbits/conic';"],
  ['core-physics', 'src/core/bad.ts', "export * from '@engine/core/physics/orbits/conic';"],
  ['core-physics', 'src/core/bad.ts', "const path = import('./physics/orbits/conic.js');"],
  ['world-camera', 'src/makers/thing.ts', "import type { CameraState } from '../engine/render/camera/flight/state';"],
  ['world-camera', 'src/universe/thing.ts', "type Bad = import('@engine/engine/render/camera/flight/state').CameraState;"],
  ['world-camera', 'src/core/bad.ts', "export * from '/src/engine/render/camera/flight/state';"],
  ['kepler', 'src/observe/sky/bad.ts', 'while (more) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));'],
  ['kepler', 'src/universe/bad.ts', 'for (;;) { const [s, c] = trig(x), f = x - e * s - M; x -= f / (1 - e * c); }'],
  ['exact', 'src/core/physics/orbits/new.ts', 'const x = Math.sin(y);'],
  ['exact', 'src/core/math/det.ts', 'const x = Math.cbrt(y);'],
  ['exact', 'src/core/math/vec.ts', 'const x = Math.hypot(y, z);'],
  ['kepler', 'src/journey/route/bad.ts', 'while (running) h -= (e * sinh(h) - h - m) / (e * cosh(h) - 1);'],
  ['kepler', 'src/makers/bad.ts', 'for (let i = 0; i < 8; i++) x = mean + sin(x) * eccentricity;'],
  ['kepler', 'src/session/bad.ts', 'while (more) { const s = sin(x), c = cos(x); x -= (x - s * e - m) / (1 - c * e); }'],
])('catches %s in %s', (rule, file, source) => {
  expect(check(file, source)).toContain(rule);
  expect(SAYS[rule]).toMatch(/Move|Pass|Use/);
});

it('permits physics to use maths, the world to use physics and a single residual to check a result', () => {
  expect(check('src/core/physics/orbits/test.ts', "import type { Vector3 } from '../../math/vec';")).toEqual([]);
  expect(check('src/universe/test.ts', "import type { State } from '../core/physics/orbits/conic';")).toEqual([]);
  expect(check('src/makers/test.ts', 'for (const x of angles) check(x - e * sin(x) - m);')).toEqual([]);
  expect(check('src/makers/test.ts', 'for (const x of a) check((x - e * sin(x)) / (1 - f * cos(x)));')).toEqual([]);
  expect(check('src/engine/render/view.ts', "import type { CameraState } from './camera/flight/state';")).toEqual([]);
  expect(check('src/core/physics/orbits/test.ts', 'while (more) x -= (x - e * sin(x) - m) / (1 - e * cos(x));')).toEqual([]);
});
