import { mpcOf } from '../universe/catalogue';
import { direction } from '../core/cube';
import type { Vec3 } from '../universe/interface';
import { path } from '../universe/systems/orbit';
import { colourSamples } from './field-colours';
import type { FieldValue, Limits } from './field';
import { checkPoint, fieldAnswer, fieldOf, readField } from './fields';
import { fieldSite, type FieldHost, type FieldPoint } from './field-site';

export interface FieldView {
  side: number;
  edge?: boolean;
  centre?: FieldPoint;
  halfMpc?: number;
  halfKpc?: number;
  halfM?: number;
  face?: number;
  halfFace?: number;
  u?: number;
  v?: number;
  limits?: Limits;
  pointer?: FieldPoint;
  eye?: FieldPoint;
}

export function fieldPage(host: FieldHost, id: string, view: FieldView) {
  const field = fieldOf(id), { side, centre = {}, face = 0 } = view;
  if (!Number.isInteger(side) || side < 2 || side > 65) throw new RangeError('Use 2 to 65 nodes per side');
  if (!Number.isInteger(face) || face < 0 || face > 5) throw new RangeError('Use a cube face from 0 to 5');
  checkPoint(host, centre);
  const samples: (FieldValue | null)[] = [], xyz: number[] = [], ids: string[] = [];
  let geometry: 'points' | 'line' | 'page' = 'points', unit = '';
  function add(position: readonly number[], point: FieldPoint, from = host) {
    checkPoint(from, point);
    xyz.push(...position);
    samples.push(readField(field, fieldSite(from, point)));
  }
  function grid(at: (x: number, y: number) => void) {
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) at(2 * i / (side - 1) - 1, 2 * j / (side - 1) - 1);
  }
  function slice(key: 'discKpc' | 'webMpc' | 'systemM', half: number | undefined, units: string) {
    if (!half || half <= 0 || !Number.isFinite(half)) throw new RangeError('Give a positive half width in ' + units);
    unit = units;
    grid((x, y) => {
      const p: Vec3 = [...(centre[key] ?? [0, 0, 0])];
      p[0] += half * x;
      p[view.edge ? 2 : 1] += half * y;
      add(p, { ...centre, [key]: p });
    });
  }
  if (field.sample) switch (field.shape) {
    case 'web': geometry = 'page'; slice('webMpc', view.halfMpc, 'Mpc'); break;
    case 'disc': geometry = 'page'; slice('discKpc', view.halfKpc, 'kpc'); break;
    case 'space': geometry = 'page'; slice('systemM', view.halfM, 'm'); break;
    case 'halo': {
      unit = 'Mpc';
      const record = host.record();
      if (record) add(mpcOf(record.place), centre);
      break;
    }
    case 'region': {
      unit = 'kpc';
      for (const c of host.regions().values()) {
        const discKpc = c.centre.map(x => x * host.disc()!.units.kpcPerUnit) as Vec3;
        ids.push(c.id);
        add(discKpc, { ...centre, discKpc }, { ...host, address: { ...host.address, region: c.id } });
      }
      break;
    }
    case 'globe':
    case 'ground': {
      geometry = 'page'; unit = 'direction';
      const half = view.halfFace ?? 1;
      if (!Number.isFinite(half) || half <= 0) throw new RangeError('Give a positive half width on the face');
      grid((x, y) => {
        const u = (view.u ?? 0) + x * half, v = (view.v ?? 0) + y * half;
        if (field.shape === 'globe' && view.face === undefined) {
          const r2 = u * u + v * v;
          if (r2 > 1) { samples.push(null); xyz.push(0, 0, 0); return; }
          const dir: Vec3 = [Math.sqrt(1 - r2), u, v];
          add(dir, { ...centre, dir });
        } else {
          const dir = direction(face, u, v);
          add(dir, { ...centre, dir });
        }
      });
      break;
    }
    case 'belt':
    case 'orbit': {
      unit = 'm';
      const belt = field.shape === 'belt' && host.system()?.belts.find(b => b.id === host.address.belt);
      const body = field.shape === 'orbit' && host.body();
      const about = belt ? belt.about : body ? body.about : null;
      const orbit = belt ? { a: (belt.inner + belt.outer) / 2, e: 0, inc: belt.inc, node: belt.node, peri: 0, phase: 0 }
        : body ? body.orbit : null;
      if (orbit && about) {
        geometry = 'line';
        const origin = host.where()!.get(about)!;
        for (const p of path(host.system()!, about, orbit, side * 4)) {
          const systemM = p.map((v, i) => v + origin[i]!) as Vec3;
          add(systemM, { ...centre, systemM });
        }
      } else if (field.shape === 'orbit' && host.sun()) add(host.where()!.get(host.sun()!.id)!, centre);
      break;
    }
    default: {
      const body = field.shape === 'sun' ? host.sun() : field.shape === 'body' ? host.body() : undefined;
      if (body) { unit = 'm'; add(host.where()!.get(body.id)!, centre); }
      else add([0, 0, 0], centre);
    }
  }
  return {
    field: id, unit: field.unit, state: field.state, geometry, positionUnit: unit, positions: Float64Array.from(xyz), ids,
    side: geometry === 'page' ? side : 0,
    ...colourSamples(field, samples, view.limits),
    pointer: view.pointer && fieldAnswer(host, id, view.pointer),
    eye: view.eye && fieldAnswer(host, id, view.eye),
  };
}
export type FieldPage = ReturnType<typeof fieldPage>;
