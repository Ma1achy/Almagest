import { count, finite, positive, ticks } from './effect-numbers.mjs';

export const landEffects = {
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
