import { mpcOf } from '../../universe/catalogue/index';
import { direction } from '../../core/math/cube';
import type { Vec3 } from '../../universe/interface';
import { path } from '../../universe/systems/orbits/orbit';
import { colourSamples, type Mixed } from './colours';
import { DEFAULT_DEPTH_BAR } from '../../kinds/planet/giants/profile';
import type { FieldValue, Limits } from '../field';
import { checkPoint, fieldAnswer, fieldOf, readField } from '../fields';
import { fieldSite, type FieldHost, type FieldPoint } from './site';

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
  const mixes: Mixed[] = [], flows: number[] = [];
  let geometry = 'points' as 'points' | 'line' | 'page', unit = '';
  function add(position: readonly number[], point: FieldPoint, from = host) {
    checkPoint(from, point);
    xyz.push(...position);
    const site = fieldSite(from, point), value = readField(field, site);
    samples.push(value);
    if (field.mix) mixes[samples.length - 1] = value === null ? undefined : field.mix(site);
    if (field.flow) flows.splice(3 * samples.length - 3, 3, ...value === null ? [0, 0, 0] : field.flow(site) ?? [0, 0, 0]);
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
      const line = (about: string, orbit: Parameters<typeof path>[2], from: FieldHost) => {
        geometry = 'line';
        const origin = host.where()!.get(about)!;
        for (const p of path(host.system()!, about, orbit, side * 4)) {
          const systemM = p.map((v, i) => v + origin[i]!) as Vec3;
          add(systemM, { ...centre, systemM }, from);
        }
      };
      if (field.shape === 'belt') {
        for (const belt of host.system()?.belts ?? []) {
          if (host.address.belt && belt.id !== host.address.belt) continue;
          ids.push(belt.id);
          line(belt.about, { a: (belt.inner + belt.outer) / 2, e: 0, inc: belt.inc, node: belt.node, peri: 0, phase: 0 },
            { ...host, address: { ...host.address, belt: belt.id } });
        }
        break;
      }
      const body = host.body();
      if (body?.orbit && body.about) line(body.about, body.orbit, host);
      else if (host.sun()) add(host.where()!.get(host.sun()!.id)!, centre);
      break;
    }
    default: {
      const body = field.shape === 'sun' ? host.sun() : field.shape === 'body' ? host.body() : undefined;
      if (body) { unit = 'm'; add(host.where()!.get(body.id)!, centre); }
      else add([0, 0, 0], centre);
    }
  }
  return {
    field: id, shape: field.shape, unit: field.unit, state: field.state, geometry, positionUnit: unit,
    /** Of the system whose metres the positions are. */ seed: unit === 'm' ? host.system()?.spec.seed : undefined, log: field.colour === 'powers of ten', positions: Float64Array.from(xyz), ids,
    side: geometry === 'page' ? side : 0,
    flow: field.flow && Float64Array.from({ length: 3 * samples.length }, (_, i) => flows[i] ?? 0),
    depthBar: field.reads.includes('planet.depthBar') ? centre.depthBar ?? DEFAULT_DEPTH_BAR : undefined,
    ...colourSamples(field, samples, view.limits, field.mix && mixes),
    pointer: view.pointer && fieldAnswer(host, id, view.pointer),
    eye: view.eye && fieldAnswer(host, id, view.eye),
  };
}
export type FieldPage = ReturnType<typeof fieldPage>;
