import { expect, it } from 'vitest';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { cameraFocalPx, cameraFrame, cameraRotationMatrix, defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { ARRIVES_S, Passing } from '../../../../src/engine/run/level/passing';
import { SystemNames } from '../../../../src/session/map/names';

const FRAME_S = 1 / 60, WIDTH = 800, HEIGHT = 600, WHITE = 0xffffffff;

function view() {
  const camera = { ...defaultCamera(WIDTH, HEIGHT), mode: 'fly' as const, fovYDeg: 60, flyPos: [0, 0, 0] as Vec3 };
  const r = cameraRotationMatrix(camera), focalPx = cameraFocalPx(camera), { shift } = cameraFrame(camera), depth = 1000;
  const at = (xPx: number, yPx: number): Vec3 => {
    const v = [(xPx - WIDTH / 2) * depth / focalPx, (yPx - HEIGHT / 2) * depth / focalPx, shift - depth];
    return [0, 1, 2].map(k => v.reduce((sum, x, i) => sum + x * r[3 * i + k]!, 0)) as Vec3;
  };
  return { camera, focalPx, at };
}

interface Shown { readonly share: number; readonly dx: number; readonly dy: number }

function sky() {
  const names = new SystemNames(), { camera, focalPx, at } = view();
  let nowS = 10;
  return (bodies: Readonly<Record<string, readonly [xPx: number, yPx: number]>>) => {
    const out = new FlatScene(), shown = new Map<string, Shown>();
    out.textWidth = text => 12 * text.length;
    out.text = (_space, _at, text, colour, dx = 0, dy = 0) => { shown.set(text, { share: (colour >>> 24) / 255, dx, dy }); };
    names.begin();
    for (const [name, px] of Object.entries(bodies)) names.add(camera, focalPx, name, at(...px), 0, name, WHITE, 1);
    names.draw(out, 0, camera, [], new Passing(nowS += FRAME_S));
    return shown;
  };
}

const MOST = 2 * FRAME_S / ARRIVES_S + .01;
function greatestStep(frames: readonly Map<string, Shown>[], name: string) {
  let most = 0;
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1]!.get(name) ?? { share: 0, dx: 0, dy: 0 }, b = frames[i]!.get(name) ?? { share: 0, dx: 0, dy: 0 };
    const sameSide = a.dx === b.dx && a.dy === b.dy;
    most = Math.max(most, sameSide ? Math.abs(a.share - b.share) : Math.max(a.share, b.share));
  }
  return most;
}

it('passes a name to its other side without a jump while another body goes through it', () => {
  const draw = sky(), frames = Array.from({ length: 400 }, (_, i) => draw({ EUROPA: [400, 300], IO: [200 + i, 300] }));
  const sides = new Set(frames.flatMap(f => { const one = f.get('EUROPA'); return one ? [one.dx + ' ' + one.dy] : []; }));
  expect(sides.size).toBeGreaterThan(1);
  expect(sides.size).toBeLessThan(4);
  for (const name of ['EUROPA', 'IO']) expect(greatestStep(frames, name), name).toBeLessThanOrEqual(MOST);
  expect(frames.at(-1)!.get('EUROPA')!.share).toBe(1);
});

it('keeps the side of a name while a neighbour trembles at its edge', () => {
  const draw = sky(), frames = Array.from({ length: 200 }, (_, i) => draw({ EUROPA: [400, 300], IO: [491 + (i % 2), 300] }));
  for (const name of ['EUROPA', 'IO']) expect(new Set(frames.map(f => { const { dx, dy } = f.get(name)!; return dx + ' ' + dy; })).size, name).toBe(1);
});

it('lets a name go and come at the edge of the picture without a jump', () => {
  const draw = sky(), frames = Array.from({ length: 600 }, (_, i) => draw({ EUROPA: [300 + (i < 300 ? 2 * i : 1200 - 2 * i), 300] }));
  expect(frames.some(f => !f.size)).toBe(true);
  const steepest = 1.5 * 2 / 36;
  expect(greatestStep(frames, 'EUROPA')).toBeLessThanOrEqual(MOST + steepest);
});

it('says that it still eases until every name stands', () => {
  const names = new SystemNames(), { camera, focalPx, at } = view(), out = new FlatScene();
  out.textWidth = () => 60;
  out.text = () => {};
  let nowS = 0;
  const draw = (...list: readonly string[]) => {
    names.begin();
    list.forEach((name, i) => { names.add(camera, focalPx, name, at(200 + 200 * i, 300), 0, name, WHITE, 1); });
    names.draw(out, 0, camera, [], new Passing(nowS += FRAME_S));
    return names.eases;
  };
  expect(draw('A')).toBe(false);
  let frames = 0;
  while (draw('A', 'B')) frames++;
  expect(frames).toBeGreaterThan(3);
  expect(frames).toBeLessThan(2 * ARRIVES_S / FRAME_S);
});
