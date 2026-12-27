import { layerFields } from './field/world/layers';
import { finestLevel } from '../core/math/cube';
import { type Field, type FieldValue } from './field';
import { type FieldPoint, type FieldSite, type FieldHost, fieldSite } from './field/site';
import { broken } from '../core/result';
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
export function fieldOf(id: string) {
  const f = byId.get(id);
  if (!f) throw new RangeError(['Choose a registered field instead of ' + id, ...registered.faults].join('. '));
  return f;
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
  if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError('Check the maker of ' + f.id + ' for a non-finite sample');
  return value ?? null;
}

export function checkPoint(host: FieldHost, p: FieldPoint) {
  for (const v of [p.dir, p.webMpc, p.discKpc, p.systemM]) {
    if (v && (v.length !== 3 || !v.every(Number.isFinite))) throw new RangeError('Give three finite coordinates');
  }
  if (p.dir && Math.abs(Math.hypot(...p.dir) - 1) > 1e-6) throw new RangeError('Give a unit direction on the body');
  if (p.altitudeM !== undefined && !(p.altitudeM >= 0 && Number.isFinite(p.altitudeM))) {
    throw new RangeError('Give a finite height above the surface in metres');
  }
  if (p.depthBar !== undefined && !(p.depthBar > 0 && Number.isFinite(p.depthBar))) {
    broken('a pressure depth is positive, in bar');
  }
  if (p.depthM !== undefined && !(p.depthM >= 0 && Number.isFinite(p.depthM))) {
    broken('a depth below the surface is non-negative, in metres');
  }
  const level = p.groundLevel;
  if (level !== undefined && (!Number.isInteger(level) || level < 0 || !host.body() || level > finestLevel(host.body()!.radius))) {
    throw new RangeError('Choose a terrain level made on this body');
  }
}

export function fieldAnswer(host: FieldHost, id: string, point: FieldPoint) {
  checkPoint(host, point);
  const site = fieldSite(host, point), field = fieldOf(id);
  const reading = (f: Field) => ({ field: f.id, unit: f.unit, state: f.state, value: readField(f, site) });
  const result = reading(field);
  return { ...result, address: { ...host.address, point }, causes: result.value === null ? [] : field.reads.map(k => reading(fieldOf(k))) };
}
