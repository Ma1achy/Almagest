import { numberOf } from '../names/number';
import { worldKind } from '../names/where';
import type { Sphere } from '../photometric/body/scene';
import { gasAndBirths, stellarBudget } from '../photometric/physics/galaxy-model';
import { starKind } from '../search/find';
import { galaxyOf } from '../session/galaxy-scene';
import type { MapKind } from '../session/system-map';
import { bodyOf, periodOf, SUN_KG, type Body, type StarSystem } from '../universe/systems/record';
import type { Engine } from './engine';
import * as say from './say';
import { told as smallTold } from './small';

const KINDS: Record<string, string> = { rock: 'Rocky world', cloud: 'Cloudy world', sea: 'World with a sea', ice: 'Icy world', soot: 'Dark world' };
const discKind = (d: string) => /^(age-\d\d|needle|off|clumps|zodiacal)/.test(d) ? 'Star with debris' : 'Young star';
export const kindOf = (s: Sphere, own?: StarSystem | null) => { const b = own && bodyOf(own, s.id); return b ? b.fed ? 'Black hole' : b.birth ? discKind(b.birth) : b.kind === 'star' ? starWords(b) : b.kind === 'comet' ? 'Comet' : b.twin ? 'Double planet' : b.kind === 'moon' ? b.make === 'sea' ? 'Moon with a sea' : 'Moon' : ofGas(b) ? gasWords(b) : KINDS[b.make]! : plainKind(s); };
export const ofGas = (b: Pick<Body, 'make'>) => b.make === 'giant' || b.make === 'neptune', gasWords = (b: Body) => { const k = worldKind(b); return k[0]!.toUpperCase() + k.slice(1); };
const airOf = (b: Pick<Body, 'air' | 'make'>) => ofGas(b) ? 'Air of hydrogen and helium, no surface' : airText(b.air), airText = (pa: number) => pa > 0 ? 'Air ' + (pa >= 100 ? say.value(pa / 1e5) + ' bar' : say.value(pa) + ' Pa') : 'No air';
const suns = (kg: number) => { const m = kg / SUN_KG; return m >= 1e9 ? say.value(m / 1e9) + ' billion suns' : m >= 1e6 ? say.value(m / 1e6) + ' million suns' : say.value(m) + (m === 1 ? ' sun' : ' suns'); };
export const starWords = (b: Pick<Body, 'temperature' | 'radius' | 'gone'>) => ({ 'white dwarf': 'White dwarf', 'neutron star': 'Neutron star', 'black hole': 'Black hole', 'red dwarf': 'Red dwarf', 'sunlike star': 'Yellow star', 'white star': 'White star', 'blue star': 'Blue star', 'giant star': 'Giant star' })[starKind(b)];
const plainKind = (s: Sphere) => s.albedo === undefined ? 'Star' : s.id === 'moon' ? 'Moon' : 'Rocky world';

export function describeBody(e: Engine, id: string): { mapKind: MapKind; what: string } {
  const s = e.sphere(id)!, b = e.record && bodyOf(e.record, id);
  const mapKind: MapKind = b ? b.kind : s.albedo === undefined ? 'star' : id === 'moon' ? 'moon' : 'planet';
  const word = b?.kind === 'dwarf' ? 'Dwarf world' : kindOf(s, e.record);
  const size = b?.fed || b?.kind === 'star' ? suns(b.mass) : say.length(2 * s.radiusM);
  return { mapKind, what: `${word}, ${size}` };
}

export function facts(e: Engine): string[] {
  const t = e.smallHere(); if (t) { const w = smallTold(t); return [w.eye, w.what, say.length(t.field) + ' across']; }
  const n = e.nearest(), p = e.session.params, out = [e.kind()];
  if (n && e.name() === e.called(n.id)) {
    if (out[0] === e.name()) out.pop();
    const own = e.record && numberOf({ galaxy: galaxyOf(e.session), star: e.session.starSystem.star ?? {}, body: n.id }); if (own) out.unshift(own);
    const b = e.record && bodyOf(e.record, n.id), o = e.over(n);
    if (e.onGround) return [...out, ...(n.gravity ? [say.value(n.gravity / 9.80665) + ' g'] : []), ...(b ? [airOf(b)] : []), e.placeText(), say.length(o.height)];
    out.push(b?.fed ? suns(b.mass) : say.length(2 * n.radiusM)); return out;
  }
  out.push(say.length(e.distance()));
  if (e.kind() !== 'Star system') out.unshift(e.number() ?? 'Seed ' + p.seed);
  return out;
}

export function further(e: Engine): string[] {
  if (e.smallHere()) return [];
  const n = e.nearest(), r = e.record, p = e.session.params, out: string[] = [], years = (gyr: number) => gyr >= 1 ? say.value(gyr) + ' billion years' : say.value(gyr * 1000) + ' million years';
  if (n && e.name() === e.called(n.id)) {
    const b = r && bodyOf(r, n.id);
    if (b?.fed) return [...out, 'Spin 0', say.value(b.fed.eddington * 1.257e31 * (b.mass / SUN_KG) / (.0572 * 299792458 ** 2) * 31557600 / SUN_KG) + ' suns a year'];
    if (n.gravity && n.albedo !== undefined) out.push(say.value(n.gravity / 9.80665) + ' g');
    if (n.albedo === undefined && n.temperatureK) out.push(say.grouped(Math.round(n.temperatureK / 10) * 10) + ' K');
    if (!b || !r) return out;
    if (b.kind === 'star') { out.unshift(suns(b.mass)); if (b.day) out.push('Spin ' + say.duration(b.day)); }
    else {
      if (b.warmth > 0) out.push(say.heat(b.warmth));
      if (!['giant', 'neptune'].includes(b.make)) out.push(airOf(b));
      if (b.day) out.push('Day ' + say.duration(b.day));
      const year = periodOf(r, b.id); if (Number.isFinite(year)) out.push((b.kind === 'moon' ? 'Round in ' : 'Year ') + say.duration(year));
    }
    if (r.spec.age > 0) out.push(years(r.spec.age));
    if (b.kind === 'star') { const c = r.bodies.filter(x => x.kind === 'planet').length; if (c) out.push(c + (c > 1 ? ' planets' : ' planet')); }
  } else if (e.system && r) {
    const count = (k: string, one: string, more: string) => { const c = r.bodies.filter(b => b.kind === k).length; if (c) out.push(c + ' ' + (c > 1 ? more : one)); };
    count('star', 'star', 'stars'); count('planet', 'planet', 'planets'); count('moon', 'moon', 'moons');
    if (r.spec.age > 0) out.push(years(r.spec.age));
  } else if (!e.system && !p.mergerActive && p.subjectMode === undefined && p.intrinsicLum1e6LsunR > 0) { const g = gasAndBirths(p); out.push(suns(stellarBudget(p).stellarMass * SUN_KG), 'Gas ' + Math.round(g.gas * 100) + ' %', say.value(g.births) + ' new suns a year'); if (p.arms >= .5 && e.kind().includes('piral')) out.push(Math.round(p.arms) + ' arms'); }
  return out;
}
