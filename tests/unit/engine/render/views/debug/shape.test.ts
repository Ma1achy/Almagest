import { expect, it } from 'vitest';
import { WgslExec, WgslParser, WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import { shapeCode } from '../../../../../../src/engine/render/views/debug/measure.gpu';
import { shapeViews } from '../../../../../../src/engine/render/views/debug/shape.dev';
import { cornerNormals } from '../../../../../../src/engine/render/views/debug/smoothing.dev';
import { viewByName } from '../../../../../../src/engine/render/views/debug/views.dev';
import { GRID, readProbe } from '../../../../../../src/engine/render/views/values.dev';

it('offers each triangle measurement with its own scale and unit through the same picker', () => {
  for (const [i, { id, scale, unit }] of shapeViews.entries()) {
    expect(viewByName(id)).toMatchObject({ onBare: { scale, look: { what: 'shape', unit, channel: [i, 0, 0, 0] } } });
  }
  expect(new WgslReflect(shapeCode).entry.fragment.map(entry => entry.name)).toContain('strokePixel');
});

it('uses the diagonal as well as the two legs and measures projected area in square pixels', () => {
  const shader = shapeCode + `
    @group(1) @binding(0) var<storage, read_write> readings: array<f32>;
    @compute @workgroup_size(1) fn testShape() {
      let dx = vec3f(-0.25, 0.25, 0.0);
      let dy = vec3f(-0.125, 0.0, 0.125);
      readings[0] = triangleMetric(TRIANGLE_SIZE, vec3f(0.0), dx, dy);
      readings[1] = triangleMetric(WIREFRAME, vec3f(0.0, 0.5, 0.5), dx, dy);
      readings[2] = triangleMetric(WIREFRAME, vec3f(0.5, 0.25, 0.25), dx, dy);
      readings[3] = directionReading(vec3f(1, 0, 0), vec3f(0, 0, 1)).w;
    }`;
  const readings = new Float32Array(4);
  new WgslExec(new WgslParser().parse(shader)).dispatchWorkgroups('testShape', 1, { 1: [readings] });
  expect([...readings]).toEqual([16, 0, 1, 90]);
});

it('weights normals by area without welding equal coordinates in different spaces', () => {
  const scene = new FlatScene();
  scene.triangle(0, [0,0,0], [1,0,0], [0,1,0], 0);
  scene.triangle(0, [0,0,0], [0,0,2], [1,0,0], 0);
  scene.triangle(1, [0,0,0], [0,1,0], [1,0,0], 0);
  const normals = cornerNormals(scene.patches);
  expect(normals[1]).toBeCloseTo(2 / Math.sqrt(5));
  expect(normals[2]).toBeCloseTo(1 / Math.sqrt(5));
  expect([...normals.slice(18, 21)]).toEqual([0,0,-1]);
});

it('distinguishes a mark from a measured zero at the pointer', () => {
  const [stride, height] = GRID, probe = new Float32Array(stride * (height + 1)).fill(-1);
  probe.set([-1, 1, 3, 2], height * stride);
  expect(readProbe(probe, stride, true).under).toEqual({ what: 'no surface', item: 1, metres: 2 });
  probe.set([0, 1, 1, 2], height * stride);
  expect(readProbe(probe, stride, true).under?.value).toBe(0);
});

it('preserves the low part of a shared edge and represents a measured zero distinctly from absence', () => {
  const shader = shapeCode + `
    @group(1) @binding(0) var<storage, read_write> results: array<f32>;
    @compute @workgroup_size(1) fn readEdge() {
      let high = vec3f(1e10);
      results[0] = difference(high, vec3f(1), high, vec3f(0.75)).x;
      results[1] = numberReading(0.0).w;
      results[2] = numberReading(-1.0).w;
      results[3] = turnDegrees(vec3f(0, 0, 1), vec3f(0, 0, -1));
    }`;
  const results = new Float32Array(4);
  new WgslExec(new WgslParser().parse(shader)).dispatchWorkgroups('readEdge', 1, { 1: [results] });
  expect([...results]).toEqual([.25, 0, -1, 180]);
});
