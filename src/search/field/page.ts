import { unhandled, failed, succeeded, type Result } from '../../core/result';
import { mpcOf } from '../../universe/catalogue/index';
import { direction } from '../../core/math/geometry/cube';
import type { Vec3 } from '../../universe/interface';
import { path } from '../../universe/systems/orbits/orbit';
import { colourSamples, type Mixed, type Colours, type ColourFault } from './colours';
import { DEFAULT_DEPTH_BAR } from '../../kinds/land/planet/giants/profile';
import type { FieldValue, Limits, Field } from '../field';
import { checkPoint, fieldAnswer, lookupField, readField, type PointFault, type UnknownField } from '../fields';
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

type Answer = Extract<ReturnType<typeof fieldAnswer>, { ok: true }>['value'];
export interface FieldPage extends Colours {
  field: string; shape: Field['shape']; unit: string; state: Field['state'];
  geometry: 'points' | 'line' | 'page'; positionUnit: string; seed?: number; log: boolean;
  positions: Float64Array<ArrayBuffer>; ids: string[]; side: number; flow?: Float64Array;
  depthBar?: number; pointer?: Answer; eye?: Answer;
}
type WidthFault = { kind: 'width'; half?: number; units: string; message: string };
export type PageFault = WidthFault | PointFault | ColourFault | UnknownField
  | { kind: 'side'; side: number; message: string } | { kind: 'face'; face: number; message: string }
  | { kind: 'face width'; half: number; message: string };
export function fieldPage(host: FieldHost, id: string, view: FieldView, opened?: Field): Result<FieldPage, PageFault> {
  const found = lookupField(id);
  if (!found.ok) return found;
  const field = opened ?? found.value, { side, centre = {}, face = 0 } = view;
  if (!Number.isInteger(side) || side < 2 || side > 65) return failed({ kind: 'side', side, message: 'Use 2 to 65 nodes per side' });
  if (!Number.isInteger(face) || face < 0 || face > 5) return failed({ kind: 'face', face, message: 'Use a cube face from 0 to 5' });
  const checked = checkPoint(host, centre);
  if (!checked.ok) return checked;
  let invalid: Extract<ReturnType<typeof checkPoint>, { ok: false }> | undefined;
  const samples: (FieldValue | null)[] = [], xyz: number[] = [], ids: string[] = [];
  const mixes: Mixed[] = [], flows: number[] = [];
  let geometry = 'points' as 'points' | 'line' | 'page', unit = '';
  function add(position: readonly number[], point: FieldPoint, from = host) {
    if (invalid) return;
    const at = checkPoint(from, point);
    if (!at.ok) { invalid = at; return; }
    xyz.push(...position);
    const site = fieldSite(from, point), value = readField(field, site);
    samples.push(value);
    if (field.mix) mixes[samples.length - 1] = value === null ? undefined : field.mix(site);
    if (field.flow) flows.splice(3 * samples.length - 3, 3, ...value === null ? [0, 0, 0] : field.flow(site) ?? [0, 0, 0]);
  }
  function grid(at: (x: number, y: number) => void) {
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) at(2 * i / (side - 1) - 1, 2 * j / (side - 1) - 1);
  }
  function slice(key: 'discKpc' | 'webMpc' | 'systemM', half: number | undefined, units: string): Result<void, WidthFault> {
    if (!half || half <= 0 || !Number.isFinite(half)) return failed({ kind: 'width', half, units, message: 'Give a positive half width in ' + units });
    unit = units;
    grid((x, y) => {
      const p: Vec3 = [...(centre[key] ?? [0, 0, 0])];
      p[0] += half * x;
      p[view.edge ? 2 : 1] += half * y;
      add(p, { ...centre, [key]: p });
    });
    return succeeded(undefined);
  }
  let sliced: Result<void, WidthFault> | undefined;
  if (field.sample) switch (field.shape) {
    case 'web': geometry = 'page'; sliced = slice('webMpc', view.halfMpc, 'Mpc'); break;
    case 'disc': geometry = 'page'; sliced = slice('discKpc', view.halfKpc, 'kpc'); break;
    case 'space': geometry = 'page'; sliced = slice('systemM', view.halfM, 'm'); break;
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
      if (!Number.isFinite(half) || half <= 0) return failed({ kind: 'face width', half, message: 'Give a positive half width on the face' });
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
    case 'body': case 'epoch': case 'sun': case 'system': {
      const body = field.shape === 'sun' ? host.sun() : field.shape === 'body' ? host.body() : undefined;
      if (body) { unit = 'm'; add(host.where()!.get(body.id)!, centre); }
      else add([0, 0, 0], centre);
      break;
    }
    default: return unhandled(field.shape);
  }
  if (sliced && !sliced.ok) return sliced;
  if (invalid) return invalid;
  const colours = colourSamples(field, samples, view.limits, field.mix && mixes);
  if (!colours.ok) return colours;
  const pointer = view.pointer && fieldAnswer(host, id, view.pointer, field);
  if (pointer && !pointer.ok) return pointer;
  const eye = view.eye && fieldAnswer(host, id, view.eye, field);
  if (eye && !eye.ok) return eye;
  return succeeded({
    field: id, shape: field.shape, unit: field.unit, state: field.state, geometry, positionUnit: unit,
      seed: unit === 'm' ? host.system()?.spec.seed : undefined, log: field.colour === 'powers of ten', positions: Float64Array.from(xyz), ids,
    side: geometry === 'page' ? side : 0,
    flow: field.flow && Float64Array.from({ length: 3 * samples.length }, (_, i) => flows[i] ?? 0),
    depthBar: field.reads.includes('planet.depthBar') ? centre.depthBar ?? DEFAULT_DEPTH_BAR : undefined,
    ...colours.value, pointer: pointer?.value, eye: eye?.value,
  });
}
