import { count, finite, positive, ticks } from './effect-numbers.mjs';

const share = x => finite(x) && x >= 0 && x <= 1;
const orderedPair = row => row?.length === 2 && row.every(finite) && row[1] > row[0];
const NEEDS = ['solvent', 'energy', 'stuff', 'time'];

export const landEffects = {
  reef: d => Array.isArray(d?.stonyCorals) && d.stonyCorals.length > 0 &&
    d.stonyCorals.every(kind => kind.latin && kind.form && orderedPair(kind.sizeM) && positive(kind.sizeM[0])) &&
    Array.isArray(d.macroFlora) && d.macroFlora.length > 0 &&
    d.macroFlora.every(plant => plant.latin && orderedPair(plant.depthRangeM)) &&
    count(d.fishCount) && d.fishCount > 0 && d.stonyCorals.length + ' stony coral designs with depths for marine plants',
  'rock-wall': (d, c) => d?.seed === Number(c.args?.[1]) && d.units?.length === 'm' &&
    Array.isArray(d.landforms) && d.landforms.length > 0 &&
    d.landforms.every(wall => wall.id && wall.materialId && positive(wall.wallHeightM) &&
      wall.scaleLadder?.length === 1 && wall.scaleLadder[0].cellM === Number(c.args[2]) &&
      wall.scaleLadder[0].coarseUnderFineHolds === true) &&
    d.landforms.some(wall => positive(wall.scaleLadder[0].maxErrorBoundM)) &&
    d.landforms.length + ' rock walls whose coarse surfaces stay under fine',
  strange: d => count(d?.count) && d.count > 0 && count(d.totalRecords) && d.totalRecords >= d.count &&
    Array.isArray(d.worlds) && d.worlds.length === d.count && d.units?.pressurePa === 'Pa' &&
    d.worlds.every(world => world.id && world.figure && world.chemistry &&
      positive(world.radiusM) && positive(world.gravityMS2) && world.why?.length > 0 &&
      (d.imaginedEnabled === true || world.imagined !== true)) &&
    d.count + ' worlds with physical figures and gravity',
  'air-ray': (d, c) => !!d?.address && d.address === c.args?.[0] && d.heightM === 50 && d.cellM === 500 && ticks(d.momentTicks) &&
    d.bandsUm?.length > 0 && [d.radianceWm2SrUm, d.transmission].every(row => row?.length === d.bandsUm.length) &&
    d.radianceWm2SrUm.some(positive) && d.radianceWm2SrUm.every(x => finite(x) && x >= 0) && d.transmission.every(share) &&
    positive(d.pressurePa) && d.why?.length > 0 && d.bandsUm.length + ' bands of sky under ' + Math.round(d.pressurePa) + ' Pa',
  elsewhere: (d, c) => Array.isArray(d) && d.length === Number(c.args?.[1]) && d.every(({ kind, seed, verdict }) => kind && count(seed) &&
    verdict?.outcome && verdict.why && verdict.tried?.length > 0 && verdict.tried.every(({ chem, needs, could }) => chem &&
      NEEDS.every(of => needs.some(need => need.of === of && need.why)) && could === needs.every(need => need.met))) &&
    d.length + ' places judged by solvent, energy, stuff and time',
  rounds: d => d?.dealings?.length > 0 && d.dealings.every(deal => deal.kind && deal.fromId && deal.toId && share(deal.share) && deal.why) &&
    Array.isArray(d.burdens) && d.burdens.every(b => b.hostId && [b.takenGM2Yr, b.grownGM2Yr, b.breathedGM2Yr].every(x => finite(x) && x >= 0)) &&
    Array.isArray(d.byWind) && d.dealings.length + ' dealings between kinds',
  tree: (d, c) => d?.ageGyr === Number(c.args?.[1]) && d.changes?.some(change => change.kind === 'light' && change.factor === 0.9 && change.sinceGyr === 4.2) &&
    d.steps?.length > 0 && d.steps.every(step => step.of && step.what && step.why && step.before !== step.after) &&
    d.steps[0].of === 'star' && d.steps.length + ' steps from less light to living kinds',
  atlas: d => d?.world === 'ambry' && !!d.name && positive(d.land?.radiusM) && positive(d.land.gravityMS2) &&
    positive(d.land.warmthK) && finite(d.land.pressurePa) && d.land.pressurePa >= 0 &&
    d.world + ', ' + Math.round(d.land.warmthK) + ' K',
  'climate-impact': d => positive(d?.natural?.annualMeanKelvin) && positive(d?.worked?.annualMeanKelvin) &&
    finite(d.annualMeanChangeK) &&
    Math.abs(d.annualMeanChangeK - (d.worked.annualMeanKelvin - d.natural.annualMeanKelvin)) < 1e-9 &&
    d.annualMeanChangeK + ' K annual mean change',
  'cloud-column': (d, c) => !!d?.address && d.address === c.args?.[0] && d.heightM === 50 && d.cellM === 32 &&
    d.storm?.kindName && finite(d.precipitation?.groundRateMmH) && d.why?.length > 0 && d.storm.kindName + ' at 50 m',
  'cloud-view': (d, c) => !!d?.address && d.address === c.args?.[0] && d.heightM === 5000 && d.cellM === 32 &&
    finite(d.surfaceM) && positive(d.topM) && ['up', 'down'].includes(d.looking) && 'looking ' + d.looking + ' from 5000 m',
  fall: (d, c) => !!d?.address && d.address === c.args?.[0] && d.latitude === 20 && d.longitude === 40 &&
    Array.isArray(d.decks) && Array.isArray(d.fall) && d.fall.length > 0 &&
    d.fall.every(s => positive(s.bar) && positive(s.warmthK) && finite(s.altitudeM) && finite(s.afterS)) &&
    count(d.storms) && d.fall.length + ' descent levels',
  glow: d => d?.action === 'why' && !!d.address && ticks(d.momentTicks) && d.bandId === 'visible' &&
    Array.isArray(d.rows) && d.rows.every(r => r.address && r.unit === 'W' && finite(r.totalWatts) && r.totalWatts >= 0 && r.cause) &&
    Array.isArray(d.notes) && d.rows.length + ' local glow rows',
  'good-views': (d, c) => !!d?.address && d.address === c.args?.[1] && ticks(d.momentTicks) && positive(d.dayS) &&
    Array.isArray(d.offers) && d.offers.length > 0 &&
    d.offers.every(o => o.address && finite(o.score?.total) && o.reason) && d.offers.length + ' scored views',
  inward: d => d?.proof === 'leaf-to-atom' && d.fromM === 0.1 && d.toM === 1.7e-14 &&
    d.stepsVisited?.includes('nucleus') && d.atomElement === 'Mg' && d.atomAddress?.includes('/atom:') &&
    d.directMatchesWalk === true && d.conserved?.maxShareDelta < 1e-9 && 'conserved leaf-to-magnesium walk',
  landforms: d => Array.isArray(d) && d.length > 0 && d.every(f => f.id && positive(f.share) && f.share <= 1 &&
    Number.isSafeInteger(f.seed) && f.why) && d.length + ' generated landforms',
  locked: (d, c) => !!d?.address && d.address === c.args?.[0] && finite(d.airPa) && d.airPa >= 0 &&
    finite(d.heatWm2) && finite(d.figure?.faceM) && finite(d.figure?.poleM) &&
    Array.isArray(d.bands) && d.bands.length > 0 && d.bands.every(b => finite(b.fromSubstellarDeg) && positive(b.kelvin)) &&
    Array.isArray(d.why) && d.why.length > 0 && d.bands.length + ' substellar bands',
  minds: d => d?.areaM2 === 1e6 && typeof d.moment === 'string' && Array.isArray(d.populations) && d.populations.length > 0 &&
    d.populations.every(p => p.speciesId && count(p.count) && finite(p.expectedCount)) && d.populations.length + ' populations in 1 km²',
  past: (d, c) => !!d?.address && d.address === c.args?.[0] && positive(d.todayAgeGyr) &&
    positive(d.state?.warmthK) && finite(d.state.ageGyr) && ticks(d.state.moment) &&
    Array.isArray(d.why) && d.why.length > 0 && Array.isArray(d.events) &&
    d.state.ageGyr + ' Gyr, ' + Math.round(d.state.warmthK) + ' K',
  places: (d, c) => !!d?.address && d.address === c.args?.[0] && !!d.place?.name && !!d.place.matter &&
    positive(d.place.pressurePa) && positive(d.place.warmthK) && positive(d.place.densityKgM3) &&
    finite(d.place.depthM) && Array.isArray(d.place.holds) && d.place.name + ' at ' + d.place.depthM + ' m',
  poses: d => !!d?.bodyId && d.rootPosM?.length === 3 && d.rootPosM.every(finite) && d.joints?.length > 0 &&
    d.feet?.some(foot => foot) && finite(d.errorM) && d.joints.length + ' posed joints',
  sense: d => d?.unit === 'm' && d.what && d.atM?.length === 3 && d.atM.every(finite) &&
    positive(d.value) && d.value <= 100 && positive(d.delayS) && d.value + ' m to return',
  storm: d => !!d?.id && d.name && d.kind && finite(d.pressureAnomalyPa) && finite(d.precipitationMmH) &&
    d.track?.length > 1 && d.track.every(point => typeof point.momentTicks === 'string') && d.track.length + ' dated storm positions',
};
