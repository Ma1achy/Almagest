import type { Engine } from './engine';
import { gasAndBirths, stellarBudget } from '../makers/galaxy/physics/galaxy-model';
import { bodyOf, periodOf, SUN_KG, type Body } from '../universe/systems/record';
import * as say from './say';

export const ofGas = (b: Pick<Body, 'make'>) => b.make === 'giant' || b.make === 'neptune';
export const airOf = (b: Pick<Body, 'air' | 'make'>) => ofGas(b) ? 'Air of hydrogen and helium, no surface' : airText(b.air), airText = (pa: number) => pa > 0 ? 'Air ' + (pa >= 100 ? say.value(pa / 1e5) + ' bar' : say.value(pa) + ' Pa') : 'No air';
export const suns = (kg: number) => { const m = kg / SUN_KG; return m >= 1e9 ? say.value(m / 1e9) + ' billion suns' : m >= 1e6 ? say.value(m / 1e6) + ' million suns' : say.value(m) + (m === 1 ? ' sun' : ' suns'); };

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

export function sizes(e: Engine): [string, string][] {
  const c = e.view(), n = e.nearest(), f = e.focal(), wide = (px: number) => 2 * Math.atan(px / 2 / f) * 180 / Math.PI, angle = (deg: number) => deg >= 1 ? say.value(deg) + '°' : deg * 60 >= 1 ? say.value(deg * 60) + '′' : say.value(deg * 3600) + '″';
  const out: [string, string][] = [['Name', e.name()], ['Kind', e.kind()]];
  if (n && e.name() === e.called(n.id)) {
    const o = e.over(n);
    out.push(['Height', say.length(o.height)], ['Radius', say.length(n.radiusM)]);
    if (n.albedo === undefined) out.push(['Surface', say.heat(n.temperatureK)]);
    else out.push(['Latitude', say.value(Math.abs(o.lat)) + '° ' + (o.lat < 0 ? 'S' : 'N')], ['Longitude', say.value(Math.abs(o.lon)) + '° ' + (o.lon < 0 ? 'W' : 'E')]);
    if (n.gravity) out.push(['Gravity', say.value(n.gravity) + ' m/s²']);
    if (n.spin) out.push(['Turns in', say.duration(n.spin.periodS)]);
  } else out.push(['Distance', say.length(e.distance())], ['Seed', String(e.session.params.seed)]);
  out.push(['View', angle(wide(c.width)) + ' × ' + angle(wide(c.height))], ['A pixel', angle(1 / f * 180 / Math.PI)], ['Across it', say.length(e.perPixel())]);
  return out;
}
