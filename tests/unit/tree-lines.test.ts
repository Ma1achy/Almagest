import { expect, it } from 'vitest';
import { cameraRotationMatrix, defaultCamera, type CameraState } from '../../src/core/camera';
import { cellLines, edgeLine, levelColour } from '../../src/engine/tree-lines';
import type { VtDebugNode } from '../../src/engine/volume/scene';

const outside: CameraState = { ...defaultCamera(800, 600), mode: 'orbit', orbitDistance: 9 };
const inside: CameraState = { ...outside, mode: 'fly', flyPos: [.5, .4, .3], nearClip: 1e-4 };
const cell = (level: number, lo: [number, number, number], edge: number, missing = false): VtDebugNode => ({ level, lo, edge, owner: 0, missing });

it('draws the twelve edges of a cell, and an edge two cells share once', () => {
  const count = (nodes: VtDebugNode[]) => cellLines(outside, nodes).reduce((n, g) => n + g.lines.length, 0);
  expect(count([cell(1, [0, 0, 0], 1)])).toBe(12);
  expect(count([cell(1, [0, 0, 0], 1), cell(1, [1, 0, 0], 1)])).toBe(20);
});

it('keeps the part before the eye of an edge that passes behind it', () => {
  const r = cameraRotationMatrix(inside), ahead = [-r[6]!, -r[7]!, -r[8]!], right = [r[0]!, r[1]!, r[2]!];
  const along = (t: number) => inside.flyPos!.map((x, k) => x + .1 * right[k]! + t * ahead[k]!) as [number, number, number];
  const line = edgeLine(inside, along(5), along(-5))!, back = edgeLine(inside, along(-5), along(5))!;
  expect(line.every(Number.isFinite)).toBe(true);
  expect(line[0]).toBeLessThan(inside.width);
  expect(line[2]).toBeGreaterThan(inside.width);
  expect(back).toEqual(line);
  expect(edgeLine(inside, along(-5), along(-1))).toBeNull();
});

it('tells neighbouring levels apart by colour, coarse borders wider and on top', () => {
  const hue = (level: number) => Number(/hsl\((\d+)/.exec(levelColour(level))![1]);
  for (let level = -3; level <= 15; level++) expect((hue(level) - hue(level - 1) + 360) % 360).toBe(28);
  const groups = cellLines(outside, [cell(0, [0, 0, 0], 2), cell(1, [0, 0, 0], 1), cell(2, [0, 0, 0], .5)]);
  expect(groups.map(g => g.level)).toEqual([2, 1, 0]);
  expect(groups[2]!.widthPx).toBeGreaterThan(groups[0]!.widthPx);
});

it('shows a cell that is not there yet apart from its level', () => {
  const groups = cellLines(outside, [cell(1, [0, 0, 0], 1), cell(1, [1, 0, 0], 1, true)]);
  expect(groups).toHaveLength(2);
  expect(groups[0]!.colour).not.toBe(groups[1]!.colour);
});
