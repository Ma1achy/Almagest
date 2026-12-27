import { layerFields } from './field/world/layers';
import { finestLevel } from '../core/math/cube';
import { type Field, type FieldValue } from './field';
import { type FieldPoint, type FieldSite, type FieldHost, fieldSite } from './field/site';
import { broken, failed, succeeded, type Result } from '../core/result';
import { withPlugged } from '../session/plug/fields';
import { universeFields } from './field/space/universe';
import { galaxyFields } from './field/space/galaxy';
import { nebulaFields } from './field/space/nebula';
import { starFields } from './field/space/star';
import { planetFields } from './field/world/planet';
import { groundFields } from './field/world/ground';
import { thingFields } from './field/world/things';

const registered = await withPlugged([
  ...universeFields, ...galaxyFields, ...nebulaFields, ...starFields, ...planetFields, ...layerFields, ...groundFields, ...thingFields,
]);
export const fields: readonly Field[] = registered.fields;
export const fieldTable = fields.map(({ sample: _sample, mix: _mix, flow: _flow, here: _here, ...row }) => row);
const byId = new Map(fields.map(f => [f.id, f]));
export type UnknownField = { kind: 'field'; id: string; message: string };
export function lookupField(id: string): Result<Field, UnknownField> {
  const field = byId.get(id);
  if (!field) return failed({ kind: 'field', id, message: ['Choose a registered field instead of ' + id, ...registered.faults].join('. ') });
  return succeeded(field);
}
export function fieldOf(id: string) {
  return byId.get(id) ?? broken('A field read by another field must be registered: ' + id);
}

function available(f: Field, s: FieldSite) {
  const { point: p } = s;
  switch (f.shape) {
    case 'epoch': return true;
    case 'web': return p.webMpc;
    case 'halo': return s.record();
    case 'disc': return p.discKpc && s.disc();
    case 'region': return s.region();
    case 'space': return p.systemM && s.sun();
    case 'system': return s.system();
    case 'orbit': return s.orbitHost();
    case 'belt': return s.address.belt && s.system();
    case 'sun': return s.sun();
    case 'body': return s.body();
    case 'globe': return p.dir && (s.living() || s.climate() || s.planet());
    case 'ground': return p.dir && s.land();
  }
}
export function readField(f: Field, s: FieldSite): FieldValue | null {
  if (!f.sample || !(f.here ?? (site => available(f, site)))(s)) return null;
  const value = f.sample(s);
  if (typeof value === 'number' && !Number.isFinite(value)) broken('Check the maker of ' + f.id + ' for a non-finite sample', RangeError);
  return value ?? null;
}

export type PointFault = { kind: 'point'; point: FieldPoint; message: string };
export function checkPoint(host: FieldHost, p: FieldPoint): Result<void, PointFault> {
  const invalid = (message: string): Result<never, PointFault> => failed({ kind: 'point', point: p, message });
  for (const v of [p.dir, p.webMpc, p.discKpc, p.systemM]) {
    if (v && (v.length !== 3 || !v.every(Number.isFinite))) return invalid('Give three finite coordinates');
  }
  if (p.dir && Math.abs(Math.hypot(...p.dir) - 1) > 1e-6) return invalid('Give a unit direction on the body');
  if (p.altitudeM !== undefined && !(p.altitudeM >= 0 && Number.isFinite(p.altitudeM))) {
    return invalid('Give a finite height above the surface in metres');
  }
  if (p.depthBar !== undefined && !(p.depthBar > 0 && Number.isFinite(p.depthBar))) {
    return invalid('Give a positive pressure depth in bar');
  }
  if (p.depthM !== undefined && !(p.depthM >= 0 && Number.isFinite(p.depthM))) {
    return invalid('Give a non-negative depth in metres');
  }
  const level = p.groundLevel;
  if (level !== undefined && (!Number.isInteger(level) || level < 0 || !host.body() || level > finestLevel(host.body()!.radius))) {
    return invalid('Choose a terrain level made on this body');
  }
  return succeeded(undefined);
}

export function fieldAnswer(host: FieldHost, id: string, point: FieldPoint) {
  const checked = checkPoint(host, point);
  if (!checked.ok) return checked;
  const found = lookupField(id);
  if (!found.ok) return found;
  const site = fieldSite(host, point), field = found.value;
  const reading = (f: Field) => ({ field: f.id, unit: f.unit, state: f.state, value: readField(f, site) });
  const result = reading(field);
  return succeeded({ ...result, address: { ...host.address, point }, causes: result.value === null ? [] : field.reads.map(k => reading(fieldOf(k))) });
}
