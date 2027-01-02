import { succeeded } from '../../../core/result';
import { sceneDust, sceneField } from '../../../makers/cosmos/galaxy/physics/gas/birthplace';
import { listOf } from '../../../makers/land/planet-sites/land/ground/relief';
import { numberOf } from '../../../names/number';
import type { Field } from '../../../search/field';
import { openField } from '../../../search/field/open';
import type { facesFor } from '../../../session/plug/faces';
import { checkPoint, fieldOf, lookupField, readField } from '../../../search/fields';
import { fieldSite, type FieldHost, type FieldSite } from '../../../search/field/site';
import { unusable } from '../../../session/agent-tools/answer';
import { say } from '../../../session/field/scale';
import { webCentreMpc, webRadiusMpc } from '../../../session/flight/web';
import { minimumWebVolumeRatio } from '../../../universe/web/squeeze';
import { groundEdge } from '../../place/ground-edge.dev';
import { gridResult } from './sample.dev';
import { webEdge } from '../../../search/field/web-edge';

type Column = { unit: string; field?: string; sample(site: FieldSite): number | undefined };
function registered(id: string, field: Field = fieldOf(id)): Column {
  return { unit: field.unit, field: id, sample: site => {
    const value = readField(field, site);
    return typeof value === 'number' ? value : undefined;
  } };
}

export async function fieldGrid(host: FieldHost, kind: 'web' | 'galaxy' | 'world', flags: Record<string, string>, take: ReturnType<typeof facesFor>) {
  const { galaxy, star, body } = host.address;
  const address = galaxy && numberOf({ galaxy, star: star && { in: star }, body });
  const level = Number(flags.level ?? 0);
  const columns = new Map<string, Column>();
  let radius: number, coordinateUnit: string, defaults: string, edge, materials: readonly string[] | undefined;
  let region = flags.region ?? 'plane';
  if (kind === 'web') {
    coordinateUnit = 'Mpc';
    radius = webRadiusMpc;
    if (!region.includes(':')) region += ':' + [...webCentreMpc, radius].join(',');
    defaults = 'density';
    columns.set('density', registered('universe.density'));
  } else if (kind === 'galaxy') {
    const disc = host.disc(), record = host.record();
    if (!disc || !record) return unusable('Disc not in yet at this address');
    coordinateUnit = 'kpc';
    radius = record.galaxy.discScale;
    defaults = 'gas,dust,turbulence,light';
    for (const name of ['HI', 'H2', 'dust', 'density', 'turbulenceHI', 'turbulenceH2']) columns.set(name, registered('galaxy.' + name));
    columns.set('stars', columns.get('density')!);
    columns.set('dispersionHI', columns.get('turbulenceHI')!);
    columns.set('dispersionH2', columns.get('turbulenceH2')!);
    columns.set('gas', { unit: fieldOf('galaxy.HI').unit, sample: s => {
      const gas = disc.gas;
      return gas ? gas.rho('HI', ...s.scene()) + gas.rho('H2', ...s.scene()) : undefined;
    } });
    let contrast: ReturnType<typeof sceneField> | undefined;
    columns.set('turbulence', { unit: 'density contrast', sample: s =>
      (contrast ??= sceneField(sceneDust(disc)))(s.scene(), 0) });
    columns.set('light', { unit: fieldOf('galaxy.light0').unit, sample: s =>
      host.history()!.at(s.radiusKpc()).reduce((total, group) => total + group.light, 0) });
  } else {
    const world = host.world();
    if (!world) return unusable('No ground here. Give a world number');
    const checked = checkPoint(host, { groundLevel: level });
    if (!checked.ok) return unusable(checked.error.message);
    if (region.startsWith('box') || region.startsWith('sphere:') || region.includes(':') && Number(region.split(':')[1]!.split(',')[0]) !== 1)
      return unusable('For a world use sphere or a line or plane on the +x face, as plane:1,y,z,radius');
    coordinateUnit = 'unit direction';
    radius = 1;
    defaults = 'height,materials';
    for (const name of ['height', 'loose', 'water', 'broken', 'ice', 'surfaceWarmth']) columns.set(name, registered('ground.' + name));
    const mix = fieldOf('ground.matter').mix!;
    materials = listOf(world);
    materials.forEach((_, i) => columns.set('matter' + i, { unit: 'surface share', sample: s => mix(s)?.share[i] }));
    edge = groundEdge(world, level);
  }
  const names = (flags.fields ?? defaults).split(',').flatMap(name =>
    name === 'materials' && materials ? materials.map((_, i) => 'matter' + i) : [name]);
  if (new Set(names).size !== names.length) return unusable('Give each material once');
  for (const name of names) {
    const known = columns.get(name);
    if (known && !known.field) continue;
    const field = lookupField(known?.field ?? name);
    if (!field.ok) return unusable(name + ' not in yet. Choose ' + [...columns.keys()].join(', '));
    const opened = await openField(host, field.value.id, take);
    if (!opened.ok) return unusable(opened.error.message);
    columns.set(name, registered(field.value.id, opened.value));
  }
  const units = Object.fromEntries(names.map(name => [name, columns.get(name)!.unit]));
  const result = gridResult({
    radius, coordinateUnit, units, edge, source: kind, ceiling: kind === 'web' ? { density: 1 / minimumWebVolumeRatio } : undefined,
    read: p => {
      const site = fieldSite(host, kind === 'world' ? { dir: p, groundLevel: level } : kind === 'web' ? { webMpc: p } : { discKpc: p });
      return Object.fromEntries(names.map(name => [name, columns.get(name)!.sample(site)]));
    },
  }, { ...flags, fields: names.join(','), region });
  if (!result.ok) return result;
  const data = result.value;
  const lines = names.map(name => {
    const m = data.measures[name]!;
    return name + ' (' + units[name] + ')  ' + [m.least, m.most, m.mean, m.spread].map(n => n === null ? 'missing' : say(n)).join('  ');
  });
  const border = kind === 'web' ? webEdge(host.source, data.centre) : edge;
  return succeeded({ ...data, kind, address, seed: host.address.seed, ticks: host.address.ticks, materials, edge: border,
    lines: [kind + '  ' + (address ?? '') + '  ' + data.rows.length + ' samples', 'Field  least  most  mean  spread', ...lines,
      border ? border.neighbour.mismatches + ' mismatches at ' + border.neighbour.samples + ' shared nodes' : 'Continuous field, no tile edges'] });
}
