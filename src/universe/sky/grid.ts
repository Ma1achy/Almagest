import { tileMpc } from '../web/stands';
import * as det from '../../core/math/det';
import { COARSEST } from '../address/field';
import { DEEPEST } from '../catalogue/hosts';
import { FINEST } from '../web/tree';
import type { Vec3 } from '../interface';
import type { Seen } from './index';
import { angularKpc, asHeld, type Stored } from './batch';

const edgeMpc = tileMpc(COARSEST), webMpc = tileMpc(FINEST), fineMpc = tileMpc(DEEPEST);
const cellKey = (x: number, y: number, z: number) => x + '/' + y + '/' + z;

class Cell {
  readonly children = new Map<string, Cell>();
  readonly rows = new Map<string, Stored>();
  mostKpc = 0;
  constructor(readonly owner: object, readonly x: number, readonly y: number, readonly z: number, readonly edge: number) {}

  fork(owner: object) {
    const copy = new Cell(owner, this.x, this.y, this.z, this.edge);
    copy.mostKpc = this.mostKpc;
    for (const [key, cell] of this.children) copy.children.set(key, cell);
    for (const [key, row] of this.rows) copy.rows.set(key, row);
    return copy;
  }

  get key() { return cellKey(this.x / this.edge, this.y / this.edge, this.z / this.edge); }

  distance2([x, y, z]: Vec3) {
    const dx = Math.max(0, this.x - x, x - this.x - this.edge);
    const dy = Math.max(0, this.y - y, y - this.y - this.edge);
    const dz = Math.max(0, this.z - z, z - this.z - this.edge);
    return dx * dx + dy * dy + dz * dz;
  }
}

export class SkyGrid {
  private cells = new Map<string, Cell>();
  private owner = {};

  fork() {
    const next = new SkyGrid();
    this.owner = {};
    next.cells = new Map(this.cells);
    return next;
  }

  change(row: Stored, remove: boolean) {
    const [x, y, z] = row.at;
    const update = (cells: Map<string, Cell>, edge: number) => {
      const a = Math.floor(x / edge), b = Math.floor(y / edge), c = Math.floor(z / edge), key = cellKey(a, b, c);
      let cell = cells.get(key);
      if (!cell) {
        cell = new Cell(this.owner, a * edge, b * edge, c * edge, edge);
        cells.set(key, cell);
      } else if (cell.owner !== this.owner) cells.set(key, cell = cell.fork(this.owner));
      return cell;
    };
    const coarse = update(this.cells, edgeMpc), web = update(coarse.children, webMpc), fine = update(web.children, fineMpc);
    if (remove) {
      fine.rows.delete(row.key);
      if (!fine.rows.size) web.children.delete(fine.key);
      if (!web.children.size) coarse.children.delete(web.key);
      if (!coarse.children.size) this.cells.delete(coarse.key);
    } else {
      fine.rows.set(row.key, row);
      fine.mostKpc = Math.max(fine.mostKpc, angularKpc(row));
      web.mostKpc = Math.max(web.mostKpc, fine.mostKpc);
      coarse.mostKpc = Math.max(coarse.mostKpc, web.mostKpc);
    }
  }

  nearest(eye: Vec3) {
    let best = Infinity;
    const scan = (cell: Cell) => {
      for (const fine of cell.children.values()) {
        if (fine.distance2(eye) >= best) continue;
        if (fine.children.size) { scan(fine); continue; }
        for (const { at } of fine.rows.values()) {
          const x = at[0] - eye[0], y = at[1] - eye[1], z = at[2] - eye[2];
          best = Math.min(best, x * x + y * y + z * z);
        }
      }
    };
    const here = this.cells.get(cellKey(Math.floor(eye[0] / edgeMpc), Math.floor(eye[1] / edgeMpc), Math.floor(eye[2] / edgeMpc)));
    if (here) scan(here);
    for (const cell of this.cells.values()) if (cell !== here && cell.distance2(eye) < best) scan(cell);
    return Math.sqrt(best);
  }

  candidates(eye: Vec3, radiusMpc: number, focalOverPixels = 0) {
    const result: Seen[] = [];
    const reaches = (cell: Cell) => cell.distance2(eye) <= det.whole(radiusMpc + cell.mostKpc / 1000 * focalOverPixels, 2);
    const scan = (cell: Cell) => {
      for (const fine of cell.children.values()) {
        if (!reaches(fine)) continue;
        if (fine.children.size) { scan(fine); continue; }
        for (const row of fine.rows.values()) {
          const x = row.at[0] - eye[0], y = row.at[1] - eye[1], z = row.at[2] - eye[2];
          const reachMpc = radiusMpc + angularKpc(row) / 1000 * focalOverPixels;
          if (x * x + y * y + z * z <= reachMpc * reachMpc) result.push(asHeld(row));
        }
      }
    };
    for (const cell of this.cells.values()) if (reaches(cell)) scan(cell);
    return result.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  }
}
