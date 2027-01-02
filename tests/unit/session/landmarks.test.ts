import { expect, it } from 'vitest';
import { sub, type Vector3 } from '../../../src/core/math/vec';
import { cameraQuaternionFromRows, facingRows } from '../../../src/engine/render/camera/flight/orientation';
import { defaultCamera, projectPoint3DToScreen, type CameraState } from '../../../src/engine/render/camera/flight/state';
import { there } from '../../../src/makers/land/planet-sites/site-place';
import { landKind } from '../../../src/makers/land/terrain/patterns/place';
import { PRISM, SMALL, rim } from '../../../src/makers/land/terrain/patterns/lands/springs';
import { designNamed } from '../../../src/session/worlds/design';

function projection(eye: Vector3, forward: Vector3, up: Vector3, fovYDeg: number) {
  const camera: CameraState = {
    ...defaultCamera(480, 270), mode: 'fly', flyPos: eye, focalLength_mm: undefined, fovYDeg,
    flyQuat: cameraQuaternionFromRows(facingRows(forward, up).flat()),
  };
  return (p: Vector3) => projectPoint3DToScreen(camera, ...p)!;
}

function sceneOf(name: string) {
  const design = designNamed(name)!, { look, spheres } = design.scene;
  const body = spheres.find(b => b.id === design.body)!;
  const project = projection(sub(look!.eye, body.position), look!.fwd, look!.up, look!.fov);
  const { land, R, lift } = landKind(name);
  return { land, screen: (x: number, y: number, z: number) => project(there({ R, from: [0, 0] }, x, y, z + lift)) };
}

function edge({ v }: typeof PRISM, degrees: number): Vector3 {
  const angle = degrees * Math.PI / 180, x = Math.cos(angle), y = Math.sin(angle);
  const distanceM = v.r - rim(v, v.x + v.r * x, v.y + v.r * y);
  return [v.x + distanceM * x, v.y + distanceM * y, 0];
}

it('keeps the sharp western point and all 180 spring rim samples in their old places', () => {
  const { screen, land } = sceneOf('kind-spring-air');
  // source: land-kinds/render.ts:25–26, spring-air horizontal lens and local eye above the water datum in views/kinds.json.
  const { x, y, pitch, fov } = land.cam, tilt = pitch * Math.PI / 180;
  const old = projection([x, y, 61.088084], [0, Math.cos(tilt), Math.sin(tilt)], [0, 0, 1],
    Math.atan(Math.tan(fov * Math.PI / 360) * 270 / 480) * 360 / Math.PI);
  const errors = Array.from({ length: 180 }, (_, i) => {
    const p = edge(PRISM, i * 2), [a, b] = old(p), [u, v] = screen(...p);
    return Math.hypot(u - a, v - b);
  });
  const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
  expect(Math.max(...errors)).toBeLessThan(.1);
  expect(mean).toBeLessThan(.1);
  expect(screen(...edge(PRISM, 170))[0]).toBeLessThan(screen(PRISM.v.x, PRISM.v.y, 0)[0]);
  expect(screen(...edge(PRISM, 72))[0]).toBeGreaterThan(240);
});

it('keeps the far lip, centre and eastern shelf in order across the small spring', () => {
  const { screen } = sceneOf('kind-spring-pool');
  const far = screen(...edge(SMALL, 106)), centre = screen(SMALL.v.x, SMALL.v.y, 0), shelf = screen(...edge(SMALL, 30));
  expect(far[0]).toBeLessThan(centre[0]);
  expect(centre[0]).toBeLessThan(shelf[0]);
  expect(shelf[0]).toBeLessThan(480);
});

it('keeps the three tepui cliff tops in the old west-to-east order', () => {
  const { screen, land } = sceneOf('kind-tepui');
  // source: land-kinds/lands/wet.ts:11–12, first crossing of 800 m on each transect at 5 m spacing.
  for (const [x, column] of [[-850, 24], [550, 259], [1650, 392]] as const) {
    let y = 3000;
    while (y < 8500 && land.base(x, y, 1) < 800) y += 5;
    expect(y).toBeLessThan(8500);
    expect(Math.round(screen(x, y, land.base(x, y, 1))[0])).toBe(column);
  }
});
