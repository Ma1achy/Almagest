import { broken } from '../../../../core/result';
import { USUAL_UNIVERSE } from '../../../../core/random/universe';
import { keyOf, mpcOf } from '../../../../universe/catalogue';
import { TILE, type Address } from '../../../../universe/interface';
import { between } from '../../../../universe/sky';
import { distanceMpc, leastHaloMsun, lightYears, radiusMpc, type homeOf, type sighting } from './catalogue.dev';
import { floatBits } from './bits.dev';
import { groundDirection, groundLevel, type Visit } from './visit.dev';

export interface Measurements {
  home: ReturnType<typeof homeOf>;
  cone: ReturnType<typeof sighting>;
  visits: Visit[];
  digests: Map<string, string>;
}
const tileKey = (a: Address) => [a.level, ...a.cell.map(x => Math.floor(x / TILE))].join('/');
type Row = (string | number)[];
const tsv = (rows: Row[]) => rows.map(row => row.join('\t')).join('\n') + '\n';

export function tables({ visits, home, cone, digests }: Measurements) {
  const stops: Row[] = [[
    'stop', 'universeSeed', 'centerMpc', 'radiusMpc', 'leastHaloMsun', 'galaxies', 'tile', 'galaxy', 'distanceMpc', 'distanceLy',
    'kind', 'halfLightKpc', 'galaxySeed', 'drawnSeed', 'baseStars', 'cells', 'stars', 'outsideCell', 'destination',
    'starPlace', 'starSeed', 'bodies', 'planets', 'planet', 'make', 'radiusM', 'worldSeed', 'landSeed',
    'direction', 'groundLevel', 'heightM', 'heightBits', 'match', 'sha256',
  ]];
  const galaxies: Row[] = [['stop', 'galaxy', 'nameHi', 'nameLo', 'xMpc', 'yMpc', 'zMpc', 'haloMsun', 'halfLightKpc', 'chosen']];
  const stars: Row[] = [['stop', 'sourceCell', 'starPlace', 'seed', 'xKpc', 'yKpc', 'zKpc', 'redLightSuns', 'lookup', 'chosen']];
  for (const v of visits) {
    const { record, stop, star, planet, system } = v;
    const distance = distanceMpc(home, record.place), digest = digests.get(stop.id);
    if (!digest) broken('Unverified stop ' + stop.id);
    stops.push([
      stop.id, USUAL_UNIVERSE, mpcOf(stop.center).join('/'), radiusMpc, leastHaloMsun, v.galaxies.length,
      tileKey(record.address), keyOf(record.address), distance, lightYears(distance), record.galaxy.kind, record.galaxy.radius,
      v.seed, v.drawnSeed, v.baseCount, v.cells.length, v.cells.reduce((n, cell) => n + cell.stars.length, 0), v.outside, v.number,
      star.in.join('/'), star.seed, system.bodies.length, system.bodies.filter(b => b.kind === 'planet').length,
      planet.id, planet.make, planet.radius, v.worldSeed, v.land.seed, groundDirection.join('/'), groundLevel, v.heightM,
      '0x' + floatBits(v.heightM), 'exact', digest,
    ]);
    for (const { address, place, galaxy } of v.galaxies) {
      galaxies.push([stop.id, keyOf(address), galaxy.name.hi, galaxy.name.lo, ...mpcOf(place), galaxy.halo,
        galaxy.radius, Number(keyOf(address) === keyOf(record.address))]);
    }
    for (const cell of v.cells) for (const s of cell.stars) {
      stars.push([stop.id, cell.cell.join('/'), s.in.join('/'), s.seed, ...s.at.map(x => x * v.kpcPerUnit),
        s.light, 'exact', Number(star.seed === s.seed)]);
    }
  }
  const sight: Row[] = [['galaxy', 'nameHi', 'nameLo', 'etaMpc', 'redshift', 'distanceLy', 'dxMpc', 'dyMpc', 'dzMpc', 'epoch']];
  for (const r of [...cone.records, cone.today]) {
    sight.push([keyOf(r.address), r.galaxy.name.hi, r.galaxy.name.lo, r.eta, r.galaxy.z,
      lightYears(distanceMpc(home, r.place)), ...between(home, r.place), r === cone.today ? 'visited' : 'seen']);
  }
  return { 'table.tsv': tsv(stops), 'galaxies.tsv': tsv(galaxies), 'stars.tsv': tsv(stars), 'cone.tsv': tsv(sight) };
}
