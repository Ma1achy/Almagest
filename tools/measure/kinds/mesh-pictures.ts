import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Made } from '../../../src/makers/shared/records/things';
import { drawBunches } from '../../../src/engine/simulate/surface/bunches';
import { measuredM, projection, type Surface } from '../../../src/engine/simulate/surface/measure';
import { facesOf } from '../../../src/engine/simulate/solid/geometry/bodies';
import type { Vector3 } from '../../../src/engine/simulate/solid/geometry/vec';
import { png } from '../observe/png';

interface Column { errorM: number; draw: (draw: (m: Surface) => void) => void }
const cell = 288;
export function switchSize(widthM: number, pixelM: number) {
  if (!(pixelM > 0 && Number.isFinite(pixelM))) throw new RangeError('Choose a measured switch with finite positive error');
  const side = Math.ceil(widthM / pixelM);
  return { side, zoom: Math.max(1, Math.floor(cell / side)), shrink: Math.ceil(side / cell) };
}

function sheet(out: string, name: string, columns: Column[], centreM: Vector3, widthM: number, axis: number) {
  mkdirSync(out, { recursive: true });
  const width = (cell + 2) * columns.length, height = 3 * (cell + 2);
  const rgb = new Uint8Array(width * height * 3).fill(255);
  function paint(i: number, row: number, col: Column, pixelM: number, full?: Uint8Array) {
    const { side, zoom, shrink } = switchSize(widthM, pixelM);
    const image = projection(side, centreM, side * pixelM, axis);
    col.draw(image.draw);
    const size = Math.ceil(side / shrink), pad = Math.floor((cell - size * zoom) / 2);
    const sums = new Float64Array(size * size), counts = new Uint32Array(sums.length);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const at = axis === 1 ? x * side + side - y - 1 : (side - y - 1) * side + x;
      const light = image.depth[at]! === -Infinity ? (24 / 255) ** 2 : image.light[at]!;
      const dest = Math.floor(y / shrink) * size + Math.floor(x / shrink);
      sums[dest]! += light;
      counts[dest]!++;
      if (full) {
        const start = 3 * (y * 2 * side + (row - 1) * side + x);
        full.fill(255 * Math.sqrt(light), start, start + 3);
      }
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const at = y * size + x, tone = 255 * Math.sqrt(sums[at]! / counts[at]!);
      const left = i * (cell + 2) + 1 + pad + x * zoom, top = row * (cell + 2) + 1 + pad + y * zoom;
      for (let j = 0; j < zoom; j++) {
        const start = ((top + j) * width + left) * 3;
        rgb.fill(tone, start, start + 3 * zoom);
      }
    }
  }
  const near = columns.at(-1)!;
  columns.forEach((col, i) => {
    const pixelM = col.errorM || columns[i - 1]!.errorM;
    const { side } = switchSize(widthM, pixelM);
    const full = side > cell && col !== near ? new Uint8Array(6 * side * side) : undefined;
    paint(i, 0, col, widthM / cell);
    paint(i, 1, col, pixelM, full);
    paint(i, 2, near, pixelM, full);
    if (full) png(join(out, name + '-' + (i + 1) + '.png'), side * 2, side, full);
  });
  png(join(out, name + '.png'), width, height, rgb);
}
export function pictures(out: string, id: string, made: Map<string, Made>, heightM: number) {
  const get = (job: string) => made.get(job)!;
  const error = (m: Made) => measuredM(m.error!, id === 'tree');
  if (id === 'tree') {
    const columns = Array.from({ length: 7 }, (_, i): Column => {
      const wood = get('wood' + (i + 1)), leaves = get((i < 3 ? 'crown' : 'leaves') + (i + 1));
      return { errorM: i < 3 ? error(leaves) : Math.max(error(wood), error(leaves)), draw(draw) {
        draw(facesOf(wood, 5));
        drawBunches(leaves, draw);
      } };
    });
    sheet(out, id, columns, [0, 0, heightM / 2], heightM * 1.2, 1);
  } else if (id === 'red-deer') {
    const columns = ['skin1', 'skin2', 'skin3', 'skin3', 'skin4'].map((name, i): Column => {
      const m = get(name);
      return { errorM: Math.max(error(m), i < 3 ? get('tufts').error!.omittedM : 0), draw(draw) {
        draw(facesOf(m, 8, m.words[2]));
        if (i > 2) draw(facesOf(get('tufts'), 8, get('tufts').words[2]));
      } };
    });
    sheet(out, id, columns, [0, 0, .9], 2.7, 1);
  } else {
    const columns = ['faces', 'laid'].map((name): Column => {
      const m = get(name);
      return { errorM: error(m), draw(draw) { const mesh = facesOf(m, 6);
        for (let v = 0; v < mesh.p.length; v += 3) {
          const x = mesh.p[v]!, y = mesh.p[v + 1]!;
          mesh.p[v] = -.8 * x + .6 * y;
          mesh.p[v + 1] = -.6 * x - .8 * y;
        }
        draw(mesh); } };
    });
    sheet(out, id, columns, [0, 0, 3], 10, 1);
  }
}
