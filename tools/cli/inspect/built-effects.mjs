import { count, finite, positive } from './effect-numbers.mjs';

export const builtEffects = {
  building: d => !!d?.design && d.plot?.id && d.rooms?.length > 0 && d.rooms.every(r => r.id && positive(r.areaM2)) &&
    d.solids?.length > 0 && d.rooms.length + ' rooms with volume',
  'building-plots': d => Array.isArray(d) && d.length > 0 &&
    d.every(plot => plot.address && plot.use && positive(plot.storeys) && finite(plot.elevationM)) && d.length + ' placed building plots',
  'boat-berth': d => !!d?.liquid && d.loadedKg > 75 && positive(d.liquidDensityKgM3) && positive(d.draughtM) &&
    d.depthM > d.draughtM && Math.abs(d.clearanceM - (d.depthM - d.draughtM)) < 1e-6 && d.clearanceM + ' m below the loaded keel',
  enclosures: d => !!d?.address && d.shape && positive(d.areaM2) && positive(d.gravityMS2) &&
    finite(d.power?.powerW) && typeof d.working === 'boolean' && d.areaM2 + ' m² enclosed',
  farmland: d => d?.regions?.length > 0 && d.regions.every(r => r.address && positive(r.cellM) && count(r.fields) &&
    finite(r.planAreaM2)) && d.regions.length + ' regions with measured farmland',
  infrastructure: d => d?.action === 'summary' && d.data?.bodyAddress && count(d.data.totalNets) &&
    count(d.data.towns) && Array.isArray(d.data.activeKinds) && d.data.totalNets + ' networks counted',
  machine: d => !!d?.design && d.variant && positive(d.massKg) && finite(d.workW) && finite(d.heatW) &&
    Object.keys(d.parts ?? {}).length > 0 && d.design + ', ' + d.massKg + ' kg',
  'machine-sites': d => Array.isArray(d) && d.length > 0 && d.every(s => s.address && s.parent &&
    ['mill', 'workshop'].includes(s.use) && Array.isArray(s.direction) && s.direction.length === 3 &&
    s.direction.every(finite) && finite(s.heightM) && typeof s.built === 'string' && /^-?\d+$/.test(s.built) &&
    s.why) && d.length + ' dated machine sites',
  dwellers: d => !!d?.address && !!d.town && count(d.number) && finite(d.ageYears) && d.ageYears >= 0 && ['female', 'male'].includes(d.sex) &&
    count(d.home) && Array.isArray(d.kin) && d.kin.every(count) && !!d.role && !!d.dress && Array.isArray(d.tools) && !!d.doing &&
    d.atM?.length === 2 && d.atM.every(finite) && d.role + ' of ' + Math.round(d.ageYears) + ' years, at ' + d.doing,
  goods: (d, c) => !!d?.address && d.address === c.args?.[c.args.indexOf('--address') + 1] && positive(d.heads) && positive(d.towns) &&
    Object.values(d.madeKgDay ?? {}).some(positive) && [d.madeKgDay, d.usedKgDay, d.consumedKgDay, d.drawnKgDay].every(kg => Object.values(kg).every(x => finite(x) && x >= 0)) &&
    positive(d.massBalance?.inKg) && Math.abs(d.massBalance.outKg / d.massBalance.inKg - 1) < 1e-4 && d.heads + ' heads, as much matter out as in',
  settlements: d => d?.action === 'sites' && d.data?.regionAddress && count(d.data.totalPopulationCount) &&
    Array.isArray(d.data.sites) && d.data.sites.every(s => s.address && count(s.populationCount) && s.why) &&
    d.data.sites.length + ' settlement sites',
  civilisations: d => !!d?.address && d.status && d.why && typeof d.moment === 'string' &&
    count(d.population) && Array.isArray(d.waiting) && Array.isArray(d.ruins) && d.status + ', population ' + d.population,
  'space-works': d => d?.action === 'bases' && positive(d.data?.count) && d.data.count === d.data.bases?.length &&
    d.data.bases.every(b => b.id && b.family && b.sourceGroup) && d.data.count + ' space design bases',
  vehicle: d => Array.isArray(d) && d.length > 0 && d.every(v => v.name && v.medium && v.source && v.parts?.length > 0) &&
    d.length + ' vehicle bases with parts',
};
