import type { Millimetres } from '../../../../core/units';
import { sensorFootprint, type SensorPlane } from './footprint';
import type { LensOpening } from './opening';
import { pupilMesh } from './ray-map';

interface Vertex {
  x: number;
  y: number;
  u: number;
  v: number;
  clearance: number;
  power: number;
}

// source: Sutherland & Hodgman, Reentrant Polygon Clipping. Interpolate pupil coordinates even across reversed sensor triangles.
function clip(poly: Vertex[], axis: 'x' | 'y' | 'clearance', bound: number, sign: number) {
  const result: Vertex[] = [];
  let a = poly.at(-1)!;
  for (const b of poly) {
    const da = (a[axis] - bound) * sign;
    const db = (b[axis] - bound) * sign;
    if ((da < 0) !== (db < 0)) {
      const t = da / (da - db);
      result.push({
        x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
        u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t,
        power: a.power + (b.power - a.power) * t, clearance: a.clearance + (b.clearance - a.clearance) * t,
      });
    }
    if (db >= 0) result.push(b);
    a = b;
  }
  return result;
}

type Deposit = (xPx: number, yPx: number, power: number, pupilX: number, pupilY: number) => void;

// source: Hullin et al. 2011 §4.1, integrate the preimage area, including folds and vanishing determinants.
function triangle(a: Vertex, b: Vertex, c: Vertex, add: Deposit, total: Deposit, bounds?: Bounds) {
  if (Math.max(a.clearance, b.clearance, c.clearance) < 0) return;
  if (!Number.isFinite(a.clearance + b.clearance + c.clearance)) return;
  const tri = [a, b, c];
  const poly = Math.min(a.clearance, b.clearance, c.clearance) < 0 ? clip(tri, 'clearance', 0, 1) : tri;
  const x0 = Math.round(Math.min(a.x, b.x, c.x));
  const x1 = Math.round(Math.max(a.x, b.x, c.x));
  const y0 = Math.round(Math.min(a.y, b.y, c.y));
  const y1 = Math.round(Math.max(a.y, b.y, c.y));
  const left = bounds ? Math.max(x0, 0) : x0;
  const right = bounds ? Math.min(x1, bounds.width - 1) : x1;
  const top = bounds ? Math.max(y0, 0) : y0;
  const bottom = bounds ? Math.min(y1, bounds.height - 1) : y1;
  integrate(poly, 0, 0, total);
  if (left > right || top > bottom) return;
  for (let y = top; y <= bottom; y++) {
    const row = y0 === y1 ? poly : clip(clip(poly, 'y', y - 0.5, 1), 'y', y + 0.5, -1);
    if (row.length < 3) continue;
    for (let x = left; x <= right; x++) {
      const cell = x0 === x1 ? row : clip(clip(row, 'x', x - 0.5, 1), 'x', x + 0.5, -1);
      integrate(cell, x, y, add);
    }
  }
}

interface Bounds {
  readonly width: number;
  readonly height: number;
}

function integrate(cell: Vertex[], x: number, y: number, add: Deposit) {
  const p = cell[0]!;
  for (let i = 2; i < cell.length; i++) {
    const q = cell[i - 1]!;
    const r = cell[i]!;
    const area = Math.abs((q.u - p.u) * (r.v - p.v) - (r.u - p.u) * (q.v - p.v)) / 2;
    const power = area * (p.power + q.power + r.power) / 3;
    if (power > 0) add(x, y, power, (p.u + q.u + r.u) / 3, (p.v + q.v + r.v) / 3);
  }
}

export interface SourcePosition {
  readonly xPx: number;
  readonly yPx: number;
  readonly depthM: number;
}

export interface Detector extends SensorPlane {
  readonly centerXPx: number;
  readonly centerYPx: number;
}

export interface PixelPower {
  red: number;
  green: number;
  blue: number;
  pupilXMm: Millimetres;
  pupilYMm: Millimetres;
}

export function pupilIntegral(
  opening: LensOpening, detector: Detector, source: SourcePosition, side: number, geometric = false, bounds?: Bounds,
) {
  const scale = detector.pitchMm / opening.paraxial.effectiveFocalLengthMm;
  const fieldX = (source.xPx - detector.centerXPx) * scale;
  const fieldY = (source.yPx - detector.centerYPx) * scale;
  const mesh = pupilMesh(opening, fieldX, fieldY, 1 / source.depthM, side);
  const rows = new Map<number, Map<number, PixelPower>>();
  const sums = [0, 0, 0];
  for (const band of mesh) {
    const { clearanceMm, rgbWeight } = band;
    const { xPx, yPx, power } = sensorFootprint(band, detector, clearanceMm, geometric);
    const stepMm = band.windowMm / side;
    const center = (side - 1) / 2;
    const total = (_x: number, _y: number, weight: number) => {
      sums[0]! += weight * rgbWeight[0];
      sums[1]! += weight * rgbWeight[1];
      sums[2]! += weight * rgbWeight[2];
    };
    const add: Deposit = (x, y, weight, u, v) => {
      const red = weight * rgbWeight[0];
      const green = weight * rgbWeight[1];
      const blue = weight * rgbWeight[2];
      if (bounds && (x < 0 || y < 0 || x >= bounds.width || y >= bounds.height)) return;
      let row = rows.get(y);
      if (!row) rows.set(y, row = new Map());
      let cell = row.get(x);
      if (!cell) row.set(x, cell = { red: 0, green: 0, blue: 0, pupilXMm: 0, pupilYMm: 0 });
      cell.red += red;
      cell.green += green;
      cell.blue += blue;
      const moment = (red + green + blue) * stepMm;
      cell.pupilXMm += moment * (u - center);
      cell.pupilYMm += moment * (v - center);
    };
    const vertices = Array.from(clearanceMm, (clearance, i) => ({
      x: source.xPx + xPx[i]!, y: source.yPx + yPx[i]!,
      u: i % side, v: Math.floor(i / side), power: power[i]!, clearance,
    }));
    for (let i = 0; i < vertices.length; i++) {
      if (i % side && i >= side) {
        const a = vertices[i - side - 1]!;
        const d = vertices[i]!;
        triangle(a, vertices[i - side]!, d, add, total, bounds);
        triangle(d, vertices[i - 1]!, a, add, total, bounds);
      }
      const j = i + vertices.length;
      if (power[j]) {
        total(0, 0, power[j]!);
        add(Math.round(source.xPx + xPx[j]!), Math.round(source.yPx + yPx[j]!), power[j]!, center, center);
      }
    }
  }
  for (const row of rows.values()) {
    for (const cell of row.values()) {
      const sum = cell.red + cell.green + cell.blue;
      if (sum) {
        cell.pupilXMm /= sum;
        cell.pupilYMm /= sum;
      }
      if (sums[0]) cell.red /= sums[0];
      if (sums[1]) cell.green /= sums[1];
      if (sums[2]) cell.blue /= sums[2];
    }
  }
  return rows;
}
